import re

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from supabase import Client

from app.api.deps import get_current_user, require_admin
from app.core.security import (
    REFRESH_COOKIE_NAME,
    clear_auth_cookies,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    set_auth_cookies,
    verify_password,
)
from app.database.supabase_client import first_or_none, get_db, rows_of
from app.schemas.auth import (
    OrganizationCreate,
    OrganizationOut,
    PasswordChangeRequest,
    RefreshRequest,
    TokenResponse,
    UserLogin,
    UserOut,
    UserRegister,
    UserUpdate,
)
from app.schemas.common import MessageResponse

router = APIRouter(prefix="/auth", tags=["Authentication & Users"])

DEFAULT_ORG_SLUG = "default-academy"
DEFAULT_ORG_NAME = "AI-LMS Academy"


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug[:100] or DEFAULT_ORG_SLUG


def _get_or_create_org(sb: Client, name: str | None, slug: str | None) -> dict:
    target_slug = _slugify(slug) if slug else (_slugify(name) if name else DEFAULT_ORG_SLUG)
    org = first_or_none(sb.table("organizations").select("*").eq("slug", target_slug).execute())
    if org:
        return org
    res = sb.table("organizations").insert(
        {
            "name": (name or DEFAULT_ORG_NAME).strip(),
            "slug": target_slug,
            "description": "Educational organization workspace",
            "is_active": True,
        }
    ).execute()
    created = first_or_none(res)
    assert created is not None
    return created


def _serialize_user(user: dict, org: dict | None = None) -> UserOut:
    return UserOut(
        id=user["id"],
        email=user["email"],
        full_name=user["full_name"],
        role=user["role"],
        bio=user.get("bio", ""),
        avatar_url=user.get("avatar_url", ""),
        is_active=bool(user.get("is_active", True)),
        organization_id=user["organization_id"],
        organization_name=(org["name"] if org else user.get("organization_name")),
        organization_slug=(org["slug"] if org else user.get("organization_slug")),
        created_at=user["created_at"],
    )


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: UserRegister, response: Response, sb: Client = Depends(get_db)):
    email = payload.email.lower().strip()
    existing = first_or_none(sb.table("users").select("id").eq("email", email).execute())
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )

    org = _get_or_create_org(sb, payload.organization_name, payload.organization_slug)

    user_res = sb.table("users").insert(
        {
            "email": email,
            "hashed_password": hash_password(payload.password),
            "full_name": payload.full_name.strip(),
            "role": payload.role,
            "organization_id": org["id"],
            "is_active": True,
        }
    ).execute()
    user = first_or_none(user_res)
    assert user is not None

    sb.table("organization_memberships").insert(
        {
            "organization_id": org["id"],
            "user_id": user["id"],
            "role": payload.role,
        }
    ).execute()

    access_token = create_access_token(user["id"], user["role"], user["organization_id"])
    refresh_token = create_refresh_token(user["id"], user["organization_id"])
    set_auth_cookies(response, access_token, refresh_token)

    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        user=_serialize_user(user, org),
    )


@router.post("/login", response_model=TokenResponse)
def login(payload: UserLogin, response: Response, sb: Client = Depends(get_db)):
    email = payload.email.lower().strip()
    user = first_or_none(sb.table("users").select("*").eq("email", email).execute())
    if not user or not verify_password(payload.password, user["hashed_password"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not user.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated",
        )

    org = first_or_none(sb.table("organizations").select("name, slug").eq("id", user["organization_id"]).execute())
    access_token = create_access_token(user["id"], user["role"], user["organization_id"])
    refresh_token = create_refresh_token(user["id"], user["organization_id"])
    set_auth_cookies(response, access_token, refresh_token)

    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        user=_serialize_user(user, org),
    )


@router.post("/refresh", response_model=TokenResponse)
def refresh_token(
    request: Request,
    response: Response,
    payload: RefreshRequest | None = None,
    sb: Client = Depends(get_db),
):
    token = (payload.refresh_token if payload and payload.refresh_token else None) or request.cookies.get(
        REFRESH_COOKIE_NAME
    )
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token missing")

    decoded = decode_token(token, expected_type="refresh")
    user = first_or_none(sb.table("users").select("*").eq("id", decoded["sub"]).execute())
    if not user or not user.get("is_active", True):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive")

    org = first_or_none(sb.table("organizations").select("name, slug").eq("id", user["organization_id"]).execute())
    access_token = create_access_token(user["id"], user["role"], user["organization_id"])
    new_refresh = create_refresh_token(user["id"], user["organization_id"])
    set_auth_cookies(response, access_token, new_refresh)
    return TokenResponse(
        access_token=access_token,
        refresh_token=new_refresh,
        user=_serialize_user(user, org),
    )


@router.post("/logout", response_model=MessageResponse)
def logout(response: Response):
    clear_auth_cookies(response)
    return MessageResponse(message="Logged out successfully")


@router.get("/me", response_model=UserOut)
def get_me(current_user: dict = Depends(get_current_user)):
    return _serialize_user(current_user)


@router.put("/profile", response_model=UserOut)
def update_profile(
    payload: UserUpdate,
    current_user: dict = Depends(get_current_user),
    sb: Client = Depends(get_db),
):
    updates: dict = {}
    if payload.full_name is not None:
        updates["full_name"] = payload.full_name.strip()
    if payload.bio is not None:
        updates["bio"] = payload.bio.strip()
    if payload.avatar_url is not None:
        updates["avatar_url"] = payload.avatar_url.strip()

    if updates:
        res = sb.table("users").update(updates).eq("id", current_user["id"]).execute()
        updated = first_or_none(res) or current_user
        updated["organization_name"] = current_user.get("organization_name")
        updated["organization_slug"] = current_user.get("organization_slug")
        return _serialize_user(updated)
    return _serialize_user(current_user)


@router.post("/change-password", response_model=MessageResponse)
def change_password(
    payload: PasswordChangeRequest,
    current_user: dict = Depends(get_current_user),
    sb: Client = Depends(get_db),
):
    if not verify_password(payload.current_password, current_user["hashed_password"]):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect")
    sb.table("users").update({"hashed_password": hash_password(payload.new_password)}).eq("id", current_user["id"]).execute()
    return MessageResponse(message="Password updated successfully")


@router.get("/organizations", response_model=list[OrganizationOut])
def list_organizations(current_user: dict = Depends(get_current_user), sb: Client = Depends(get_db)):
    if current_user["role"] == "admin":
        return rows_of(sb.table("organizations").select("*").order("name").execute())
    org = first_or_none(sb.table("organizations").select("*").eq("id", current_user["organization_id"]).execute())
    return [org] if org else []


@router.post("/organizations", response_model=OrganizationOut, status_code=status.HTTP_201_CREATED)
def create_organization(
    payload: OrganizationCreate,
    _admin: dict = Depends(require_admin),
    sb: Client = Depends(get_db),
):
    existing = first_or_none(sb.table("organizations").select("id").eq("slug", payload.slug).execute())
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Organization slug already exists")
    res = sb.table("organizations").insert(
        {"name": payload.name, "slug": payload.slug, "description": payload.description, "is_active": True}
    ).execute()
    return first_or_none(res)
