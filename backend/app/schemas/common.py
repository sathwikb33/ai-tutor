from typing import Any, Optional

from pydantic import BaseModel


class MessageResponse(BaseModel):
    message: str


class HealthResponse(BaseModel):
    status: str
    app_name: str
    version: str
    environment: str
    database: dict[str, Any]
    redis: dict[str, Any]
    ai: dict[str, Any]
    rate_limiter: str
    storage: dict[str, Any]
    timestamp: str


class PaginatedResponse(BaseModel):
    items: list[Any]
    total: int
    page: int = 1
    page_size: int = 20
    has_more: bool = False


class ErrorResponse(BaseModel):
    detail: str
    code: Optional[str] = None
