from datetime import datetime
from typing import Optional

from pydantic import BaseModel


class TopicPerformanceOut(BaseModel):
    topic: str
    correct: int
    total: int
    percentage: float
    is_weak: bool


class LessonRecommendationOut(BaseModel):
    lesson_id: str
    lesson_title: str
    course_id: str
    course_title: str
    module_id: str
    topic: str
    topic_score: float
    reason: str
    is_completed: bool


class StudentAnalyticsOut(BaseModel):
    weak_threshold: float
    overall_average_score: float
    total_attempts: int
    total_questions_answered: int
    total_correct: int
    topics: list[TopicPerformanceOut]
    weak_topics: list[TopicPerformanceOut]
    strong_topics: list[TopicPerformanceOut]
    recommendations: list[LessonRecommendationOut]
    score_trend: list[dict]
    course_breakdown: list[dict]


class InstructorCourseAnalyticsOut(BaseModel):
    course_id: str
    course_title: str
    is_published: bool
    enrolled_students: int
    total_lessons: int
    average_completion_rate: float
    average_quiz_score: float
    quiz_attempts: int
    weak_topics: list[TopicPerformanceOut]
    student_performance: list[dict]


class AIUsageSummaryOut(BaseModel):
    total_requests: int
    total_tokens: int
    by_operation: list[dict]
    by_provider: list[dict]
    recent_logs: list[dict]
