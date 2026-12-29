import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import analytics, auth, chat, courses, documents, health, lessons, modules, progress, quizzes
from app.core.config import settings
from app.core.logging import setup_logging

setup_logging(debug=settings.DEBUG)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    logger.info("Starting %s v%s (%s)", settings.APP_NAME, settings.APP_VERSION, settings.ENVIRONMENT)
    logger.info(
        "Backend: Supabase (%s) | Configured: %s | AI mode: %s",
        settings.SUPABASE_URL or "NOT SET",
        settings.supabase_configured,
        "MOCK" if settings.use_mock_ai else f"GEMINI ({settings.GEMINI_CHAT_MODEL})",
    )
    yield
    logger.info("Shutting down %s", settings.APP_NAME)


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description=(
        "REST API for LuminaLMS powered by Supabase (PostgreSQL + pgvector RPC + Storage), "
        "multi-tenant RBAC, background RAG document ingestion, and Google Gemini AI."
    ),
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(_request: Request, exc: Exception):
    logger.exception("Unhandled server exception: %s", exc)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An unexpected internal server error occurred."},
    )


api_prefix = settings.API_V1_PREFIX
app.include_router(health.router, prefix=api_prefix)
app.include_router(auth.router, prefix=api_prefix)
app.include_router(courses.router, prefix=api_prefix)
app.include_router(modules.router, prefix=api_prefix)
app.include_router(lessons.router, prefix=api_prefix)
app.include_router(progress.router, prefix=api_prefix)
app.include_router(documents.router, prefix=api_prefix)
app.include_router(quizzes.router, prefix=api_prefix)
app.include_router(chat.router, prefix=api_prefix)
app.include_router(analytics.router, prefix=api_prefix)


@app.get("/", tags=["Root"])
def root():
    return {
        "name": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "backend": "supabase",
        "docs": "/docs",
        "health": f"{api_prefix}/health",
    }
