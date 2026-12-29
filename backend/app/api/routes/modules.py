from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client

from app.api.deps import assert_instructor_owns_course, get_course_or_404, require_instructor
from app.database.supabase_client import first_or_none, get_db, rows_of
from app.schemas.common import MessageResponse
from app.schemas.course import ModuleCreate, ModuleOut, ModuleUpdate, ReorderRequest

router = APIRouter(tags=["Modules"])


@router.post("/courses/{course_id}/modules", response_model=ModuleOut, status_code=status.HTTP_201_CREATED)
def create_module(
    course_id: str,
    payload: ModuleCreate,
    current_user: dict = Depends(require_instructor),
    sb: Client = Depends(get_db),
):
    course = get_course_or_404(sb, course_id)
    assert_instructor_owns_course(course, current_user)

    if payload.order_index is None:
        existing = rows_of(
            sb.table("modules").select("order_index").eq("course_id", course_id).order("order_index", desc=True).limit(1).execute()
        )
        next_idx = (int(existing[0]["order_index"]) + 1) if existing else 0
    else:
        next_idx = payload.order_index

    res = sb.table("modules").insert(
        {
            "course_id": course_id,
            "title": payload.title.strip(),
            "description": payload.description.strip(),
            "order_index": next_idx,
        }
    ).execute()
    mod = first_or_none(res)
    assert mod is not None
    return ModuleOut(
        id=mod["id"],
        course_id=mod["course_id"],
        title=mod["title"],
        description=mod.get("description", ""),
        order_index=int(mod.get("order_index", 0)),
        lessons=[],
        lesson_count=0,
        completed_count=0,
        completion_percentage=0.0,
        created_at=mod["created_at"],
        updated_at=mod["updated_at"],
    )


@router.put("/modules/{module_id}", response_model=ModuleOut)
def update_module(
    module_id: str,
    payload: ModuleUpdate,
    current_user: dict = Depends(require_instructor),
    sb: Client = Depends(get_db),
):
    mod = first_or_none(sb.table("modules").select("*").eq("id", module_id).execute())
    if not mod:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found")
    course = get_course_or_404(sb, mod["course_id"])
    assert_instructor_owns_course(course, current_user)

    updates: dict = {}
    if payload.title is not None:
        updates["title"] = payload.title.strip()
    if payload.description is not None:
        updates["description"] = payload.description.strip()
    if payload.order_index is not None:
        updates["order_index"] = payload.order_index
    if updates:
        mod = first_or_none(sb.table("modules").update(updates).eq("id", module_id).execute()) or mod

    l_count = len(rows_of(sb.table("lessons").select("id").eq("module_id", module_id).execute()))
    return ModuleOut(
        id=mod["id"],
        course_id=mod["course_id"],
        title=mod["title"],
        description=mod.get("description", ""),
        order_index=int(mod.get("order_index", 0)),
        lessons=[],
        lesson_count=l_count,
        completed_count=0,
        completion_percentage=0.0,
        created_at=mod["created_at"],
        updated_at=mod["updated_at"],
    )


@router.delete("/modules/{module_id}", response_model=MessageResponse)
def delete_module(module_id: str, current_user: dict = Depends(require_instructor), sb: Client = Depends(get_db)):
    mod = first_or_none(sb.table("modules").select("id, course_id").eq("id", module_id).execute())
    if not mod:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found")
    course = get_course_or_404(sb, mod["course_id"])
    assert_instructor_owns_course(course, current_user)
    sb.table("modules").delete().eq("id", module_id).execute()
    return MessageResponse(message="Module deleted")


@router.put("/courses/{course_id}/modules/reorder", response_model=MessageResponse)
def reorder_modules(
    course_id: str,
    payload: ReorderRequest,
    current_user: dict = Depends(require_instructor),
    sb: Client = Depends(get_db),
):
    course = get_course_or_404(sb, course_id)
    assert_instructor_owns_course(course, current_user)

    existing_ids = {r["id"] for r in rows_of(sb.table("modules").select("id").eq("course_id", course_id).execute())}
    for idx, mod_id in enumerate(payload.ordered_ids):
        if mod_id in existing_ids:
            sb.table("modules").update({"order_index": idx}).eq("id", mod_id).execute()
    return MessageResponse(message="Modules reordered")
