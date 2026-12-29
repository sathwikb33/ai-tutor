# AI-Powered Learning Management System (LuminaLMS)

A full-stack, multi-tenant educational SaaS platform with **strict frontend/backend separation** powered by **Supabase** (PostgreSQL + `pgvector` + Storage).

- **Frontend:** Next.js App Router, React, TypeScript, Tailwind CSS v4, Lucide React, Recharts, Axios
- **Backend:** Python, FastAPI, Pydantic v2, `supabase-py` (PostgREST + RPC + Storage)
- **Database & Storage:** Supabase PostgreSQL 17, `pgvector` HNSW cosine search, Supabase Storage (`course-materials`, `course-thumbnails`), RLS enabled on every table
- **AI Engine:** Google Gemini (`google-genai`) with clearly labeled Mock AI fallback when `GEMINI_API_KEY` is unset
- **Background Jobs & Rate Limiting:** Redis + Celery (with in-process/memory fallbacks when Redis is offline)

## Architecture

- Frontend communicates **exclusively** with the FastAPI REST API (`NEXT_PUBLIC_API_URL`).
- Frontend **never** accesses Supabase directly or holds `SUPABASE_SERVICE_ROLE_KEY` or `GEMINI_API_KEY`.
- FastAPI enforces JWT authentication, RBAC, tenant isolation (`organization_id`), enrollment checks, answer-key protection, and rate limiting.

## Quick Start

### 1. Apply Supabase Schema
Run `backend/supabase/schema.sql` in your Supabase SQL Editor.

### 2. Configure Environment
Copy `backend/.env.example` → `backend/.env` and set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and optionally `GEMINI_API_KEY`.
Copy `frontend/.env.local.example` → `frontend/.env.local`.

### 3. Seed & Start Backend
```powershell
cd d:\saas\AI-LMS\backend
.\.venv\Scripts\python.exe -m app.database.seed
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

### 4. Start Frontend
```powershell
cd d:\saas\AI-LMS\frontend
npm run dev
```

- **App:** http://localhost:3000
- **Swagger API Docs:** http://localhost:8000/docs
- **Health Check:** http://localhost:8000/api/v1/health
