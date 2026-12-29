from typing import Optional

from supabase import Client

from app.database.supabase_client import first_or_none, rows_of


def log_activity(
    sb: Client,
    organization_id: str,
    user_id: str,
    action: str,
    description: str,
    course_id: Optional[str] = None,
) -> None:
    sb.table("activity_logs").insert(
        {
            "organization_id": organization_id,
            "user_id": user_id,
            "course_id": course_id,
            "action": action,
            "description": description,
        }
    ).execute()


def calculate_course_progress(sb: Client, student_id: str, course_id: str) -> dict:
    lesson_rows = rows_of(sb.table("lessons").select("id").eq("course_id", course_id).execute())
    total_lessons = len(lesson_rows)

    prog_rows = rows_of(
        sb.table("lesson_progress")
        .select("lesson_id")
        .eq("student_id", student_id)
        .eq("course_id", course_id)
        .eq("is_completed", True)
        .execute()
    )
    completed_ids = [r["lesson_id"] for r in prog_rows]
    completed_count = len(completed_ids)
    pct = round((completed_count / total_lessons) * 100.0, 2) if total_lessons > 0 else 0.0
    return {
        "completed_lessons": completed_count,
        "total_lessons": total_lessons,
        "pending_lessons": max(0, total_lessons - completed_count),
        "progress_percentage": pct,
        "completed_lesson_ids": completed_ids,
    }


def serialize_course(
    sb: Client,
    course: dict,
    current_user_id: Optional[str] = None,
    instructor_name_cache: Optional[dict[str, str]] = None,
) -> dict:
    cid = course["id"]
    module_count = len(rows_of(sb.table("modules").select("id").eq("course_id", cid).execute()))
    lesson_count = len(rows_of(sb.table("lessons").select("id").eq("course_id", cid).execute()))
    enrolled_count = len(rows_of(sb.table("enrollments").select("id").eq("course_id", cid).execute()))

    inst_id = course["instructor_id"]
    instructor_name = ""
    if instructor_name_cache is not None and inst_id in instructor_name_cache:
        instructor_name = instructor_name_cache[inst_id]
    else:
        inst = first_or_none(sb.table("users").select("full_name").eq("id", inst_id).execute())
        instructor_name = inst["full_name"] if inst else ""
        if instructor_name_cache is not None:
            instructor_name_cache[inst_id] = instructor_name

    is_enrolled = False
    progress_pct = 0.0
    last_lesson_id = None

    if current_user_id:
        enr = first_or_none(
            sb.table("enrollments")
            .select("id, last_lesson_id")
            .eq("course_id", cid)
            .eq("student_id", current_user_id)
            .execute()
        )
        if enr:
            is_enrolled = True
            last_lesson_id = enr.get("last_lesson_id")
            stats = calculate_course_progress(sb, current_user_id, cid)
            progress_pct = stats["progress_percentage"]

    return {
        "id": cid,
        "organization_id": course["organization_id"],
        "instructor_id": inst_id,
        "instructor_name": instructor_name,
        "title": course["title"],
        "description": course.get("description", ""),
        "category": course.get("category", "General"),
        "difficulty": course.get("difficulty", "Beginner"),
        "thumbnail_url": course.get("thumbnail_url", ""),
        "is_published": bool(course.get("is_published", False)),
        "module_count": module_count,
        "lesson_count": lesson_count,
        "enrolled_count": enrolled_count,
        "is_enrolled": is_enrolled,
        "progress_percentage": progress_pct,
        "last_lesson_id": last_lesson_id,
        "created_at": course["created_at"],
        "updated_at": course["updated_at"],
    }


def get_student_average_quiz_score(sb: Client, student_id: str, course_id: Optional[str] = None) -> Optional[float]:
    q = sb.table("quiz_attempts").select("percentage").eq("student_id", student_id)
    if course_id:
        q = q.eq("course_id", course_id)
    rows = rows_of(q.execute())
    if not rows:
        return None
    return round(sum(float(r["percentage"]) for r in rows) / len(rows), 2)
