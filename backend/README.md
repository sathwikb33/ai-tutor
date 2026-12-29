# LuminaLMS Backend (FastAPI + Supabase)

Independent Python REST API powered entirely by **Supabase** (`supabase-py`):
- **Database:** Supabase PostgreSQL 17 with strict RLS (default-deny for `anon`/`authenticated`; backend uses `service_role`).
- **Vector Search:** Native `pgvector` HNSW index + `match_document_chunks` RPC function.
- **File Storage:** Supabase Storage buckets (`course-materials` private, `course-thumbnails` public).
- **Auth:** FastAPI JWT access/refresh tokens + HTTP-only cookies + `bcrypt` password hashing + RBAC (`student`, `instructor`, `admin`).
- **AI Engine:** Google Gemini (`google-genai`, `gemini-3.5-flash-lite` + `gemini-embedding-001`) with automatic, clearly labeled Mock AI fallback when `GEMINI_API_KEY` is unset.
- **Background Jobs & Rate Limiting:** Redis + Celery (with in-process/memory fallbacks when Redis is offline).

## Setup

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Fill in `.env`:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (Project Settings → API → `service_role` / secret key — **never** expose to frontend!)
- `GEMINI_API_KEY` (optional — enables live Gemini AI)

## Apply Database Schema

Run [supabase/schema.sql](supabase/schema.sql) in the **Supabase SQL Editor** (or via Supabase MCP once the project is awake). This creates:
- All 18 tables with UUID PKs, foreign keys, constraints, and indexes
- `pgvector` extension + `embedding extensions.vector(768)` + HNSW cosine index
- `match_document_chunks` RPC (`SECURITY INVOKER`, restricted to `service_role`)
- Row Level Security enabled on every table in `public`
- Storage buckets `course-materials` (private) and `course-thumbnails` (public)

## Seed Demo Data

```bash
python -m app.database.seed
```

Demo accounts:
- Instructor: `instructor@ailms.demo` / `Instructor@123`
- Student: `student@ailms.demo` / `Student@123`
- Admin: `admin@ailms.demo` / `Admin@123`

## Run Services

```bash
# FastAPI server
uvicorn main:app --reload --port 8000

# Optional Celery worker (when Redis is running)
celery -A app.workers.celery_app worker --loglevel=info
```

## Run Tests

```bash
pytest -v
```
