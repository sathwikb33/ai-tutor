from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field


QuizDifficulty = Literal["Easy", "Medium", "Hard"]


class QuizGenerateRequest(BaseModel):
    course_id: str
    lesson_id: Optional[str] = None
    title: Optional[str] = Field(default=None, max_length=255)
    topic: Optional[str] = Field(default=None, max_length=120)
    difficulty: QuizDifficulty = "Medium"
    num_questions: int = Field(default=5, ge=1, le=20)
    is_practice: bool = False
    focus_topics: Optional[list[str]] = None
    source_text: Optional[str] = None


class QuizQuestionStudentOut(BaseModel):
    """Student-facing question before submission — NEVER includes correct_answer or explanation."""

    id: str
    question_text: str
    options: list[str]
    topic: str
    difficulty: str
    order_index: int


class QuizQuestionInstructorOut(QuizQuestionStudentOut):
    correct_answer: str
    explanation: str


class QuizOut(BaseModel):
    id: str
    course_id: str
    lesson_id: Optional[str] = None
    title: str
    description: str = ""
    topic: str = "General"
    difficulty: str = "Medium"
    is_practice: bool = False
    is_ai_generated: bool = True
    ai_provider: str = "mock"
    total_tokens: int = 0
    question_count: int = 0
    attempt_count: int = 0
    average_score: Optional[float] = None
    best_score: Optional[float] = None
    created_at: datetime


class QuizDetailStudentOut(QuizOut):
    questions: list[QuizQuestionStudentOut] = []


class QuizDetailInstructorOut(QuizOut):
    questions: list[QuizQuestionInstructorOut] = []


class QuizAnswerSubmit(BaseModel):
    question_id: str
    selected_answer: str


class QuizSubmitRequest(BaseModel):
    answers: list[QuizAnswerSubmit] = Field(default_factory=list)


class QuizUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    description: Optional[str] = Field(default=None, max_length=1000)
    topic: Optional[str] = Field(default=None, max_length=120)
    difficulty: Optional[QuizDifficulty] = None


class QuizQuestionUpdateRequest(BaseModel):
    question_text: Optional[str] = Field(default=None, min_length=3)
    options: Optional[list[str]] = Field(default=None, min_length=4, max_length=4)
    correct_answer: Optional[str] = None
    explanation: Optional[str] = None
    topic: Optional[str] = Field(default=None, max_length=120)
    difficulty: Optional[QuizDifficulty] = None


class QuizAnswerResultOut(BaseModel):
    question_id: str
    question_text: str
    options: list[str]
    selected_answer: str
    correct_answer: str
    is_correct: bool
    explanation: str
    topic: str
    difficulty: str


class QuizAttemptResultOut(BaseModel):
    id: str
    quiz_id: str
    quiz_title: str
    course_id: str
    student_id: str
    score: int
    total_questions: int
    percentage: float
    submitted_at: datetime
    results: list[QuizAnswerResultOut] = []


class QuizAttemptSummaryOut(BaseModel):
    id: str
    quiz_id: str
    quiz_title: str
    course_id: str
    course_title: str = ""
    topic: str = "General"
    difficulty: str = "Medium"
    score: int
    total_questions: int
    percentage: float
    submitted_at: datetime
