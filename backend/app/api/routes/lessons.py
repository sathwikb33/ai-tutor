from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client

from app.api.deps import (
    assert_instructor_owns_course,
    assert_user_can_access_course_content,
    get_course_or_404,
    get_current_user,
    require_instructor,
)
from app.database.supabase_client import first_or_none, get_db, rows_of
from app.schemas.common import MessageResponse
from app.schemas.course import LessonCreate, LessonOut, LessonResourceOut, LessonUpdate, ReorderRequest

router = APIRouter(tags=["Lessons"])


def _serialize_lesson(sb: Client, lesson: dict, user_id: str) -> LessonOut:
    prog = first_or_none(
        sb.table("lesson_progress")
        .select("is_completed, completed_at")
        .eq("lesson_id", lesson["id"])
        .eq("student_id", user_id)
        .execute()
    )
    docs = rows_of(
        sb.table("documents").select("*").eq("lesson_id", lesson["id"]).order("created_at", desc=True).execute()
    )
    resources = [
        LessonResourceOut(
            id=d["id"],
            original_filename=d["original_filename"],
            file_type=d["file_type"],
            resource_kind=d["resource_kind"],
            file_size_bytes=int(d.get("file_size_bytes", 0)),
            status=d["status"],
            chunk_count=int(d.get("chunk_count", 0)),
            created_at=d["created_at"],
        )
        for d in docs
    ]
    return LessonOut(
        id=lesson["id"],
        course_id=lesson["course_id"],
        module_id=lesson["module_id"],
        title=lesson["title"],
        content=lesson.get("content", ""),
        topic=lesson.get("topic", "General"),
        video_url=lesson.get("video_url", ""),
        transcript=lesson.get("transcript", ""),
        duration_minutes=int(lesson.get("duration_minutes", 15)),
        order_index=int(lesson.get("order_index", 0)),
        is_completed=bool(prog["is_completed"]) if prog else False,
        completed_at=prog.get("completed_at") if prog else None,
        resources=resources,
        created_at=lesson["created_at"],
        updated_at=lesson["updated_at"],
    )


@router.post("/modules/{module_id}/lessons", response_model=LessonOut, status_code=status.HTTP_201_CREATED)
def create_lesson(
    module_id: str,
    payload: LessonCreate,
    current_user: dict = Depends(require_instructor),
    sb: Client = Depends(get_db),
):
    mod = first_or_none(sb.table("modules").select("*").eq("id", module_id).execute())
    if not mod:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found")
    course = get_course_or_404(sb, mod["course_id"])
    assert_instructor_owns_course(course, current_user)

    if payload.order_index is None:
        existing = rows_of(
            sb.table("lessons").select("order_index").eq("module_id", module_id).order("order_index", desc=True).limit(1).execute()
        )
        next_idx = (int(existing[0]["order_index"]) + 1) if existing else 0
    else:
        next_idx = payload.order_index

    res = sb.table("lessons").insert(
        {
            "course_id": course["id"],
            "module_id": module_id,
            "title": payload.title.strip(),
            "content": payload.content,
            "topic": (payload.topic or "General").strip(),
            "video_url": payload.video_url.strip(),
            "transcript": payload.transcript,
            "duration_minutes": payload.duration_minutes,
            "order_index": next_idx,
        }
    ).execute()
    lesson = first_or_none(res)
    assert lesson is not None
    return _serialize_lesson(sb, lesson, current_user["id"])


@router.get("/lessons/{lesson_id}", response_model=LessonOut)
def get_lesson(lesson_id: str, current_user: dict = Depends(get_current_user), sb: Client = Depends(get_db)):
    lesson = first_or_none(sb.table("lessons").select("*").eq("id", lesson_id).execute())
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")
    course = get_course_or_404(sb, lesson["course_id"])
    assert_user_can_access_course_content(sb, course, current_user)
    return _serialize_lesson(sb, lesson, current_user["id"])


@router.put("/lessons/{lesson_id}", response_model=LessonOut)
def update_lesson(
    lesson_id: str,
    payload: LessonUpdate,
    current_user: dict = Depends(require_instructor),
    sb: Client = Depends(get_db),
):
    lesson = first_or_none(sb.table("lessons").select("*").eq("id", lesson_id).execute())
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")
    course = get_course_or_404(sb, lesson["course_id"])
    assert_instructor_owns_course(course, current_user)

    updates: dict = {}
    for field in ("title", "content", "topic", "video_url", "transcript", "duration_minutes", "order_index"):
        val = getattr(payload, field)
        if val is not None:
            updates[field] = val.strip() if isinstance(val, str) and field in {"title", "topic", "video_url"} else val

    if payload.module_id and payload.module_id != lesson["module_id"]:
        target_mod = first_or_none(sb.table("modules").select("id, course_id").eq("id", payload.module_id).execute())
        if not target_mod or target_mod["course_id"] != course["id"]:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid target module")
        updates["module_id"] = target_mod["id"]

    if updates:
        lesson = first_or_none(sb.table("lessons").update(updates).eq("id", lesson_id).execute()) or lesson
    return _serialize_lesson(sb, lesson, current_user["id"])


@router.delete("/lessons/{lesson_id}", response_model=MessageResponse)
def delete_lesson(lesson_id: str, current_user: dict = Depends(require_instructor), sb: Client = Depends(get_db)):
    lesson = first_or_none(sb.table("lessons").select("id, course_id").eq("id", lesson_id).execute())
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")
    course = get_course_or_404(sb, lesson["course_id"])
    assert_instructor_owns_course(course, current_user)
    sb.table("lessons").delete().eq("id", lesson_id).execute()
    return MessageResponse(message="Lesson deleted")


@router.put("/modules/{module_id}/lessons/reorder", response_model=MessageResponse)
def reorder_lessons(
    module_id: str,
    payload: ReorderRequest,
    current_user: dict = Depends(require_instructor),
    sb: Client = Depends(get_db),
):
    mod = first_or_none(sb.table("modules").select("id, course_id").eq("id", module_id).execute())
    if not mod:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found")
    course = get_course_or_404(sb, mod["course_id"])
    assert_instructor_owns_course(course, current_user)

    existing_ids = {r["id"] for r in rows_of(sb.table("lessons").select("id").eq("module_id", module_id).execute())}
    for idx, lesson_id in enumerate(payload.ordered_ids):
        if lesson_id in existing_ids:
            sb.table("lessons").update({"order_index": idx}).eq("id", lesson_id).execute()
    return MessageResponse(message="Lessons reordered")
