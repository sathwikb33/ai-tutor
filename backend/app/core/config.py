from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    APP_NAME: str = "AI-LMS API"
    APP_VERSION: str = "2.0.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"

    SECRET_KEY: str = "dev-only-secret-key-change-in-production-9f8e7d6c5b4a3210"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: str = "lax"

    # Supabase Configuration (Database + pgvector RPC + Storage)
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_MATERIALS_BUCKET: str = "course-materials"
    SUPABASE_THUMBNAILS_BUCKET: str = "course-thumbnails"

    # Redis & Celery (Optional — in-process/memory fallbacks enabled when Redis is offline)
    REDIS_URL: str = "redis://localhost:6379/0"
    CELERY_BROKER_URL: str = "redis://localhost:6379/0"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/1"
    ALLOW_INLINE_BACKGROUND_FALLBACK: bool = True

    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"
    MAX_UPLOAD_SIZE_MB: int = 20

    GEMINI_API_KEY: str = ""
    GEMINI_CHAT_MODEL: str = "gemini-3.5-flash-lite"
    GEMINI_EMBEDDING_MODEL: str = "gemini-embedding-001"
    EMBEDDING_DIMENSION: int = 768
    AI_MOCK_MODE: str = "auto"  # "auto" | "true" | "false"

    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_AI_CHAT_PER_MINUTE: int = 20
    RATE_LIMIT_QUIZ_GEN_PER_HOUR: int = 15
    RATE_LIMIT_DEFAULT_PER_MINUTE: int = 120

    WEAK_TOPIC_THRESHOLD: float = 65.0

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def supabase_configured(self) -> bool:
        return bool(self.SUPABASE_URL.strip() and self.SUPABASE_SERVICE_ROLE_KEY.strip())

    @property
    def use_mock_ai(self) -> bool:
        mode = self.AI_MOCK_MODE.strip().lower()
        if mode == "true":
            return True
        if mode == "false":
            return False
        return not bool(self.GEMINI_API_KEY.strip())

    @property
    def max_upload_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    @field_validator("COOKIE_SAMESITE")
    @classmethod
    def validate_samesite(cls, v: str) -> str:
        val = v.lower()
        if val not in {"lax", "strict", "none"}:
            return "lax"
        return val


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
