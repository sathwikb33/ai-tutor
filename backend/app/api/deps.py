from typing import Optional

from fastapi import Depends, HTTPException, Request, status
from supabase import Client

from app.core.security import ACCESS_COOKIE_NAME, decode_token
from app.database.supabase_client import first_or_none, get_db


def _extract_token(request: Request) -> Optional[str]:
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip()
    return request.cookies.get(ACCESS_COOKIE_NAME)


def _load_user_with_org(sb: Client, user_id: str) -> Optional[dict]:
    user = first_or_none(sb.table("users").select("*").eq("id", user_id).execute())
    if not user:
        return None
    org = first_or_none(sb.table("organizations").select("name, slug").eq("id", user["organization_id"]).execute())
    user["organization_name"] = org["name"] if org else None
    user["organization_slug"] = org["slug"] if org else None
    return user


def get_current_user(request: Request, sb: Client = Depends(get_db)) -> dict:
    token = _extract_token(request)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    payload = decode_token(token, expected_type="access")
    user = _load_user_with_org(sb, payload["sub"])
    if not user or not user.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or inactive",
        )
    return user


def get_optional_user(request: Request, sb: Client = Depends(get_db)) -> Optional[dict]:
    token = _extract_token(request)
    if not token:
        return None
    try:
        payload = decode_token(token, expected_type="access")
        user = _load_user_with_org(sb, payload["sub"])
        return user if (user and user.get("is_active", True)) else None
    except HTTPException:
        return None


def require_instructor(current_user: dict = Depends(get_current_user)) -> dict:
    if current_user["role"] not in {"instructor", "admin"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Instructor or admin access required",
        )
    return current_user


def require_student(current_user: dict = Depends(get_current_user)) -> dict:
    if current_user["role"] not in {"student", "admin"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Student access required",
        )
    return current_user


def require_admin(current_user: dict = Depends(get_current_user)) -> dict:
    if current_user["role"] != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access required",
        )
    return current_user


def get_course_or_404(sb: Client, course_id: str) -> dict:
    course = first_or_none(sb.table("courses").select("*").eq("id", course_id).execute())
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    return course


def assert_instructor_owns_course(course: dict, user: dict) -> dict:
    if course["organization_id"] != user["organization_id"] and user["role"] != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cross-tenant course access denied")
    if user["role"] == "admin":
        return course
    if user["role"] != "instructor" or course["instructor_id"] != user["id"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to manage this course",
        )
    return course


def assert_user_can_access_course_content(sb: Client, course: dict, user: dict) -> dict:
    if user["role"] == "admin" and course["organization_id"] == user["organization_id"]:
        return course
    if course["organization_id"] != user["organization_id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cross-tenant course access denied")
    if user["role"] == "instructor" and course["instructor_id"] == user["id"]:
        return course
    if not course.get("is_published", False):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Course is not published")
    enr = first_or_none(
        sb.table("enrollments")
        .select("id")
        .eq("course_id", course["id"])
        .eq("student_id", user["id"])
        .execute()
    )
    if not enr:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You must enroll in this course to access its content",
        )
    return course
