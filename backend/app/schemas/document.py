from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    course_id: str
    module_id: Optional[str] = None
    lesson_id: Optional[str] = None
    uploaded_by: Optional[str] = None
    original_filename: str
    file_type: str
    content_type: str
    file_size_bytes: int
    resource_kind: str
    status: str
    error_message: str = ""
    chunk_count: int = 0
    retry_count: int = 0
    embedding_model: str = ""
    created_at: datetime
    updated_at: datetime


class DocumentChunkOut(BaseModel):
    id: str
    document_id: str
    course_id: str
    lesson_id: Optional[str] = None
    chunk_index: int
    content: str
    token_estimate: int
    has_embedding: bool
