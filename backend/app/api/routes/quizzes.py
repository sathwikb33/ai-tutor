from typing import Optional, Union

from fastapi import APIRouter, Depends, HTTPException, Query, status
from supabase import Client

from app.api.deps import (
    assert_instructor_owns_course,
    assert_user_can_access_course_content,
    get_course_or_404,
    get_current_user,
    require_instructor,
    require_student,
)
from app.core.config import settings
from app.core.rate_limit import rate_limiter
from app.database.supabase_client import first_or_none, get_db, rows_of
from app.schemas.common import MessageResponse
from app.schemas.quiz import (
    QuizAnswerResultOut,
    QuizAttemptResultOut,
    QuizAttemptSummaryOut,
    QuizDetailInstructorOut,
    QuizDetailStudentOut,
    QuizGenerateRequest,
    QuizOut,
    QuizQuestionInstructorOut,
    QuizQuestionStudentOut,
    QuizQuestionUpdateRequest,
    QuizSubmitRequest,
    QuizUpdateRequest,
)
from app.services.course_service import log_activity
from app.services.quiz_service import create_ai_quiz, grade_quiz_attempt, serialize_quiz_summary

router = APIRouter(prefix="/quizzes", tags=["AI Quizzes"])


def _build_instructor_quiz_detail(sb: Client, quiz: dict) -> QuizDetailInstructorOut:
    summary = serialize_quiz_summary(sb, quiz)
    questions = rows_of(
        sb.table("quiz_questions").select("*").eq("quiz_id", quiz["id"]).order("order_index").execute()
    )
    return QuizDetailInstructorOut(
        **summary,
        questions=[
            QuizQuestionInstructorOut(
                id=q["id"],
                question_text=q["question_text"],
                options=q["options"] if isinstance(q["options"], list) else [],
                topic=q.get("topic", "General"),
                difficulty=q.get("difficulty", "Medium"),
                order_index=int(q.get("order_index", 0)),
                correct_answer=q["correct_answer"],
                explanation=q.get("explanation", ""),
            )
            for q in questions
        ],
    )


def _build_student_quiz_detail(sb: Client, quiz: dict, student_id: str) -> QuizDetailStudentOut:
    summary = serialize_quiz_summary(sb, quiz, student_id=student_id)
    questions = rows_of(
        sb.table("quiz_questions")
        .select("id, question_text, options, topic, difficulty, order_index")
        .eq("quiz_id", quiz["id"])
        .order("order_index")
        .execute()
    )
    # CRITICAL SECURITY: Never expose correct_answer or explanation to students before submission!
    return QuizDetailStudentOut(
        **summary,
        questions=[
            QuizQuestionStudentOut(
                id=q["id"],
                question_text=q["question_text"],
                options=q["options"] if isinstance(q["options"], list) else [],
                topic=q.get("topic", "General"),
                difficulty=q.get("difficulty", "Medium"),
                order_index=int(q.get("order_index", 0)),
            )
            for q in questions
        ],
    )


@router.post("/generate", response_model=Union[QuizDetailInstructorOut, QuizDetailStudentOut], status_code=status.HTTP_201_CREATED)
def generate_quiz_endpoint(
    payload: QuizGenerateRequest,
    current_user: dict = Depends(get_current_user),
    sb: Client = Depends(get_db),
):
    rate_limiter.enforce(
        key=f"quiz_gen:{current_user['id']}",
        limit=settings.RATE_LIMIT_QUIZ_GEN_PER_HOUR,
        window_seconds=3600,
        message="Quiz generation rate limit exceeded. Please try again later.",
    )

    course = get_course_or_404(sb, payload.course_id)
    if current_user["role"] == "student":
        assert_user_can_access_course_content(sb, course, current_user)
        is_practice = True
    else:
        assert_instructor_owns_course(course, current_user)
        is_practice = payload.is_practice

    lesson: Optional[dict] = None
    if payload.lesson_id:
        lesson = first_or_none(sb.table("lessons").select("*").eq("id", payload.lesson_id).execute())
        if not lesson or lesson["course_id"] != course["id"]:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid lesson_id for course")

    quiz = create_ai_quiz(
        sb=sb,
        user=current_user,
        course=course,
        lesson=lesson,
        title=payload.title,
        topic=payload.topic,
        difficulty=payload.difficulty,
        num_questions=payload.num_questions,
        is_practice=is_practice,
        focus_topics=payload.focus_topics,
        explicit_source=payload.source_text,
    )
    log_activity(
        sb,
        current_user["organization_id"],
        current_user["id"],
        "quiz_generated",
        f"Generated AI quiz '{quiz['title']}' ({quiz['ai_provider']})",
        course["id"],
    )

    if current_user["role"] == "student":
        return _build_student_quiz_detail(sb, quiz, current_user["id"])
    return _build_instructor_quiz_detail(sb, quiz)


@router.get("/course/{course_id}", response_model=list[QuizOut])
def list_course_quizzes(course_id: str, current_user: dict = Depends(get_current_user), sb: Client = Depends(get_db)):
    course = get_course_or_404(sb, course_id)
    assert_user_can_access_course_content(sb, course, current_user)
    quizzes = rows_of(sb.table("quizzes").select("*").eq("course_id", course_id).order("created_at", desc=True).execute())
    if current_user["role"] == "student":
        quizzes = [q for q in quizzes if not q.get("is_practice") or q.get("created_by") == current_user["id"]]
    sid = current_user["id"] if current_user["role"] == "student" else None
    return [serialize_quiz_summary(sb, qz, student_id=sid) for qz in quizzes]


@router.get("/mine/history", response_model=list[QuizAttemptSummaryOut])
def list_my_quiz_history(
    course_id: Optional[str] = Query(default=None),
    current_user: dict = Depends(require_student),
    sb: Client = Depends(get_db),
):
    q = sb.table("quiz_attempts").select("*").eq("student_id", current_user["id"])
    if course_id:
        q = q.eq("course_id", course_id)
    attempts = rows_of(q.order("submitted_at", desc=True).execute())
    if not attempts:
        return []

    quiz_ids = list({a["quiz_id"] for a in attempts})
    course_ids = list({a["course_id"] for a in attempts})
    quiz_map = {q["id"]: q for q in rows_of(sb.table("quizzes").select("id, title, topic, difficulty").in_("id", quiz_ids).execute())}
    course_map = {c["id"]: c["title"] for c in rows_of(sb.table("courses").select("id, title").in_("id", course_ids).execute())}

    out = []
    for a in attempts:
        qz = quiz_map.get(a["quiz_id"], {})
        out.append(
            QuizAttemptSummaryOut(
                id=a["id"],
                quiz_id=a["quiz_id"],
                quiz_title=qz.get("title", "Quiz"),
                course_id=a["course_id"],
                course_title=course_map.get(a["course_id"], ""),
                topic=qz.get("topic", "General"),
                difficulty=qz.get("difficulty", "Medium"),
                score=int(a["score"]),
                total_questions=int(a["total_questions"]),
                percentage=float(a["percentage"]),
                submitted_at=a["submitted_at"],
            )
        )
    return out


@router.get("/student/available", response_model=list[QuizOut])
def list_available_student_quizzes(current_user: dict = Depends(require_student), sb: Client = Depends(get_db)):
    enr_rows = rows_of(
        sb.table("enrollments")
        .select("course_id")
        .eq("student_id", current_user["id"])
        .eq("organization_id", current_user["organization_id"])
        .execute()
    )
    enrolled_ids = [r["course_id"] for r in enr_rows]
    if not enrolled_ids:
        return []
    quizzes = rows_of(
        sb.table("quizzes").select("*").in_("course_id", enrolled_ids).order("created_at", desc=True).execute()
    )
    visible = [q for q in quizzes if not q.get("is_practice") or q.get("created_by") == current_user["id"]]
    return [serialize_quiz_summary(sb, qz, student_id=current_user["id"]) for qz in visible]


@router.get("/instructor/all", response_model=list[QuizOut])
def list_instructor_quizzes(current_user: dict = Depends(require_instructor), sb: Client = Depends(get_db)):
    q = sb.table("courses").select("id").eq("organization_id", current_user["organization_id"])
    if current_user["role"] != "admin":
        q = q.eq("instructor_id", current_user["id"])
    course_ids = [r["id"] for r in rows_of(q.execute())]
    if not course_ids:
        return []
    quizzes = rows_of(
        sb.table("quizzes").select("*").in_("course_id", course_ids).order("created_at", desc=True).execute()
    )
    return [serialize_quiz_summary(sb, qz) for qz in quizzes]


@router.get("/{quiz_id}", response_model=Union[QuizDetailInstructorOut, QuizDetailStudentOut])
def get_quiz(quiz_id: str, current_user: dict = Depends(get_current_user), sb: Client = Depends(get_db)):
    quiz = first_or_none(sb.table("quizzes").select("*").eq("id", quiz_id).execute())
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found")
    course = get_course_or_404(sb, quiz["course_id"])
    assert_user_can_access_course_content(sb, course, current_user)

    if current_user["role"] == "student":
        if quiz.get("is_practice") and quiz.get("created_by") != current_user["id"]:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to private practice quiz")
        return _build_student_quiz_detail(sb, quiz, current_user["id"])
    return _build_instructor_quiz_detail(sb, quiz)


@router.post("/{quiz_id}/submit", response_model=QuizAttemptResultOut)
def submit_quiz(
    quiz_id: str,
    payload: QuizSubmitRequest,
    current_user: dict = Depends(require_student),
    sb: Client = Depends(get_db),
):
    quiz = first_or_none(sb.table("quizzes").select("*").eq("id", quiz_id).execute())
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found")
    course = get_course_or_404(sb, quiz["course_id"])
    assert_user_can_access_course_content(sb, course, current_user)
    if quiz.get("is_practice") and quiz.get("created_by") != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot submit another student's practice quiz")

    ans_map = {a.question_id: a.selected_answer for a in payload.answers}
    result = grade_quiz_attempt(sb, quiz, current_user, ans_map)
    log_activity(
        sb,
        current_user["organization_id"],
        current_user["id"],
        "quiz_submitted",
        f"Scored {result['percentage']}% on '{quiz['title']}'",
        course["id"],
    )
    return result


@router.get("/attempts/{attempt_id}", response_model=QuizAttemptResultOut)
def get_attempt_result(attempt_id: str, current_user: dict = Depends(get_current_user), sb: Client = Depends(get_db)):
    attempt = first_or_none(sb.table("quiz_attempts").select("*").eq("id", attempt_id).execute())
    if not attempt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attempt not found")
    quiz = first_or_none(sb.table("quizzes").select("id, title").eq("id", attempt["quiz_id"]).execute())
    course = get_course_or_404(sb, attempt["course_id"])

    if current_user["role"] == "student":
        if attempt["student_id"] != current_user["id"]:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    else:
        assert_instructor_owns_course(course, current_user)

    answers = {
        a["question_id"]: a
        for a in rows_of(sb.table("quiz_answers").select("*").eq("attempt_id", attempt_id).execute())
    }
    questions = rows_of(
        sb.table("quiz_questions").select("*").eq("quiz_id", attempt["quiz_id"]).order("order_index").execute()
    )
    results = [
        QuizAnswerResultOut(
            question_id=q["id"],
            question_text=q["question_text"],
            options=q["options"] if isinstance(q["options"], list) else [],
            selected_answer=answers[q["id"]]["selected_answer"] if q["id"] in answers else "",
            correct_answer=q["correct_answer"],
            is_correct=bool(answers[q["id"]]["is_correct"]) if q["id"] in answers else False,
            explanation=q.get("explanation", ""),
            topic=q.get("topic", "General"),
            difficulty=q.get("difficulty", "Medium"),
        )
        for q in questions
    ]
    return QuizAttemptResultOut(
        id=attempt["id"],
        quiz_id=attempt["quiz_id"],
        quiz_title=quiz["title"] if quiz else "Quiz",
        course_id=attempt["course_id"],
        student_id=attempt["student_id"],
        score=int(attempt["score"]),
        total_questions=int(attempt["total_questions"]),
        percentage=float(attempt["percentage"]),
        submitted_at=attempt["submitted_at"],
        results=results,
    )


@router.put("/{quiz_id}", response_model=QuizDetailInstructorOut)
def update_quiz(
    quiz_id: str,
    payload: QuizUpdateRequest,
    current_user: dict = Depends(require_instructor),
    sb: Client = Depends(get_db),
):
    quiz = first_or_none(sb.table("quizzes").select("*").eq("id", quiz_id).execute())
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found")
    course = get_course_or_404(sb, quiz["course_id"])
    assert_instructor_owns_course(course, current_user)

    updates: dict = {}
    for field in ("title", "description", "topic", "difficulty"):
        val = getattr(payload, field)
        if val is not None:
            updates[field] = val.strip() if isinstance(val, str) else val
    if updates:
        quiz = first_or_none(sb.table("quizzes").update(updates).eq("id", quiz_id).execute()) or quiz
    return _build_instructor_quiz_detail(sb, quiz)


@router.put("/{quiz_id}/questions/{question_id}", response_model=QuizQuestionInstructorOut)
def update_quiz_question(
    quiz_id: str,
    question_id: str,
    payload: QuizQuestionUpdateRequest,
    current_user: dict = Depends(require_instructor),
    sb: Client = Depends(get_db),
):
    quiz = first_or_none(sb.table("quizzes").select("*").eq("id", quiz_id).execute())
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found")
    course = get_course_or_404(sb, quiz["course_id"])
    assert_instructor_owns_course(course, current_user)

    q_row = first_or_none(
        sb.table("quiz_questions").select("*").eq("id", question_id).eq("quiz_id", quiz_id).execute()
    )
    if not q_row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found")

    updates: dict = {}
    if payload.question_text is not None:
        updates["question_text"] = payload.question_text.strip()
    if payload.options is not None:
        cleaned = [o.strip() for o in payload.options if o.strip()]
        if len(cleaned) != 4:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Exactly 4 non-empty options are required")
        updates["options"] = cleaned
    if payload.correct_answer is not None:
        updates["correct_answer"] = payload.correct_answer.strip()
    if payload.explanation is not None:
        updates["explanation"] = payload.explanation.strip()
    if payload.topic is not None:
        updates["topic"] = payload.topic.strip()
    if payload.difficulty is not None:
        updates["difficulty"] = payload.difficulty

    final_opts = updates.get("options", q_row["options"] if isinstance(q_row["options"], list) else [])
    final_ans = updates.get("correct_answer", q_row["correct_answer"])
    if final_ans not in final_opts:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="correct_answer must match one of the 4 options")

    if updates:
        q_row = first_or_none(sb.table("quiz_questions").update(updates).eq("id", question_id).execute()) or q_row

    return QuizQuestionInstructorOut(
        id=q_row["id"],
        question_text=q_row["question_text"],
        options=q_row["options"] if isinstance(q_row["options"], list) else [],
        topic=q_row.get("topic", "General"),
        difficulty=q_row.get("difficulty", "Medium"),
        order_index=int(q_row.get("order_index", 0)),
        correct_answer=q_row["correct_answer"],
        explanation=q_row.get("explanation", ""),
    )


@router.delete("/{quiz_id}", response_model=MessageResponse)
def delete_quiz(quiz_id: str, current_user: dict = Depends(require_instructor), sb: Client = Depends(get_db)):
    quiz = first_or_none(sb.table("quizzes").select("id, course_id").eq("id", quiz_id).execute())
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found")
    course = get_course_or_404(sb, quiz["course_id"])
    assert_instructor_owns_course(course, current_user)
    sb.table("quizzes").delete().eq("id", quiz_id).execute()
    return MessageResponse(message="Quiz deleted")
