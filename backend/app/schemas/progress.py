from datetime import datetime
from typing import Optional

from pydantic import BaseModel


class LessonCompleteRequest(BaseModel):
    is_completed: bool = True


class LessonProgressOut(BaseModel):
    lesson_id: str
    course_id: str
    module_id: str
    is_completed: bool
    completed_at: Optional[datetime] = None
    last_accessed_at: datetime
    course_progress_percentage: float
    completed_lessons: int
    total_lessons: int


class ModuleProgressOut(BaseModel):
    module_id: str
    title: str
    order_index: int
    completed_lessons: int
    total_lessons: int
    completion_percentage: float


class CourseProgressOut(BaseModel):
    course_id: str
    course_title: str
    student_id: str
    completed_lessons: int
    total_lessons: int
    pending_lessons: int
    progress_percentage: float
    last_lesson_id: Optional[str] = None
    last_accessed_at: Optional[datetime] = None
    modules: list[ModuleProgressOut] = []
    completed_lesson_ids: list[str] = []


class ActivityItemOut(BaseModel):
    id: str
    action: str
    description: str
    course_id: Optional[str] = None
    created_at: datetime


class StudentDashboardOut(BaseModel):
    enrolled_courses: int
    completed_lessons: int
    total_lessons: int
    overall_progress_percentage: float
    quizzes_attempted: int
    average_quiz_score: float
    continue_learning: list[dict]
    recent_activity: list[ActivityItemOut]
    weak_topics: list[dict]
    recommended_lessons: list[dict]


class InstructorDashboardOut(BaseModel):
    total_courses: int
    published_courses: int
    total_students: int
    total_lessons: int
    total_documents: int
    total_quizzes: int
    average_completion_rate: float
    average_quiz_score: float
    course_analytics: list[dict]
    recent_activity: list[ActivityItemOut]
