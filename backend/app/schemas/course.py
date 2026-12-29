from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


DifficultyType = Literal["Beginner", "Intermediate", "Advanced"]


class LessonCreate(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    content: str = ""
    topic: str = Field(default="General", max_length=120)
    video_url: str = Field(default="", max_length=1000)
    transcript: str = ""
    duration_minutes: int = Field(default=15, ge=1, le=600)
    order_index: Optional[int] = Field(default=None, ge=0)


class LessonUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    content: Optional[str] = None
    topic: Optional[str] = Field(default=None, max_length=120)
    video_url: Optional[str] = Field(default=None, max_length=1000)
    transcript: Optional[str] = None
    duration_minutes: Optional[int] = Field(default=None, ge=1, le=600)
    order_index: Optional[int] = Field(default=None, ge=0)
    module_id: Optional[str] = None


class ReorderRequest(BaseModel):
    ordered_ids: list[str] = Field(min_length=1)


class LessonResourceOut(BaseModel):
    id: str
    original_filename: str
    file_type: str
    resource_kind: str
    file_size_bytes: int
    status: str
    chunk_count: int
    created_at: datetime


class LessonOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    course_id: str
    module_id: str
    title: str
    content: str = ""
    topic: str = "General"
    video_url: str = ""
    transcript: str = ""
    duration_minutes: int = 15
    order_index: int = 0
    is_completed: bool = False
    completed_at: Optional[datetime] = None
    resources: list[LessonResourceOut] = []
    created_at: datetime
    updated_at: datetime


class LessonSummaryOut(BaseModel):
    id: str
    course_id: str
    module_id: str
    title: str
    topic: str = "General"
    duration_minutes: int = 15
    order_index: int = 0
    has_video: bool = False
    is_completed: bool = False


class ModuleCreate(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    description: str = ""
    order_index: Optional[int] = Field(default=None, ge=0)


class ModuleUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    description: Optional[str] = None
    order_index: Optional[int] = Field(default=None, ge=0)


class ModuleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    course_id: str
    title: str
    description: str = ""
    order_index: int = 0
    lessons: list[LessonOut] = []
    lesson_count: int = 0
    completed_count: int = 0
    completion_percentage: float = 0.0
    created_at: datetime
    updated_at: datetime


class ModulePreviewOut(BaseModel):
    id: str
    title: str
    description: str = ""
    order_index: int = 0
    lessons: list[LessonSummaryOut] = []
    lesson_count: int = 0


class CourseCreate(BaseModel):
    title: str = Field(min_length=3, max_length=255)
    description: str = ""
    category: str = Field(default="General", min_length=2, max_length=120)
    difficulty: DifficultyType = "Beginner"
    thumbnail_url: str = Field(default="", max_length=500)
    is_published: bool = False


class CourseUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=255)
    description: Optional[str] = None
    category: Optional[str] = Field(default=None, min_length=2, max_length=120)
    difficulty: Optional[DifficultyType] = None
    thumbnail_url: Optional[str] = Field(default=None, max_length=500)
    is_published: Optional[bool] = None


class CourseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    organization_id: str
    instructor_id: str
    instructor_name: str = ""
    title: str
    description: str = ""
    category: str = "General"
    difficulty: str = "Beginner"
    thumbnail_url: str = ""
    is_published: bool = False
    module_count: int = 0
    lesson_count: int = 0
    enrolled_count: int = 0
    is_enrolled: bool = False
    progress_percentage: float = 0.0
    last_lesson_id: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class CourseDetailOut(CourseOut):
    modules: list[ModuleOut] = []


class CourseCatalogDetailOut(CourseOut):
    modules: list[ModulePreviewOut] = []


class EnrollmentOut(BaseModel):
    id: str
    course_id: str
    student_id: str
    student_name: str = ""
    student_email: str = ""
    enrolled_at: datetime
    last_lesson_id: Optional[str] = None
    last_accessed_at: Optional[datetime] = None
    completed_lessons: int = 0
    total_lessons: int = 0
    progress_percentage: float = 0.0
    average_quiz_score: Optional[float] = None
