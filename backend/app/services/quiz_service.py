from typing import Optional

from fastapi import HTTPException, status
from supabase import Client

from app.ai.provider import generate_quiz as ai_generate_quiz
from app.database.supabase_client import first_or_none, rows_of


def gather_quiz_source_text(
    sb: Client,
    course: dict,
    lesson: Optional[dict] = None,
    explicit_source: Optional[str] = None,
    topic: Optional[str] = None,
) -> str:
    parts: list[str] = []
    if explicit_source and explicit_source.strip():
        parts.append(explicit_source.strip())
    if lesson:
        if (lesson.get("transcript") or "").strip():
            parts.append(f"Lesson Transcript ({lesson['title']}):\n{lesson['transcript'].strip()}")
        if (lesson.get("content") or "").strip():
            parts.append(f"Lesson Content ({lesson['title']}):\n{lesson['content'].strip()}")
        docs = rows_of(
            sb.table("documents")
            .select("original_filename, extracted_text")
            .eq("lesson_id", lesson["id"])
            .eq("status", "completed")
            .execute()
        )
        for doc in docs:
            if doc.get("extracted_text"):
                parts.append(f"Material ({doc['original_filename']}):\n{doc['extracted_text'][:4000]}")
    else:
        lessons = rows_of(
            sb.table("lessons")
            .select("title, topic, transcript, content, order_index")
            .eq("course_id", course["id"])
            .order("order_index")
            .execute()
        )
        if topic:
            topic_lower = topic.lower()
            matching = [
                l
                for l in lessons
                if topic_lower in (l.get("topic") or "").lower() or topic_lower in l["title"].lower()
            ]
            if matching:
                lessons = matching
        for l in lessons[:6]:
            if l.get("transcript"):
                parts.append(f"{l['title']}: {l['transcript'][:2000]}")
            elif l.get("content"):
                parts.append(f"{l['title']}: {l['content'][:1500]}")
        if not parts:
            docs = rows_of(
                sb.table("documents")
                .select("extracted_text")
                .eq("course_id", course["id"])
                .eq("status", "completed")
                .limit(3)
                .execute()
            )
            for doc in docs:
                if doc.get("extracted_text"):
                    parts.append(doc["extracted_text"][:3000])

    if not parts:
        parts.append(
            f"Course: {course['title']}. Description: {course.get('description', '')}. Topic: {topic or course.get('category', 'General')}."
        )
    return "\n\n".join(parts)[:14000]


def create_ai_quiz(
    sb: Client,
    user: dict,
    course: dict,
    lesson: Optional[dict],
    title: Optional[str],
    topic: Optional[str],
    difficulty: str,
    num_questions: int,
    is_practice: bool = False,
    focus_topics: Optional[list[str]] = None,
    explicit_source: Optional[str] = None,
) -> dict:
    resolved_topic = (
        topic
        or (", ".join(focus_topics) if focus_topics else None)
        or (lesson.get("topic") if lesson and lesson.get("topic") else None)
        or course.get("category")
        or "General"
    )
    source_text = gather_quiz_source_text(sb, course, lesson, explicit_source, resolved_topic)

    try:
        result = ai_generate_quiz(
            source_text=source_text,
            topic=resolved_topic,
            difficulty=difficulty,
            num_questions=num_questions,
            focus_topics=focus_topics,
        )
    except Exception as exc:
        sb.table("ai_usage_logs").insert(
            {
                "organization_id": course["organization_id"],
                "user_id": user["id"],
                "course_id": course["id"],
                "operation": "quiz_generation",
                "provider": "gemini",
                "model": "",
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "total_tokens": 0,
                "status": "failed",
            }
        ).execute()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"AI quiz generation failed: {exc}",
        )

    quiz_title = title or (
        f"Practice Quiz: {resolved_topic}"
        if is_practice
        else f"{lesson['title'] if lesson else course['title']} — {difficulty} Quiz"
    )
    quiz_res = sb.table("quizzes").insert(
        {
            "organization_id": course["organization_id"],
            "course_id": course["id"],
            "lesson_id": lesson["id"] if lesson else None,
            "created_by": user["id"],
            "title": quiz_title[:255],
            "description": (
                f"AI-generated {difficulty.lower()} quiz on {resolved_topic}."
                + (" (Mock AI Mode)" if result.provider == "mock" else "")
            ),
            "topic": resolved_topic[:120],
            "difficulty": difficulty,
            "is_practice": is_practice,
            "is_ai_generated": True,
            "ai_provider": result.provider,
            "total_tokens": result.total_tokens,
        }
    ).execute()
    quiz = first_or_none(quiz_res)
    assert quiz is not None

    q_payloads = []
    for idx, q in enumerate(result.questions):
        q_payloads.append(
            {
                "quiz_id": quiz["id"],
                "question_text": q.question_text,
                "options": q.options,
                "correct_answer": q.correct_answer,
                "explanation": q.explanation,
                "topic": q.topic[:120] if q.topic else resolved_topic[:120],
                "difficulty": q.difficulty,
                "order_index": idx,
            }
        )
    if q_payloads:
        sb.table("quiz_questions").insert(q_payloads).execute()

    sb.table("ai_usage_logs").insert(
        {
            "organization_id": course["organization_id"],
            "user_id": user["id"],
            "course_id": course["id"],
            "operation": "quiz_generation",
            "provider": result.provider,
            "model": result.model,
            "prompt_tokens": result.prompt_tokens,
            "completion_tokens": result.completion_tokens,
            "total_tokens": result.total_tokens,
            "status": "success",
        }
    ).execute()
    return quiz


def serialize_quiz_summary(sb: Client, quiz: dict, student_id: Optional[str] = None) -> dict:
    q_count = len(rows_of(sb.table("quiz_questions").select("id").eq("quiz_id", quiz["id"]).execute()))
    att_q = sb.table("quiz_attempts").select("percentage").eq("quiz_id", quiz["id"])
    if student_id:
        att_q = att_q.eq("student_id", student_id)
    attempts = rows_of(att_q.execute())
    attempt_count = len(attempts)
    avg_score = round(sum(float(a["percentage"]) for a in attempts) / attempt_count, 2) if attempt_count else None
    best_score = round(max(float(a["percentage"]) for a in attempts), 2) if attempt_count else None
    return {
        "id": quiz["id"],
        "course_id": quiz["course_id"],
        "lesson_id": quiz.get("lesson_id"),
        "title": quiz["title"],
        "description": quiz.get("description", ""),
        "topic": quiz.get("topic", "General"),
        "difficulty": quiz.get("difficulty", "Medium"),
        "is_practice": bool(quiz.get("is_practice", False)),
        "is_ai_generated": bool(quiz.get("is_ai_generated", True)),
        "ai_provider": quiz.get("ai_provider", "mock"),
        "total_tokens": int(quiz.get("total_tokens", 0)),
        "question_count": q_count,
        "attempt_count": attempt_count,
        "average_score": avg_score,
        "best_score": best_score,
        "created_at": quiz["created_at"],
    }


def grade_quiz_attempt(
    sb: Client,
    quiz: dict,
    student: dict,
    submitted_answers: dict[str, str],
) -> dict:
    questions = rows_of(
        sb.table("quiz_questions")
        .select("*")
        .eq("quiz_id", quiz["id"])
        .order("order_index")
        .execute()
    )
    if not questions:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Quiz has no questions")

    correct_count = 0
    answer_rows = []
    results_payload = []

    for q in questions:
        selected = str(submitted_answers.get(q["id"], "") or "")
        is_correct = selected.strip() == str(q["correct_answer"]).strip()
        if is_correct:
            correct_count += 1
        answer_rows.append((q["id"], selected, is_correct))
        opts = q["options"] if isinstance(q["options"], list) else []
        results_payload.append(
            {
                "question_id": q["id"],
                "question_text": q["question_text"],
                "options": opts,
                "selected_answer": selected,
                "correct_answer": q["correct_answer"],
                "is_correct": is_correct,
                "explanation": q.get("explanation", ""),
                "topic": q.get("topic", "General"),
                "difficulty": q.get("difficulty", "Medium"),
            }
        )

    total_q = len(questions)
    percentage = round((correct_count / total_q) * 100.0, 2) if total_q else 0.0

    attempt_res = sb.table("quiz_attempts").insert(
        {
            "organization_id": quiz["organization_id"],
            "quiz_id": quiz["id"],
            "student_id": student["id"],
            "course_id": quiz["course_id"],
            "score": correct_count,
            "total_questions": total_q,
            "percentage": percentage,
        }
    ).execute()
    attempt = first_or_none(attempt_res)
    assert attempt is not None

    ans_payloads = [
        {
            "attempt_id": attempt["id"],
            "question_id": q_id,
            "selected_answer": selected,
            "is_correct": is_correct,
        }
        for q_id, selected, is_correct in answer_rows
    ]
    if ans_payloads:
        sb.table("quiz_answers").insert(ans_payloads).execute()

    return {
        "id": attempt["id"],
        "quiz_id": quiz["id"],
        "quiz_title": quiz["title"],
        "course_id": quiz["course_id"],
        "student_id": student["id"],
        "score": attempt["score"],
        "total_questions": attempt["total_questions"],
        "percentage": float(attempt["percentage"]),
        "submitted_at": attempt["submitted_at"],
        "results": results_payload,
    }
