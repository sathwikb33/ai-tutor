"""
Idempotent Supabase demo seed script.
Requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env,
and schema.sql already applied to Supabase.

Demo accounts:
  Instructor: instructor@ailms.demo / Instructor@123
  Student:    student@ailms.demo    / Student@123
  Admin:      admin@ailms.demo      / Admin@123
"""
import logging

from app.ai.embeddings import generate_embedding
from app.core.config import settings
from app.core.security import hash_password
from app.database.supabase_client import first_or_none, get_supabase_client, utcnow_iso
from app.services.storage_service import upload_to_supabase_storage
from app.utils.text import chunk_text

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("seed")


def seed() -> None:
    sb = get_supabase_client()
    now_iso = utcnow_iso()

    # 1. Organization
    org = first_or_none(sb.table("organizations").select("*").eq("slug", "default-academy").execute())
    if not org:
        org = first_or_none(
            sb.table("organizations").insert(
                {
                    "name": "AI-LMS Academy (Demo)",
                    "slug": "default-academy",
                    "description": "Default demonstration educational organization.",
                    "is_active": True,
                }
            ).execute()
        )
    assert org is not None

    # 2. Users
    def get_or_create_user(email: str, password: str, full_name: str, role: str, bio: str) -> dict:
        user = first_or_none(sb.table("users").select("*").eq("email", email).execute())
        if not user:
            user = first_or_none(
                sb.table("users").insert(
                    {
                        "email": email,
                        "hashed_password": hash_password(password),
                        "full_name": full_name,
                        "role": role,
                        "bio": bio,
                        "organization_id": org["id"],
                        "is_active": True,
                    }
                ).execute()
            )
            assert user is not None
            sb.table("organization_memberships").insert(
                {"organization_id": org["id"], "user_id": user["id"], "role": role}
            ).execute()
        return user

    instructor = get_or_create_user(
        "instructor@ailms.demo",
        "Instructor@123",
        "Dr. Maya Lin [Demo]",
        "instructor",
        "Lead AI & Computer Science educator designing adaptive courses.",
    )
    student = get_or_create_user(
        "student@ailms.demo",
        "Student@123",
        "Alex Rivera [Demo]",
        "student",
        "Aspiring software engineer learning Python and AI systems.",
    )
    get_or_create_user(
        "admin@ailms.demo",
        "Admin@123",
        "Platform Admin [Demo]",
        "admin",
        "Organization administrator.",
    )

    if first_or_none(sb.table("courses").select("id").eq("organization_id", org["id"]).limit(1).execute()):
        logger.info("Demo courses already seeded in Supabase. Skipping duplicate creation.")
        return

    # 3. Courses
    c1 = first_or_none(
        sb.table("courses").insert(
            {
                "organization_id": org["id"],
                "instructor_id": instructor["id"],
                "title": "Python Programming Mastery",
                "description": "Build rock-solid Python foundations covering variables, loops, functions, and data structures with AI-generated practice quizzes.",
                "category": "Computer Science",
                "difficulty": "Beginner",
                "is_published": True,
            }
        ).execute()
    )
    c2 = first_or_none(
        sb.table("courses").insert(
            {
                "organization_id": org["id"],
                "instructor_id": instructor["id"],
                "title": "Applied AI & RAG Engineering",
                "description": "Design Retrieval-Augmented Generation pipelines, embeddings, pgvector search, and reliable LLM evaluation workflows.",
                "category": "Artificial Intelligence",
                "difficulty": "Intermediate",
                "is_published": True,
            }
        ).execute()
    )
    sb.table("courses").insert(
        {
            "organization_id": org["id"],
            "instructor_id": instructor["id"],
            "title": "Distributed Systems Architecture [Draft]",
            "description": "Upcoming deep dive into event-driven backends, Redis queues, and horizontal scaling.",
            "category": "Systems Engineering",
            "difficulty": "Advanced",
            "is_published": False,
        }
    ).execute()
    assert c1 and c2

    m1 = first_or_none(sb.table("modules").insert({"course_id": c1["id"], "title": "Core Language Basics", "description": "Python syntax, types, and variables.", "order_index": 0}).execute())
    m2 = first_or_none(sb.table("modules").insert({"course_id": c1["id"], "title": "Control Flow & Data Structures", "description": "Master loops, functions, and lists.", "order_index": 1}).execute())
    m3 = first_or_none(sb.table("modules").insert({"course_id": c2["id"], "title": "RAG Foundations", "description": "Embeddings, chunking, and vector retrieval.", "order_index": 0}).execute())
    assert m1 and m2 and m3

    l1 = first_or_none(sb.table("lessons").insert({
        "course_id": c1["id"], "module_id": m1["id"], "title": "Variables and Data Types", "topic": "Variables",
        "duration_minutes": 18, "order_index": 0, "video_url": "https://www.youtube.com/watch?v=kqtD5dpn9C8",
        "content": "Variables store references to objects in memory. Python is dynamically typed.",
        "transcript": "Welcome to Variables and Data Types. In Python, a variable is created the moment you first assign a value using the equals sign. Python supports dynamic typing for int, float, str, and bool.",
    }).execute())
    l2 = first_or_none(sb.table("lessons").insert({
        "course_id": c1["id"], "module_id": m1["id"], "title": "Functions and Modular Code", "topic": "Functions",
        "duration_minutes": 22, "order_index": 1,
        "content": "Functions encapsulate reusable logic with parameters, default values, and return statements.",
        "transcript": "Functions decompose complex problems into reusable blocks defined with the def keyword and return output using return.",
    }).execute())
    l3 = first_or_none(sb.table("lessons").insert({
        "course_id": c1["id"], "module_id": m2["id"], "title": "Mastering Loops and Iteration", "topic": "Loops",
        "duration_minutes": 25, "order_index": 0,
        "content": "For loops iterate over sequences while while loops run until a condition becomes False.",
        "transcript": "A for loop iterates over sequences like lists and ranges. A while loop repeats while its condition stays True. Avoid infinite loops.",
    }).execute())
    l4 = first_or_none(sb.table("lessons").insert({
        "course_id": c1["id"], "module_id": m2["id"], "title": "Working with Lists and Slicing", "topic": "Lists",
        "duration_minutes": 20, "order_index": 1,
        "content": "Lists are ordered, mutable sequences supporting indexing, slicing, and sorting.",
        "transcript": "Python lists are ordered and mutable collections enclosed in square brackets. Use negative indexing like list[-1] to access the last item.",
    }).execute())
    l5 = first_or_none(sb.table("lessons").insert({
        "course_id": c2["id"], "module_id": m3["id"], "title": "Document Chunking & Embeddings", "topic": "Embeddings",
        "duration_minutes": 28, "order_index": 0,
        "content": "High-quality RAG depends on semantic chunking with overlap and pgvector embeddings.",
        "transcript": "Retrieval-Augmented Generation grounds LLMs in verified source documents. Split documents into overlapping chunks of 600-1000 chars and store embeddings in Supabase pgvector.",
    }).execute())
    l6 = first_or_none(sb.table("lessons").insert({
        "course_id": c2["id"], "module_id": m3["id"], "title": "Grounded Prompting & Citations", "topic": "RAG",
        "duration_minutes": 24, "order_index": 1,
        "content": "Filter vector matches by organization_id and enrollment before constructing prompts.",
        "transcript": "Security in RAG requires filtering retrieved chunks by organization_id and course enrollment, citing sources inline, and admitting when context is insufficient.",
    }).execute())
    assert l1 and l2 and l3 and l4 and l5 and l6

    # Upload demo transcript documents to Supabase Storage + embed into pgvector
    bucket = settings.SUPABASE_MATERIALS_BUCKET
    for lesson, course, fname in [
        (l1, c1, "python_variables_transcript.txt"),
        (l3, c1, "python_loops_transcript.txt"),
        (l5, c2, "rag_embeddings_transcript.txt"),
        (l6, c2, "rag_citations_transcript.txt"),
    ]:
        raw = lesson["transcript"].encode("utf-8")
        s_path = f"{org['id']}/{course['id']}/demo_{fname}"
        upload_to_supabase_storage(sb, bucket, s_path, raw, "text/plain", upsert=True)
        doc = first_or_none(sb.table("documents").insert({
            "organization_id": org["id"],
            "course_id": course["id"],
            "module_id": lesson["module_id"],
            "lesson_id": lesson["id"],
            "uploaded_by": instructor["id"],
            "filename": f"demo_{fname}",
            "original_filename": fname,
            "storage_bucket": bucket,
            "storage_path": s_path,
            "file_type": "txt",
            "content_type": "text/plain",
            "file_size_bytes": len(raw),
            "resource_kind": "transcript",
            "status": "completed",
            "extracted_text": lesson["transcript"],
        }).execute())
        assert doc
        chunks = chunk_text(lesson["transcript"], chunk_size=600, overlap=100)
        chunk_rows = []
        model_used = "mock-embedding-v1"
        for idx, c_text in enumerate(chunks):
            vec, model_used, tok = generate_embedding(c_text)
            chunk_rows.append({
                "organization_id": org["id"],
                "document_id": doc["id"],
                "course_id": course["id"],
                "module_id": lesson["module_id"],
                "lesson_id": lesson["id"],
                "chunk_index": idx,
                "content": c_text,
                "token_estimate": tok,
                "metadata": {"filename": fname, "lesson_id": lesson["id"]},
                "embedding": vec,
            })
        sb.table("document_chunks").insert(chunk_rows).execute()
        sb.table("documents").update({"chunk_count": len(chunks), "embedding_model": model_used}).eq("id", doc["id"]).execute()

    # Enrollments & progress
    sb.table("enrollments").insert([
        {"organization_id": org["id"], "student_id": student["id"], "course_id": c1["id"], "last_lesson_id": l3["id"], "last_accessed_at": now_iso},
        {"organization_id": org["id"], "student_id": student["id"], "course_id": c2["id"], "last_lesson_id": l5["id"], "last_accessed_at": now_iso},
    ]).execute()
    sb.table("lesson_progress").insert([
        {"organization_id": org["id"], "student_id": student["id"], "course_id": c1["id"], "module_id": m1["id"], "lesson_id": l1["id"], "is_completed": True, "completed_at": now_iso, "last_accessed_at": now_iso},
        {"organization_id": org["id"], "student_id": student["id"], "course_id": c1["id"], "module_id": m1["id"], "lesson_id": l2["id"], "is_completed": True, "completed_at": now_iso, "last_accessed_at": now_iso},
    ]).execute()

    # Demo quiz & attempt showing topic analytics
    quiz = first_or_none(sb.table("quizzes").insert({
        "organization_id": org["id"], "course_id": c1["id"], "created_by": instructor["id"],
        "title": "Python Foundations Assessment [Demo]",
        "description": "Diagnostic assessment covering Variables, Functions, Loops, and Lists.",
        "topic": "Python Core", "difficulty": "Medium", "is_practice": False,
        "is_ai_generated": True, "ai_provider": "mock", "total_tokens": 420,
    }).execute())
    assert quiz

    attempt = first_or_none(sb.table("quiz_attempts").insert({
        "organization_id": org["id"], "quiz_id": quiz["id"], "student_id": student["id"],
        "course_id": c1["id"], "score": 3, "total_questions": 6, "percentage": 50.0, "submitted_at": now_iso,
    }).execute())
    assert attempt

    q_specs = [
        ("How is a variable created in Python?", ["Using var", "By assigning a value with =", "With type only", "Using let"], "By assigning a value with =", "Python creates variables on first assignment.", "Variables", True),
        ("Which keyword defines a function in Python?", ["func", "function", "def", "lambda_def"], "def", "Use def to define functions.", "Functions", True),
        ("What does dynamic typing allow?", ["Fixed memory only", "Variable referencing different types", "No strings", "Compile lock"], "Variable referencing different types", "Types belong to objects, not names.", "Variables", True),
        ("Which loop repeats while a condition stays True?", ["for", "while", "repeat", "switch"], "while", "while loops execute while condition is True.", "Loops", False),
        ("What happens if a while condition stays True forever?", ["Exits", "Infinite loop", "SyntaxError", "Returns None"], "Infinite loop", "Causes an infinite loop.", "Loops", False),
        ("How to access the last element of a list?", ["list[last]", "list[-1]", "list[0]", "list.end"], "list[-1]", "Negative index -1 selects the last item.", "Lists", False),
    ]
    for idx, (qt, opts, corr, exp, topic, is_right) in enumerate(q_specs):
        q_row = first_or_none(sb.table("quiz_questions").insert({
            "quiz_id": quiz["id"], "question_text": qt, "options": opts,
            "correct_answer": corr, "explanation": exp, "topic": topic, "difficulty": "Medium", "order_index": idx,
        }).execute())
        assert q_row
        selected = corr if is_right else next(o for o in opts if o != corr)
        sb.table("quiz_answers").insert({
            "attempt_id": attempt["id"], "question_id": q_row["id"], "selected_answer": selected, "is_correct": is_right,
        }).execute()

    sb.table("activity_logs").insert([
        {"organization_id": org["id"], "user_id": instructor["id"], "course_id": c1["id"], "action": "course_published", "description": "Published 'Python Programming Mastery'"},
        {"organization_id": org["id"], "user_id": instructor["id"], "course_id": c2["id"], "action": "course_published", "description": "Published 'Applied AI & RAG Engineering'"},
        {"organization_id": org["id"], "user_id": student["id"], "course_id": c1["id"], "action": "lesson_completed", "description": "Completed 'Functions and Modular Code'"},
        {"organization_id": org["id"], "user_id": student["id"], "course_id": c1["id"], "action": "quiz_submitted", "description": "Scored 50.0% on 'Python Foundations Assessment [Demo]'"},
    ]).execute()

    logger.info("Supabase seed completed successfully!")


if __name__ == "__main__":
    seed()
