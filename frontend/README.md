# LuminaLMS Frontend (Next.js)

Independent React + TypeScript frontend communicating exclusively with the FastAPI backend via REST APIs.

- Never connects directly to PostgreSQL.
- Never calls Gemini or OpenAI directly from the browser.

## Prerequisites
- Node.js 20+ (LTS)
- npm 10+

## Setup

```bash
npm install
cp .env.local.example .env.local
```

## Environment Variables (`.env.local`)

| Variable | Description | Default |
|----------|-------------|---------|
| `NEXT_PUBLIC_API_URL` | FastAPI base URL including API version prefix | `http://localhost:8000/api/v1` |

## Commands

```bash
# Development server (http://localhost:3000)
npm run dev

# Production build
npm run build

# Start production server
npm start

# Lint check
npm run lint
```

## Key Routes
- `/` — Landing page with live course discovery
- `/courses`, `/courses/[id]` — Public catalog & course preview
- `/login`, `/register` — Authentication with role selection
- `/profile` — Profile, organization info, AI usage & password change
- `/instructor`, `/instructor/courses`, `/instructor/courses/[id]`, `/instructor/students`, `/instructor/quizzes`, `/instructor/analytics`
- `/student`, `/student/courses`, `/student/courses/[id]`, `/student/quizzes`, `/student/quizzes/[id]`, `/student/tutor`, `/student/analytics`
