import logging
from datetime import datetime, timezone
from typing import Optional

from fastapi import HTTPException, status
from supabase import Client, create_client

from app.core.config import settings

logger = logging.getLogger(__name__)

_supabase_client: Optional[Client] = None


def utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_supabase_client() -> Client:
    """Return a singleton supabase-py client authenticated with the backend service_role key."""
    global _supabase_client
    if _supabase_client is not None:
        return _supabase_client

    if not settings.supabase_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY "
                "in backend/.env and restart the backend."
            ),
        )

    _supabase_client = create_client(
        settings.SUPABASE_URL.strip(),
        settings.SUPABASE_SERVICE_ROLE_KEY.strip(),
    )
    logger.info("Initialized Supabase client for %s", settings.SUPABASE_URL)
    return _supabase_client


def reset_supabase_client() -> None:
    global _supabase_client
    _supabase_client = None


def get_db() -> Client:
    """FastAPI dependency returning the Supabase client."""
    return get_supabase_client()


def first_or_none(response) -> Optional[dict]:
    data = getattr(response, "data", None)
    if isinstance(data, list):
        return data[0] if data else None
    if isinstance(data, dict):
        return data
    return None


def rows_of(response) -> list[dict]:
    data = getattr(response, "data", None)
    if isinstance(data, list):
        return data
    return []


def check_supabase_health() -> tuple[bool, str]:
    if not settings.supabase_configured:
        return False, "SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing in backend/.env"
    try:
        sb = get_supabase_client()
        sb.table("organizations").select("id").limit(1).execute()
        return True, "ok"
    except Exception as exc:
        logger.warning("Supabase health check failed: %s", exc)
        return False, str(exc)
