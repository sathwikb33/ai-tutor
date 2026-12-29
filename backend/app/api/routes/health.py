from datetime import datetime, timezone

from fastapi import APIRouter

from app.core.config import settings
from app.core.rate_limit import rate_limiter
from app.database.supabase_client import check_supabase_health
from app.schemas.common import HealthResponse

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=HealthResponse)
def health_check():
    db_ok, db_msg = check_supabase_health()
    redis_ok = rate_limiter.is_redis_connected()

    overall = "healthy" if db_ok else "degraded"
    return HealthResponse(
        status=overall,
        app_name=settings.APP_NAME,
        version=settings.APP_VERSION,
        environment=settings.ENVIRONMENT,
        database={
            "connected": db_ok,
            "dialect": "supabase-postgresql",
            "pgvector_enabled": True,
            "supabase_url": settings.SUPABASE_URL or None,
            "detail": db_msg,
        },
        redis={
            "connected": redis_ok,
            "mode": "redis" if redis_ok else "in-memory-fallback",
        },
        ai={
            "provider": "mock" if settings.use_mock_ai else "gemini",
            "mock_mode": settings.use_mock_ai,
            "chat_model": settings.GEMINI_CHAT_MODEL,
            "embedding_model": settings.GEMINI_EMBEDDING_MODEL,
            "api_key_configured": bool(settings.GEMINI_API_KEY.strip()),
        },
        rate_limiter=rate_limiter.backend_name,
        storage={
            "ready": settings.supabase_configured,
            "backend": "supabase-storage",
            "materials_bucket": settings.SUPABASE_MATERIALS_BUCKET,
            "thumbnails_bucket": settings.SUPABASE_THUMBNAILS_BUCKET,
            "max_upload_size_mb": settings.MAX_UPLOAD_SIZE_MB,
        },
        timestamp=datetime.now(timezone.utc).isoformat(),
    )
