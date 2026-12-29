from collections import defaultdict
from datetime import datetime
from typing import Optional

from supabase import Client

from app.core.config import settings
from app.database.supabase_client import rows_of
from app.services.course_service import calculate_course_progress


def compute_topic_stats(
    sb: Client,
    student_id: Optional[str] = None,
    course_id: Optional[str] = None,
    organization_id: Optional[str] = None,
    weak_threshold: Optional[float] = None,
) -> list[dict]:
    threshold = weak_threshold if weak_threshold is not None else settings.WEAK_TOPIC_THRESHOLD

    att_q = sb.table("quiz_attempts").select("id")
    if student_id:
        att_q = att_q.eq("student_id", student_id)
    if course_id:
        att_q = att_q.eq("course_id", course_id)
    if organization_id:
        att_q = att_q.eq("organization_id", organization_id)
    attempts = rows_of(att_q.execute())
    attempt_ids = [a["id"] for a in attempts]
    if not attempt_ids:
        return []

    answers = rows_of(
        sb.table("quiz_answers").select("question_id, is_correct").in_("attempt_id", attempt_ids).execute()
    )
    if not answers:
        return []

    question_ids = list({a["question_id"] for a in answers})
    questions = rows_of(
        sb.table("quiz_questions").select("id, topic").in_("id", question_ids).execute()
    )
    topic_map = {q["id"]: (q.get("topic") or "General").strip() for q in questions}

    buckets: dict[str, dict[str, int]] = defaultdict(lambda: {"correct": 0, "total": 0})
    for ans in answers:
        key = topic_map.get(ans["question_id"], "General")
        buckets[key]["total"] += 1
        if ans.get("is_correct"):
            buckets[key]["correct"] += 1

    results = []
    for topic, stats in buckets.items():
        pct = round((stats["correct"] / stats["total"]) * 100.0, 2) if stats["total"] else 0.0
        results.append(
            {
                "topic": topic,
                "correct": stats["correct"],
                "total": stats["total"],
                "percentage": pct,
                "is_weak": pct < threshold,
            }
        )
    results.sort(key=lambda x: (x["percentage"], -x["total"]))
    return results


def get_student_recommendations(
    sb: Client,
    student_id: str,
    organization_id: str,
    weak_topics: list[dict],
    limit: int = 8,
) -> list[dict]:
    enrollments = rows_of(
        sb.table("enrollments")
        .select("course_id")
        .eq("student_id", student_id)
        .eq("organization_id", organization_id)
        .execute()
    )
    course_ids = [e["course_id"] for e in enrollments]
    if not course_ids:
        return []

    courses = rows_of(sb.table("courses").select("id, title").in_("id", course_ids).execute())
    course_title_map = {c["id"]: c["title"] for c in courses}

    completed_ids = {
        r["lesson_id"]
        for r in rows_of(
            sb.table("lesson_progress")
            .select("lesson_id")
            .eq("student_id", student_id)
            .eq("is_completed", True)
            .execute()
        )
    }

    lessons = rows_of(
        sb.table("lessons")
        .select("id, title, course_id, module_id, topic")
        .in_("course_id", course_ids)
        .execute()
    )

    recommendations: list[dict] = []
    seen_lessons: set[str] = set()

    for wt in weak_topics:
        wt_lower = wt["topic"].lower()
        for lesson in lessons:
            if lesson["id"] in seen_lessons:
                continue
            l_topic = (lesson.get("topic") or "").lower()
            l_title = (lesson.get("title") or "").lower()
            if wt_lower in l_topic or l_topic in wt_lower or wt_lower in l_title:
                seen_lessons.add(lesson["id"])
                recommendations.append(
                    {
                        "lesson_id": lesson["id"],
                        "lesson_title": lesson["title"],
                        "course_id": lesson["course_id"],
                        "course_title": course_title_map.get(lesson["course_id"], ""),
                        "module_id": lesson["module_id"],
                        "topic": wt["topic"],
                        "topic_score": wt["percentage"],
                        "reason": (
                            f"Your quiz score in '{wt['topic']}' is {wt['percentage']}%. "
                            "Review this lesson to strengthen your mastery."
                        ),
                        "is_completed": lesson["id"] in completed_ids,
                    }
                )
                if len(recommendations) >= limit:
                    return recommendations

    for lesson in lessons:
        if lesson["id"] in seen_lessons or lesson["id"] in completed_ids:
            continue
        seen_lessons.add(lesson["id"])
        recommendations.append(
            {
                "lesson_id": lesson["id"],
                "lesson_title": lesson["title"],
                "course_id": lesson["course_id"],
                "course_title": course_title_map.get(lesson["course_id"], ""),
                "module_id": lesson["module_id"],
                "topic": lesson.get("topic") or "General",
                "topic_score": 0.0,
                "reason": "Continue this uncompleted lesson to keep making progress.",
                "is_completed": False,
            }
        )
        if len(recommendations) >= limit:
            break

    return recommendations


def _fmt_dt(val: str) -> str:
    try:
        return datetime.fromisoformat(val.replace("Z", "+00:00")).strftime("%Y-%m-%d %H:%M")
    except Exception:
        return val[:16]


def build_student_analytics(sb: Client, student_id: str, organization_id: str) -> dict:
    threshold = settings.WEAK_TOPIC_THRESHOLD
    attempts = rows_of(
        sb.table("quiz_attempts")
        .select("*")
        .eq("student_id", student_id)
        .eq("organization_id", organization_id)
        .order("submitted_at")
        .execute()
    )

    quiz_ids = list({a["quiz_id"] for a in attempts})
    quiz_title_map = {}
    if quiz_ids:
        quizzes = rows_of(sb.table("quizzes").select("id, title").in_("id", quiz_ids).execute())
        quiz_title_map = {q["id"]: q["title"] for q in quizzes}

    total_attempts = len(attempts)
    total_questions = sum(int(a["total_questions"]) for a in attempts)
    total_correct = sum(int(a["score"]) for a in attempts)
    avg_score = round(sum(float(a["percentage"]) for a in attempts) / total_attempts, 2) if total_attempts else 0.0

    topics = compute_topic_stats(sb, student_id=student_id, organization_id=organization_id, weak_threshold=threshold)
    weak_topics = [t for t in topics if t["is_weak"]]
    strong_topics = [t for t in topics if not t["is_weak"]]
    recommendations = get_student_recommendations(sb, student_id, organization_id, weak_topics)

    score_trend = [
        {
            "attempt_id": a["id"],
            "date": _fmt_dt(a["submitted_at"]),
            "percentage": float(a["percentage"]),
            "score": int(a["score"]),
            "total": int(a["total_questions"]),
            "quiz_title": quiz_title_map.get(a["quiz_id"], "Quiz"),
        }
        for a in attempts[-20:]
    ]

    enrollments = rows_of(
        sb.table("enrollments")
        .select("course_id")
        .eq("student_id", student_id)
        .eq("organization_id", organization_id)
        .execute()
    )
    course_ids = [e["course_id"] for e in enrollments]
    course_title_map = {}
    if course_ids:
        c_rows = rows_of(sb.table("courses").select("id, title").in_("id", course_ids).execute())
        course_title_map = {c["id"]: c["title"] for c in c_rows}

    course_breakdown = []
    for enr in enrollments:
        cid = enr["course_id"]
        prog = calculate_course_progress(sb, student_id, cid)
        c_attempts = [a for a in attempts if a["course_id"] == cid]
        c_avg = round(sum(float(a["percentage"]) for a in c_attempts) / len(c_attempts), 2) if c_attempts else 0.0
        course_breakdown.append(
            {
                "course_id": cid,
                "course_title": course_title_map.get(cid, ""),
                "progress_percentage": prog["progress_percentage"],
                "completed_lessons": prog["completed_lessons"],
                "total_lessons": prog["total_lessons"],
                "quiz_attempts": len(c_attempts),
                "average_quiz_score": c_avg,
            }
        )

    return {
        "weak_threshold": threshold,
        "overall_average_score": avg_score,
        "total_attempts": total_attempts,
        "total_questions_answered": total_questions,
        "total_correct": total_correct,
        "topics": topics,
        "weak_topics": weak_topics,
        "strong_topics": strong_topics,
        "recommendations": recommendations,
        "score_trend": score_trend,
        "course_breakdown": course_breakdown,
    }


def build_ai_usage_summary(sb: Client, organization_id: str, user_id: Optional[str] = None) -> dict:
    q = sb.table("ai_usage_logs").select("*").eq("organization_id", organization_id)
    if user_id:
        q = q.eq("user_id", user_id)
    logs = rows_of(q.order("created_at", desc=True).execute())

    total_requests = len(logs)
    total_tokens = sum(int(l.get("total_tokens", 0)) for l in logs)

    op_buckets: dict[str, dict] = defaultdict(lambda: {"operation": "", "requests": 0, "tokens": 0})
    prov_buckets: dict[str, dict] = defaultdict(lambda: {"provider": "", "requests": 0, "tokens": 0})
    for l in logs:
        op = l["operation"]
        prov = l["provider"]
        tok = int(l.get("total_tokens", 0))
        op_buckets[op]["operation"] = op
        op_buckets[op]["requests"] += 1
        op_buckets[op]["tokens"] += tok

        prov_buckets[prov]["provider"] = prov
        prov_buckets[prov]["requests"] += 1
        prov_buckets[prov]["tokens"] += tok

    recent_logs = [
        {
            "id": l["id"],
            "operation": l["operation"],
            "provider": l["provider"],
            "model": l.get("model", ""),
            "total_tokens": int(l.get("total_tokens", 0)),
            "status": l.get("status", "success"),
            "created_at": l["created_at"],
        }
        for l in logs[:25]
    ]

    return {
        "total_requests": total_requests,
        "total_tokens": total_tokens,
        "by_operation": list(op_buckets.values()),
        "by_provider": list(prov_buckets.values()),
        "recent_logs": recent_logs,
    }
