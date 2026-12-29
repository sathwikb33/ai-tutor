from fastapi import APIRouter, Depends
from supabase import Client

from app.api.deps import (
    assert_instructor_owns_course,
    get_course_or_404,
    get_current_user,
    require_instructor,
    require_student,
)
from app.database.supabase_client import get_db, rows_of
from app.schemas.analytics import (
    AIUsageSummaryOut,
    InstructorCourseAnalyticsOut,
    StudentAnalyticsOut,
)
from app.services.analytics_service import (
    build_ai_usage_summary,
    build_student_analytics,
    compute_topic_stats,
)
from app.services.course_service import calculate_course_progress

router = APIRouter(prefix="/analytics", tags=["Analytics & Recommendations"])


@router.get("/student", response_model=StudentAnalyticsOut)
def get_student_analytics(current_user: dict = Depends(require_student), sb: Client = Depends(get_db)):
    return build_student_analytics(sb, current_user["id"], current_user["organization_id"])


@router.get("/instructor/courses/{course_id}", response_model=InstructorCourseAnalyticsOut)
def get_instructor_course_analytics(
    course_id: str,
    current_user: dict = Depends(require_instructor),
    sb: Client = Depends(get_db),
):
    course = get_course_or_404(sb, course_id)
    assert_instructor_owns_course(course, current_user)

    total_lessons = len(rows_of(sb.table("lessons").select("id").eq("course_id", course_id).execute()))
    enrollments = rows_of(sb.table("enrollments").select("*").eq("course_id", course_id).execute())
    attempts = rows_of(sb.table("quiz_attempts").select("*").eq("course_id", course_id).execute())

    student_ids = list({e["student_id"] for e in enrollments})
    user_map = {}
    if student_ids:
        user_map = {
            u["id"]: u
            for u in rows_of(sb.table("users").select("id, full_name, email").in_("id", student_ids).execute())
        }

    student_perf = []
    completion_rates = []
    for enr in enrollments:
        sid = enr["student_id"]
        student = user_map.get(sid, {})
        prog = calculate_course_progress(sb, sid, course_id)
        completion_rates.append(prog["progress_percentage"])
        s_att = [float(a["percentage"]) for a in attempts if a["student_id"] == sid]
        s_avg = round(sum(s_att) / len(s_att), 2) if s_att else 0.0
        student_perf.append(
            {
                "student_id": sid,
                "student_name": student.get("full_name", "Unknown"),
                "student_email": student.get("email", ""),
                "completed_lessons": prog["completed_lessons"],
                "total_lessons": prog["total_lessons"],
                "progress_percentage": prog["progress_percentage"],
                "quiz_attempts": len(s_att),
                "average_quiz_score": s_avg,
            }
        )

    avg_comp = round(sum(completion_rates) / len(completion_rates), 2) if completion_rates else 0.0
    avg_quiz = round(sum(float(a["percentage"]) for a in attempts) / len(attempts), 2) if attempts else 0.0
    topics = compute_topic_stats(sb, course_id=course_id, organization_id=course["organization_id"])
    weak_topics = [t for t in topics if t["is_weak"]]

    return InstructorCourseAnalyticsOut(
        course_id=course_id,
        course_title=course["title"],
        is_published=bool(course.get("is_published")),
        enrolled_students=len(enrollments),
        total_lessons=total_lessons,
        average_completion_rate=avg_comp,
        average_quiz_score=avg_quiz,
        quiz_attempts=len(attempts),
        weak_topics=weak_topics,
        student_performance=student_perf,
    )


@router.get("/instructor/students")
def list_all_instructor_students(current_user: dict = Depends(require_instructor), sb: Client = Depends(get_db)):
    q = sb.table("courses").select("id, title").eq("organization_id", current_user["organization_id"])
    if current_user["role"] != "admin":
        q = q.eq("instructor_id", current_user["id"])
    courses = rows_of(q.execute())
    course_map = {c["id"]: c["title"] for c in courses}
    if not course_map:
        return []

    enrollments = rows_of(
        sb.table("enrollments")
        .select("*")
        .in_("course_id", list(course_map.keys()))
        .order("enrolled_at", desc=True)
        .execute()
    )
    if not enrollments:
        return []

    student_ids = list({e["student_id"] for e in enrollments})
    user_map = {
        u["id"]: u
        for u in rows_of(sb.table("users").select("id, full_name, email").in_("id", student_ids).execute())
    }
    attempts = rows_of(
        sb.table("quiz_attempts")
        .select("student_id, course_id, percentage")
        .in_("course_id", list(course_map.keys()))
        .execute()
    )

    rows = []
    for enr in enrollments:
        sid = enr["student_id"]
        cid = enr["course_id"]
        student = user_map.get(sid, {})
        prog = calculate_course_progress(sb, sid, cid)
        s_att = [float(a["percentage"]) for a in attempts if a["student_id"] == sid and a["course_id"] == cid]
        s_avg = round(sum(s_att) / len(s_att), 2) if s_att else None
        rows.append(
            {
                "enrollment_id": enr["id"],
                "student_id": sid,
                "student_name": student.get("full_name", "Unknown"),
                "student_email": student.get("email", ""),
                "course_id": cid,
                "course_title": course_map.get(cid, ""),
                "enrolled_at": enr["enrolled_at"],
                "completed_lessons": prog["completed_lessons"],
                "total_lessons": prog["total_lessons"],
                "progress_percentage": prog["progress_percentage"],
                "quiz_attempts": len(s_att),
                "average_quiz_score": s_avg,
            }
        )
    return rows


@router.get("/ai-usage", response_model=AIUsageSummaryOut)
def get_ai_usage(current_user: dict = Depends(get_current_user), sb: Client = Depends(get_db)):
    uid = None if current_user["role"] == "admin" else current_user["id"]
    return build_ai_usage_summary(sb, current_user["organization_id"], user_id=uid)
