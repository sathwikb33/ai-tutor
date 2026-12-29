import logging
import threading

from app.core.config import settings
from app.core.rate_limit import rate_limiter
from app.database.supabase_client import get_supabase_client
from app.services.document_service import process_document_by_id
from app.workers.celery_app import celery_app

logger = logging.getLogger(__name__)


def _run_document_ingestion(document_id: str) -> None:
    try:
        sb = get_supabase_client()
        process_document_by_id(sb, document_id)
    except Exception as exc:
        logger.error("Background ingestion error for %s: %s", document_id, exc)


@celery_app.task(name="process_document_task", bind=True, max_retries=3, default_retry_delay=5)
def process_document_task(self, document_id: str):
    try:
        sb = get_supabase_client()
        doc = process_document_by_id(sb, document_id)
        return {"document_id": doc["id"], "status": doc["status"], "chunk_count": doc["chunk_count"]}
    except Exception as exc:
        if self.request.retries < self.max_retries:
            raise self.retry(exc=exc)
        return {"document_id": document_id, "status": "failed", "error": str(exc)}


def enqueue_document_processing(document_id: str) -> str:
    """
    Dispatch document processing to Celery if Redis is reachable;
    otherwise run asynchronously in a daemon thread when inline fallback is enabled.
    """
    if rate_limiter.is_redis_connected():
        try:
            process_document_task.delay(document_id)
            return "celery"
        except Exception as exc:
            logger.warning("Celery dispatch failed, checking inline fallback: %s", exc)

    if settings.ALLOW_INLINE_BACKGROUND_FALLBACK:
        thread = threading.Thread(
            target=_run_document_ingestion,
            args=(document_id,),
            daemon=True,
            name=f"doc-ingest-{document_id[:8]}",
        )
        thread.start()
        return "inline-thread"

    raise RuntimeError("Background worker broker (Redis/Celery) is unavailable")
