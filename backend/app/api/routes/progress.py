from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client

from app.api.deps import (
    assert_user_can_access_course_content,
    get_course_or_404,
    require_instructor,
    require_student,
)
from app.database.supabase_client import first_or_none, get_db, rows_of, utcnow_iso
from app.schemas.progress import (
    ActivityItemOut,
    CourseProgressOut,
    InstructorDashboardOut,
    LessonCompleteRequest,
    LessonProgressOut,
    ModuleProgressOut,
    StudentDashboardOut,
)
from app.services.analytics_service import compute_topic_stats, get_student_recommendations
from app.services.course_service import calculate_course_progress, log_activity

router = APIRouter(tags=["Progress & Dashboards"])


@router.post("/lessons/{lesson_id}/complete", response_model=LessonProgressOut)
def mark_lesson_completion(
    lesson_id: str,
    payload: LessonCompleteRequest,
    current_user: dict = Depends(require_student),
    sb: Client = Depends(get_db),
):
    lesson = first_or_none(sb.table("lessons").select("*").eq("id", lesson_id).execute())
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")
    course = get_course_or_404(sb, lesson["course_id"])
    assert_user_can_access_course_content(sb, course, current_user)

    now_iso = utcnow_iso()
    prog = first_or_none(
        sb.table("lesson_progress")
        .select("*")
        .eq("student_id", current_user["id"])
        .eq("lesson_id", lesson_id)
        .execute()
    )
    if not prog:
        res = sb.table("lesson_progress").insert(
            {
                "organization_id": current_user["organization_id"],
                "student_id": current_user["id"],
                "course_id": course["id"],
                "module_id": lesson["module_id"],
                "lesson_id": lesson_id,
                "is_completed": payload.is_completed,
                "completed_at": now_iso if payload.is_completed else None,
                "last_accessed_at": now_iso,
            }
        ).execute()
        prog = first_or_none(res)
        assert prog is not None
    else:
        was_completed = bool(prog.get("is_completed", False))
        updates: dict = {"is_completed": payload.is_completed, "last_accessed_at": now_iso}
        if payload.is_completed and not was_completed:
            updates["completed_at"] = now_iso
        elif not payload.is_completed:
            updates["completed_at"] = None
        prog = first_or_none(sb.table("lesson_progress").update(updates).eq("id", prog["id"]).execute()) or prog

    sb.table("enrollments").update(
        {"last_lesson_id": lesson_id, "last_accessed_at": now_iso}
    ).eq("student_id", current_user["id"]).eq("course_id", course["id"]).execute()

    if payload.is_completed:
        log_activity(
            sb,
            current_user["organization_id"],
            current_user["id"],
            "lesson_completed",
            f"Completed lesson '{lesson['title']}' in '{course['title']}'",
            course["id"],
        )

    stats = calculate_course_progress(sb, current_user["id"], course["id"])
    return LessonProgressOut(
        lesson_id=lesson_id,
        course_id=course["id"],
        module_id=lesson["module_id"],
        is_completed=bool(prog.get("is_completed", False)),
        completed_at=prog.get("completed_at"),
        last_accessed_at=prog["last_accessed_at"],
        course_progress_percentage=stats["progress_percentage"],
        completed_lessons=stats["completed_lessons"],
        total_lessons=stats["total_lessons"],
    )


@router.post("/lessons/{lesson_id}/access", response_model=LessonProgressOut)
def track_lesson_access(
    lesson_id: str,
    current_user: dict = Depends(require_student),
    sb: Client = Depends(get_db),
):
    lesson = first_or_none(sb.table("lessons").select("*").eq("id", lesson_id).execute())
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")
    course = get_course_or_404(sb, lesson["course_id"])
    assert_user_can_access_course_content(sb, course, current_user)

    now_iso = utcnow_iso()
    prog = first_or_none(
        sb.table("lesson_progress")
        .select("*")
        .eq("student_id", current_user["id"])
        .eq("lesson_id", lesson_id)
        .execute()
    )
    if not prog:
        res = sb.table("lesson_progress").insert(
            {
                "organization_id": current_user["organization_id"],
                "student_id": current_user["id"],
                "course_id": course["id"],
                "module_id": lesson["module_id"],
                "lesson_id": lesson_id,
                "is_completed": False,
                "last_accessed_at": now_iso,
            }
        ).execute()
        prog = first_or_none(res)
        assert prog is not None
    else:
        prog = first_or_none(
            sb.table("lesson_progress").update({"last_accessed_at": now_iso}).eq("id", prog["id"]).execute()
        ) or prog

    sb.table("enrollments").update(
        {"last_lesson_id": lesson_id, "last_accessed_at": now_iso}
    ).eq("student_id", current_user["id"]).eq("course_id", course["id"]).execute()

    stats = calculate_course_progress(sb, current_user["id"], course["id"])
    return LessonProgressOut(
        lesson_id=lesson_id,
        course_id=course["id"],
        module_id=lesson["module_id"],
        is_completed=bool(prog.get("is_completed", False)),
        completed_at=prog.get("completed_at"),
        last_accessed_at=prog["last_accessed_at"],
        course_progress_percentage=stats["progress_percentage"],
        completed_lessons=stats["completed_lessons"],
        total_lessons=stats["total_lessons"],
    )


@router.get("/courses/{course_id}/progress", response_model=CourseProgressOut)
def get_course_progress(
    course_id: str,
    current_user: dict = Depends(require_student),
    sb: Client = Depends(get_db),
):
    course = get_course_or_404(sb, course_id)
    assert_user_can_access_course_content(sb, course, current_user)

    stats = calculate_course_progress(sb, current_user["id"], course_id)
    completed_set = set(stats["completed_lesson_ids"])

    modules = rows_of(sb.table("modules").select("*").eq("course_id", course_id).order("order_index").execute())
    lessons = rows_of(sb.table("lessons").select("id, module_id").eq("course_id", course_id).execute())
    by_mod: dict[str, list[str]] = {}
    for l in lessons:
        by_mod.setdefault(l["module_id"], []).append(l["id"])

    mod_out: list[ModuleProgressOut] = []
    for mod in modules:
        lids = by_mod.get(mod["id"], [])
        total_l = len(lids)
        done_l = sum(1 for lid in lids if lid in completed_set)
        mod_out.append(
            ModuleProgressOut(
                module_id=mod["id"],
                title=mod["title"],
                order_index=int(mod.get("order_index", 0)),
                completed_lessons=done_l,
                total_lessons=total_l,
                completion_percentage=round((done_l / total_l) * 100.0, 2) if total_l else 0.0,
            )
        )

    enrollment = first_or_none(
        sb.table("enrollments")
        .select("last_lesson_id, last_accessed_at")
        .eq("student_id", current_user["id"])
        .eq("course_id", course_id)
        .execute()
    )
    return CourseProgressOut(
        course_id=course_id,
        course_title=course["title"],
        student_id=current_user["id"],
        completed_lessons=stats["completed_lessons"],
        total_lessons=stats["total_lessons"],
        pending_lessons=stats["pending_lessons"],
        progress_percentage=stats["progress_percentage"],
        last_lesson_id=enrollment.get("last_lesson_id") if enrollment else None,
        last_accessed_at=enrollment.get("last_accessed_at") if enrollment else None,
        modules=mod_out,
        completed_lesson_ids=stats["completed_lesson_ids"],
    )


@router.get("/dashboard/student", response_model=StudentDashboardOut)
def get_student_dashboard(current_user: dict = Depends(require_student), sb: Client = Depends(get_db)):
    enrollments = rows_of(
        sb.table("enrollments")
        .select("*")
        .eq("student_id", current_user["id"])
        .eq("organization_id", current_user["organization_id"])
        .order("enrolled_at", desc=True)
        .execute()
    )

    course_ids = [e["course_id"] for e in enrollments]
    course_map: dict[str, dict] = {}
    lesson_title_map: dict[str, str] = {}
    if course_ids:
        courses = rows_of(sb.table("courses").select("*").in_("id", course_ids).eq("is_published", True).execute())
        course_map = {c["id"]: c for c in courses}
        last_ids = [e["last_lesson_id"] for e in enrollments if e.get("last_lesson_id")]
        if last_ids:
            l_rows = rows_of(sb.table("lessons").select("id, title").in_("id", last_ids).execute())
            lesson_title_map = {l["id"]: l["title"] for l in l_rows}

    total_lessons = 0
    total_completed = 0
    continue_learning = []

    for enr in enrollments:
        course = course_map.get(enr["course_id"])
        if not course:
            continue
        prog = calculate_course_progress(sb, current_user["id"], course["id"])
        total_lessons += prog["total_lessons"]
        total_completed += prog["completed_lessons"]
        continue_learning.append(
            {
                "course_id": course["id"],
                "course_title": course["title"],
                "category": course.get("category", "General"),
                "difficulty": course.get("difficulty", "Beginner"),
                "thumbnail_url": course.get("thumbnail_url", ""),
                "progress_percentage": prog["progress_percentage"],
                "completed_lessons": prog["completed_lessons"],
                "total_lessons": prog["total_lessons"],
                "last_lesson_id": enr.get("last_lesson_id"),
                "last_lesson_title": lesson_title_map.get(enr.get("last_lesson_id") or ""),
                "last_accessed_at": enr.get("last_accessed_at"),
            }
        )

    overall_pct = round((total_completed / total_lessons) * 100.0, 2) if total_lessons > 0 else 0.0
    attempts = rows_of(sb.table("quiz_attempts").select("percentage").eq("student_id", current_user["id"]).execute())
    avg_quiz = round(sum(float(a["percentage"]) for a in attempts) / len(attempts), 2) if attempts else 0.0

    topics = compute_topic_stats(sb, student_id=current_user["id"], organization_id=current_user["organization_id"])
    weak_topics = [t for t in topics if t["is_weak"]]
    recs = get_student_recommendations(sb, current_user["id"], current_user["organization_id"], weak_topics, limit=4)

    logs = rows_of(
        sb.table("activity_logs")
        .select("*")
        .eq("user_id", current_user["id"])
        .order("created_at", desc=True)
        .limit(10)
        .execute()
    )
    activity_items = [
        ActivityItemOut(
            id=a["id"],
            action=a["action"],
            description=a["description"],
            course_id=a.get("course_id"),
            created_at=a["created_at"],
        )
        for a in logs
    ]

    return StudentDashboardOut(
        enrolled_courses=len(continue_learning),
        completed_lessons=total_completed,
        total_lessons=total_lessons,
        overall_progress_percentage=overall_pct,
        quizzes_attempted=len(attempts),
        average_quiz_score=avg_quiz,
        continue_learning=continue_learning[:6],
        recent_activity=activity_items,
        weak_topics=weak_topics[:5],
        recommended_lessons=recs,
    )


@router.get("/dashboard/instructor", response_model=InstructorDashboardOut)
def get_instructor_dashboard(current_user: dict = Depends(require_instructor), sb: Client = Depends(get_db)):
    q = sb.table("courses").select("*").eq("organization_id", current_user["organization_id"])
    if current_user["role"] != "admin":
        q = q.eq("instructor_id", current_user["id"])
    courses = rows_of(q.order("created_at", desc=True).execute())
    course_ids = [c["id"] for c in courses]

    if not course_ids:
        return InstructorDashboardOut(
            total_courses=0,
            published_courses=0,
            total_students=0,
            total_lessons=0,
            total_documents=0,
            total_quizzes=0,
            average_completion_rate=0.0,
            average_quiz_score=0.0,
            course_analytics=[],
            recent_activity=[],
        )

    all_enrollments = rows_of(sb.table("enrollments").select("course_id, student_id").in_("course_id", course_ids).execute())
    all_lessons = rows_of(sb.table("lessons").select("id, course_id").in_("course_id", course_ids).execute())
    all_docs = rows_of(sb.table("documents").select("id").in_("course_id", course_ids).execute())
    all_quizzes = rows_of(sb.table("quizzes").select("id").in_("course_id", course_ids).execute())
    all_attempts = rows_of(sb.table("quiz_attempts").select("course_id, percentage").in_("course_id", course_ids).execute())

    published_count = sum(1 for c in courses if c.get("is_published"))
    total_students = len({e["student_id"] for e in all_enrollments})

    completion_rates: list[float] = []
    quiz_scores = [float(a["percentage"]) for a in all_attempts]
    course_analytics = []

    for c in courses:
        cid = c["id"]
        c_lessons = sum(1 for l in all_lessons if l["course_id"] == cid)
        c_enr = [e for e in all_enrollments if e["course_id"] == cid]
        c_student_rates = []
        for enr in c_enr:
            prog = calculate_course_progress(sb, enr["student_id"], cid)
            c_student_rates.append(prog["progress_percentage"])
            completion_rates.append(prog["progress_percentage"])
        c_avg_comp = round(sum(c_student_rates) / len(c_student_rates), 2) if c_student_rates else 0.0

        c_att = [float(a["percentage"]) for a in all_attempts if a["course_id"] == cid]
        c_avg_quiz = round(sum(c_att) / len(c_att), 2) if c_att else 0.0

        course_analytics.append(
            {
                "course_id": cid,
                "title": c["title"],
                "is_published": bool(c.get("is_published")),
                "enrolled_students": len(c_enr),
                "total_lessons": c_lessons,
                "average_completion_rate": c_avg_comp,
                "average_quiz_score": c_avg_quiz,
                "quiz_attempts": len(c_att),
            }
        )

    avg_completion = round(sum(completion_rates) / len(completion_rates), 2) if completion_rates else 0.0
    avg_quiz = round(sum(quiz_scores) / len(quiz_scores), 2) if quiz_scores else 0.0

    logs = rows_of(
        sb.table("activity_logs")
        .select("*")
        .eq("organization_id", current_user["organization_id"])
        .order("created_at", desc=True)
        .limit(30)
        .execute()
    )
    cid_set = set(course_ids)
    filtered_logs = [l for l in logs if l.get("course_id") in cid_set or l.get("user_id") == current_user["id"]][:12]
    activity_items = [
        ActivityItemOut(
            id=a["id"],
            action=a["action"],
            description=a["description"],
            course_id=a.get("course_id"),
            created_at=a["created_at"],
        )
        for a in filtered_logs
    ]

    return InstructorDashboardOut(
        total_courses=len(courses),
        published_courses=published_count,
        total_students=total_students,
        total_lessons=len(all_lessons),
        total_documents=len(all_docs),
        total_quizzes=len(all_quizzes),
        average_completion_rate=avg_completion,
        average_quiz_score=avg_quiz,
        course_analytics=course_analytics,
        recent_activity=activity_items,
    )
