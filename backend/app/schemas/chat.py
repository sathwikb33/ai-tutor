from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


class ChatSessionCreate(BaseModel):
    course_id: str
    title: Optional[str] = Field(default=None, max_length=255)


class ChatSourceOut(BaseModel):
    document_id: str
    filename: str
    lesson_id: Optional[str] = None
    lesson_title: Optional[str] = None
    module_id: Optional[str] = None
    chunk_index: int
    excerpt: str
    score: float


class ChatMessageOut(BaseModel):
    id: str
    session_id: str
    role: str
    content: str
    sources: list[ChatSourceOut] = []
    ai_provider: str = ""
    created_at: datetime


class ChatSessionOut(BaseModel):
    id: str
    course_id: str
    course_title: str = ""
    user_id: str
    title: str
    message_count: int = 0
    created_at: datetime
    updated_at: datetime


class ChatSessionDetailOut(ChatSessionOut):
    messages: list[ChatMessageOut] = []


class ChatAskRequest(BaseModel):
    question: str = Field(min_length=2, max_length=2000)
    top_k: int = Field(default=4, ge=1, le=8)
