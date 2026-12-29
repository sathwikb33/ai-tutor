from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from supabase import Client

from app.api.deps import (
    assert_instructor_owns_course,
    assert_user_can_access_course_content,
    get_course_or_404,
    get_current_user,
    get_optional_user,
    require_instructor,
    require_student,
)
from app.core.config import settings
from app.database.supabase_client import first_or_none, get_db, rows_of
from app.schemas.common import MessageResponse
from app.schemas.course import (
    CourseCatalogDetailOut,
    CourseCreate,
    CourseDetailOut,
    CourseOut,
    CourseUpdate,
    EnrollmentOut,
    LessonOut,
    LessonResourceOut,
    LessonSummaryOut,
    ModuleOut,
    ModulePreviewOut,
)
from app.services.course_service import (
    calculate_course_progress,
    get_student_average_quiz_score,
    log_activity,
    serialize_course,
)
from app.services.storage_service import (
    ALLOWED_IMAGE_EXTENSIONS,
    get_public_storage_url,
    read_and_validate_upload,
    upload_to_supabase_storage,
)

router = APIRouter(prefix="/courses", tags=["Courses"])


def _build_full_course_detail(sb: Client, course: dict, user: dict) -> CourseDetailOut:
    cid = course["id"]
    base = serialize_course(sb, course, current_user_id=user["id"])

    prog_rows = rows_of(
        sb.table("lesson_progress")
        .select("lesson_id, is_completed, completed_at")
        .eq("student_id", user["id"])
        .eq("course_id", cid)
        .execute()
    )
    completed_ids = {r["lesson_id"] for r in prog_rows if r.get("is_completed")}
    completed_at_map = {r["lesson_id"]: r.get("completed_at") for r in prog_rows}

    modules = rows_of(sb.table("modules").select("*").eq("course_id", cid).order("order_index").execute())
    all_lessons = rows_of(sb.table("lessons").select("*").eq("course_id", cid).order("order_index").execute())
    all_docs = rows_of(sb.table("documents").select("*").eq("course_id", cid).order("created_at", desc=True).execute())

    docs_by_lesson: dict[str, list[dict]] = {}
    for d in all_docs:
        lid = d.get("lesson_id")
        if lid:
            docs_by_lesson.setdefault(lid, []).append(d)

    lessons_by_mod: dict[str, list[dict]] = {}
    for l in all_lessons:
        lessons_by_mod.setdefault(l["module_id"], []).append(l)

    modules_out: list[ModuleOut] = []
    for mod in modules:
        lesson_items: list[LessonOut] = []
        mod_completed = 0
        for l in lessons_by_mod.get(mod["id"], []):
            is_done = l["id"] in completed_ids
            if is_done:
                mod_completed += 1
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
                for d in docs_by_lesson.get(l["id"], [])
            ]
            lesson_items.append(
                LessonOut(
                    id=l["id"],
                    course_id=l["course_id"],
                    module_id=l["module_id"],
                    title=l["title"],
                    content=l.get("content", ""),
                    topic=l.get("topic", "General"),
                    video_url=l.get("video_url", ""),
                    transcript=l.get("transcript", ""),
                    duration_minutes=int(l.get("duration_minutes", 15)),
                    order_index=int(l.get("order_index", 0)),
                    is_completed=is_done,
                    completed_at=completed_at_map.get(l["id"]),
                    resources=resources,
                    created_at=l["created_at"],
                    updated_at=l["updated_at"],
                )
            )
        total_l = len(lesson_items)
        pct = round((mod_completed / total_l) * 100.0, 2) if total_l > 0 else 0.0
        modules_out.append(
            ModuleOut(
                id=mod["id"],
                course_id=mod["course_id"],
                title=mod["title"],
                description=mod.get("description", ""),
                order_index=int(mod.get("order_index", 0)),
                lessons=lesson_items,
                lesson_count=total_l,
                completed_count=mod_completed,
                completion_percentage=pct,
                created_at=mod["created_at"],
                updated_at=mod["updated_at"],
            )
        )

    return CourseDetailOut(**base, modules=modules_out)


@router.get("/catalog", response_model=list[CourseOut])
def browse_catalog(
    search: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    difficulty: Optional[str] = Query(default=None),
    optional_user: Optional[dict] = Depends(get_optional_user),
    sb: Client = Depends(get_db),
):
    q = sb.table("courses").select("*").eq("is_published", True)
    if optional_user:
        q = q.eq("organization_id", optional_user["organization_id"])
    if category and category != "All":
        q = q.eq("category", category)
    if difficulty and difficulty != "All":
        q = q.eq("difficulty", difficulty)
    courses = rows_of(q.order("created_at", desc=True).execute())

    if search:
        needle = search.strip().lower()
        courses = [
            c
            for c in courses
            if needle in c["title"].lower()
            or needle in (c.get("description") or "").lower()
            or needle in (c.get("category") or "").lower()
        ]

    uid = optional_user["id"] if optional_user else None
    name_cache: dict[str, str] = {}
    return [serialize_course(sb, c, current_user_id=uid, instructor_name_cache=name_cache) for c in courses]


@router.get("/catalog/{course_id}", response_model=CourseCatalogDetailOut)
def get_catalog_course_detail(
    course_id: str,
    optional_user: Optional[dict] = Depends(get_optional_user),
    sb: Client = Depends(get_db),
):
    course = get_course_or_404(sb, course_id)
    if not course.get("is_published", False):
        if not optional_user or (
            course["instructor_id"] != optional_user["id"] and optional_user["role"] != "admin"
        ):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    elif optional_user and course["organization_id"] != optional_user["organization_id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cross-tenant course access denied")

    base = serialize_course(sb, course, current_user_id=optional_user["id"] if optional_user else None)
    modules = rows_of(sb.table("modules").select("*").eq("course_id", course["id"]).order("order_index").execute())
    all_lessons = rows_of(sb.table("lessons").select("*").eq("course_id", course["id"]).order("order_index").execute())
    lessons_by_mod: dict[str, list[dict]] = {}
    for l in all_lessons:
        lessons_by_mod.setdefault(l["module_id"], []).append(l)

    previews: list[ModulePreviewOut] = []
    for m in modules:
        summaries = [
            LessonSummaryOut(
                id=l["id"],
                course_id=l["course_id"],
                module_id=l["module_id"],
                title=l["title"],
                topic=l.get("topic", "General"),
                duration_minutes=int(l.get("duration_minutes", 15)),
                order_index=int(l.get("order_index", 0)),
                has_video=bool(l.get("video_url")),
            )
            for l in lessons_by_mod.get(m["id"], [])
        ]
        previews.append(
            ModulePreviewOut(
                id=m["id"],
                title=m["title"],
                description=m.get("description", ""),
                order_index=int(m.get("order_index", 0)),
                lessons=summaries,
                lesson_count=len(summaries),
            )
        )
    return CourseCatalogDetailOut(**base, modules=previews)


@router.get("/categories", response_model=list[str])
def list_categories(sb: Client = Depends(get_db)):
    rows = rows_of(sb.table("courses").select("category").eq("is_published", True).execute())
    return sorted({r["category"] for r in rows if r.get("category")})


@router.get("/instructor/mine", response_model=list[CourseOut])
def list_instructor_courses(current_user: dict = Depends(require_instructor), sb: Client = Depends(get_db)):
    q = sb.table("courses").select("*").eq("organization_id", current_user["organization_id"])
    if current_user["role"] != "admin":
        q = q.eq("instructor_id", current_user["id"])
    courses = rows_of(q.order("updated_at", desc=True).execute())
    name_cache: dict[str, str] = {}
    return [serialize_course(sb, c, current_user_id=current_user["id"], instructor_name_cache=name_cache) for c in courses]


@router.get("/student/enrolled", response_model=list[CourseOut])
def list_enrolled_courses(current_user: dict = Depends(require_student), sb: Client = Depends(get_db)):
    enrollments = rows_of(
        sb.table("enrollments")
        .select("course_id, last_accessed_at, enrolled_at")
        .eq("student_id", current_user["id"])
        .eq("organization_id", current_user["organization_id"])
        .order("enrolled_at", desc=True)
        .execute()
    )
    if not enrollments:
        return []
    course_ids = [e["course_id"] for e in enrollments]
    courses = rows_of(sb.table("courses").select("*").in_("id", course_ids).eq("is_published", True).execute())
    course_map = {c["id"]: c for c in courses}
    name_cache: dict[str, str] = {}
    return [
        serialize_course(sb, course_map[e["course_id"]], current_user_id=current_user["id"], instructor_name_cache=name_cache)
        for e in enrollments
        if e["course_id"] in course_map
    ]


@router.post("", response_model=CourseOut, status_code=status.HTTP_201_CREATED)
def create_course(
    payload: CourseCreate,
    current_user: dict = Depends(require_instructor),
    sb: Client = Depends(get_db),
):
    res = sb.table("courses").insert(
        {
            "organization_id": current_user["organization_id"],
            "instructor_id": current_user["id"],
            "title": payload.title.strip(),
            "description": payload.description.strip(),
            "category": payload.category.strip(),
            "difficulty": payload.difficulty,
            "thumbnail_url": payload.thumbnail_url.strip(),
            "is_published": payload.is_published,
        }
    ).execute()
    course = first_or_none(res)
    assert course is not None
    log_activity(
        sb,
        current_user["organization_id"],
        current_user["id"],
        "course_created",
        f"Created course '{course['title']}'",
        course["id"],
    )
    return serialize_course(sb, course, current_user_id=current_user["id"])


@router.get("/{course_id}", response_model=CourseDetailOut)
def get_course_detail(course_id: str, current_user: dict = Depends(get_current_user), sb: Client = Depends(get_db)):
    course = get_course_or_404(sb, course_id)
    assert_user_can_access_course_content(sb, course, current_user)
    return _build_full_course_detail(sb, course, current_user)


@router.put("/{course_id}", response_model=CourseOut)
def update_course(
    course_id: str,
    payload: CourseUpdate,
    current_user: dict = Depends(require_instructor),
    sb: Client = Depends(get_db),
):
    course = get_course_or_404(sb, course_id)
    assert_instructor_owns_course(course, current_user)

    updates: dict = {}
    for field in ("title", "description", "category", "difficulty", "thumbnail_url", "is_published"):
        val = getattr(payload, field)
        if val is not None:
            updates[field] = val.strip() if isinstance(val, str) else val

    if updates:
        res = sb.table("courses").update(updates).eq("id", course_id).execute()
        course = first_or_none(res) or course
        log_activity(
            sb,
            current_user["organization_id"],
            current_user["id"],
            "course_updated",
            f"Updated course '{course['title']}'",
            course["id"],
        )
    return serialize_course(sb, course, current_user_id=current_user["id"])


@router.patch("/{course_id}/publish", response_model=CourseOut)
def toggle_publish_course(
    course_id: str,
    is_published: bool = Query(...),
    current_user: dict = Depends(require_instructor),
    sb: Client = Depends(get_db),
):
    course = get_course_or_404(sb, course_id)
    assert_instructor_owns_course(course, current_user)
    res = sb.table("courses").update({"is_published": is_published}).eq("id", course_id).execute()
    updated = first_or_none(res) or course
    log_activity(
        sb,
        current_user["organization_id"],
        current_user["id"],
        "course_published" if is_published else "course_unpublished",
        f"{'Published' if is_published else 'Unpublished'} course '{updated['title']}'",
        course_id,
    )
    return serialize_course(sb, updated, current_user_id=current_user["id"])


@router.delete("/{course_id}", response_model=MessageResponse)
def delete_course(course_id: str, current_user: dict = Depends(require_instructor), sb: Client = Depends(get_db)):
    course = get_course_or_404(sb, course_id)
    assert_instructor_owns_course(course, current_user)
    title = course["title"]
    sb.table("courses").delete().eq("id", course_id).execute()
    log_activity(
        sb,
        current_user["organization_id"],
        current_user["id"],
        "course_deleted",
        f"Deleted course '{title}'",
        None,
    )
    return MessageResponse(message=f"Course '{title}' deleted")


@router.post("/{course_id}/thumbnail", response_model=CourseOut)
def upload_course_thumbnail(
    course_id: str,
    file: UploadFile = File(...),
    current_user: dict = Depends(require_instructor),
    sb: Client = Depends(get_db),
):
    course = get_course_or_404(sb, course_id)
    assert_instructor_owns_course(course, current_user)

    data, _orig, stored_name, _ext = read_and_validate_upload(file, ALLOWED_IMAGE_EXTENSIONS, max_bytes=10 * 1024 * 1024)
    storage_path = f"{course['organization_id']}/{course_id}/{stored_name}"
    upload_to_supabase_storage(
        sb=sb,
        bucket=settings.SUPABASE_THUMBNAILS_BUCKET,
        storage_path=storage_path,
        data=data,
        content_type=file.content_type or "image/png",
        upsert=True,
    )
    public_url = get_public_storage_url(sb, settings.SUPABASE_THUMBNAILS_BUCKET, storage_path)
    res = sb.table("courses").update({"thumbnail_url": public_url}).eq("id", course_id).execute()
    updated = first_or_none(res) or course
    return serialize_course(sb, updated, current_user_id=current_user["id"])


@router.post("/{course_id}/enroll", response_model=EnrollmentOut, status_code=status.HTTP_201_CREATED)
def enroll_in_course(course_id: str, current_user: dict = Depends(require_student), sb: Client = Depends(get_db)):
    course = get_course_or_404(sb, course_id)
    if course["organization_id"] != current_user["organization_id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cross-tenant enrollment denied")
    if not course.get("is_published", False):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot enroll in an unpublished course")

    existing = first_or_none(
        sb.table("enrollments")
        .select("id")
        .eq("student_id", current_user["id"])
        .eq("course_id", course_id)
        .execute()
    )
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="You are already enrolled in this course")

    enr_res = sb.table("enrollments").insert(
        {
            "organization_id": current_user["organization_id"],
            "student_id": current_user["id"],
            "course_id": course_id,
        }
    ).execute()
    enr = first_or_none(enr_res)
    assert enr is not None
    log_activity(
        sb,
        current_user["organization_id"],
        current_user["id"],
        "course_enrolled",
        f"Enrolled in '{course['title']}'",
        course_id,
    )
    prog = calculate_course_progress(sb, current_user["id"], course_id)
    return EnrollmentOut(
        id=enr["id"],
        course_id=enr["course_id"],
        student_id=enr["student_id"],
        student_name=current_user["full_name"],
        student_email=current_user["email"],
        enrolled_at=enr["enrolled_at"],
        last_lesson_id=enr.get("last_lesson_id"),
        last_accessed_at=enr.get("last_accessed_at"),
        completed_lessons=prog["completed_lessons"],
        total_lessons=prog["total_lessons"],
        progress_percentage=prog["progress_percentage"],
        average_quiz_score=get_student_average_quiz_score(sb, current_user["id"], course_id),
    )


@router.get("/{course_id}/students", response_model=list[EnrollmentOut])
def list_course_students(course_id: str, current_user: dict = Depends(require_instructor), sb: Client = Depends(get_db)):
    course = get_course_or_404(sb, course_id)
    assert_instructor_owns_course(course, current_user)
    enrollments = rows_of(
        sb.table("enrollments").select("*").eq("course_id", course_id).order("enrolled_at", desc=True).execute()
    )
    if not enrollments:
        return []
    student_ids = list({e["student_id"] for e in enrollments})
    users = rows_of(sb.table("users").select("id, full_name, email").in_("id", student_ids).execute())
    user_map = {u["id"]: u for u in users}

    items = []
    for enr in enrollments:
        u = user_map.get(enr["student_id"], {})
        prog = calculate_course_progress(sb, enr["student_id"], course_id)
        items.append(
            EnrollmentOut(
                id=enr["id"],
                course_id=enr["course_id"],
                student_id=enr["student_id"],
                student_name=u.get("full_name", "Unknown"),
                student_email=u.get("email", ""),
                enrolled_at=enr["enrolled_at"],
                last_lesson_id=enr.get("last_lesson_id"),
                last_accessed_at=enr.get("last_accessed_at"),
                completed_lessons=prog["completed_lessons"],
                total_lessons=prog["total_lessons"],
                progress_percentage=prog["progress_percentage"],
                average_quiz_score=get_student_average_quiz_score(sb, enr["student_id"], course_id),
            )
        )
    return items
