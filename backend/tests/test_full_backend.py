import time

from app.ai.provider import validate_quiz_json
from app.core.config import settings
from app.core.security import verify_password
from tests.conftest import auth_headers, register_user


def _make_minimal_pdf_bytes(text: str = "Python Loops and Variables Study Guide") -> bytes:
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET"
    pdf = (
        "%PDF-1.4\n"
        "1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n"
        "2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n"
        "3 0 obj<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >>endobj\n"
        "4 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>endobj\n"
        f"5 0 obj<< /Length {len(stream)} >>stream\n{stream}\nendstream endobj\n"
        "xref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000241 00000 n \n0000000310 00000 n \n"
        "trailer<< /Size 6 /Root 1 0 R >>\nstartxref\n"
        f"{360 + len(stream)}\n%%EOF\n"
    )
    return pdf.encode("latin-1")


def test_phase1_health_and_root(client):
    r_root = client.get("/")
    assert r_root.status_code == 200
    assert r_root.json()["backend"] == "supabase"

    r_health = client.get("/api/v1/health")
    assert r_health.status_code == 200
    data = r_health.json()
    assert data["status"] == "healthy"
    assert data["database"]["connected"] is True
    assert data["database"]["dialect"] == "supabase-postgresql"
    assert data["storage"]["backend"] == "supabase-storage"


def test_phase2_auth_rbac_and_password_hashing(client, fake_sb):
    inst = register_user(client, "inst_p2@test.com", "StrongPass@1", "Prof Ada", "instructor")
    stud = register_user(client, "stud_p2@test.com", "StrongPass@1", "Bob Student", "student")

    assert client.post("/api/v1/auth/register", json={
        "email": "inst_p2@test.com", "password": "StrongPass@1", "full_name": "Dup", "role": "student"
    }).status_code == 409

    assert client.post("/api/v1/auth/login", json={"email": "inst_p2@test.com", "password": "wrong"}).status_code == 401

    login_res = client.post("/api/v1/auth/login", json={"email": "inst_p2@test.com", "password": "StrongPass@1"})
    assert login_res.status_code == 200
    tok = login_res.json()["access_token"]
    ref = login_res.json()["refresh_token"]

    me = client.get("/api/v1/auth/me", headers=auth_headers(tok))
    assert me.status_code == 200
    assert me.json()["role"] == "instructor"

    upd = client.put("/api/v1/auth/profile", json={"bio": "Supabase Educator"}, headers=auth_headers(tok))
    assert upd.status_code == 200
    assert upd.json()["bio"] == "Supabase Educator"

    ref_res = client.post("/api/v1/auth/refresh", json={"refresh_token": ref})
    assert ref_res.status_code == 200

    # Password hashed with bcrypt
    stored_users = fake_sb.table("users").select("*").eq("email", "inst_p2@test.com").execute().data
    assert stored_users[0]["hashed_password"] != "StrongPass@1"
    assert verify_password("StrongPass@1", stored_users[0]["hashed_password"])

    # Student blocked from instructor dashboard
    assert client.get("/api/v1/dashboard/instructor", headers=auth_headers(stud["access_token"])).status_code == 403


def test_phase3_to_phase9_full_supabase_lms_ai_rag_analytics(client, fake_sb):
    inst1 = register_user(client, "inst1@lms.com", "StrongPass@1", "Instructor One", "instructor")
    inst2 = register_user(client, "inst2@lms.com", "StrongPass@1", "Instructor Two", "instructor")
    stud1 = register_user(client, "stud1@lms.com", "StrongPass@1", "Student One", "student")
    stud2 = register_user(client, "stud2@lms.com", "StrongPass@1", "Student Two", "student")

    h_inst1 = auth_headers(inst1["access_token"])
    h_inst2 = auth_headers(inst2["access_token"])
    h_stud1 = auth_headers(stud1["access_token"])
    h_stud2 = auth_headers(stud2["access_token"])

    # Create draft course
    c_res = client.post("/api/v1/courses", json={
        "title": "Python Mastery Bootcamp",
        "description": "Variables, Loops, Functions, and Lists.",
        "category": "Computer Science",
        "difficulty": "Beginner",
        "is_published": False,
    }, headers=h_inst1)
    assert c_res.status_code == 201
    course_id = c_res.json()["id"]

    # Draft hidden & cross-instructor denied
    assert all(c["id"] != course_id for c in client.get("/api/v1/courses/catalog", headers=h_stud1).json())
    assert client.put(f"/api/v1/courses/{course_id}", json={"title": "Hacked"}, headers=h_inst2).status_code == 403
    assert client.delete(f"/api/v1/courses/{course_id}", headers=h_inst2).status_code == 403

    # Thumbnail upload to Supabase Storage
    thumb = client.post(
        f"/api/v1/courses/{course_id}/thumbnail",
        files={"file": ("cover.png", b"\x89PNG\r\n\x1a\nfake", "image/png")},
        headers=h_inst1,
    )
    assert thumb.status_code == 200
    assert "course-thumbnails" in thumb.json()["thumbnail_url"]

    # Modules & lessons + reorder
    m1 = client.post(f"/api/v1/courses/{course_id}/modules", json={"title": "Module Alpha"}, headers=h_inst1).json()
    m2 = client.post(f"/api/v1/courses/{course_id}/modules", json={"title": "Module Beta"}, headers=h_inst1).json()
    assert client.put(f"/api/v1/courses/{course_id}/modules/reorder", json={"ordered_ids": [m2["id"], m1["id"]]}, headers=h_inst1).status_code == 200

    l1 = client.post(f"/api/v1/modules/{m1['id']}/lessons", json={
        "title": "Understanding Variables", "topic": "Variables",
        "content": "Variables store references to objects.",
        "transcript": "Variables are created when you assign a value with =.",
        "video_url": "https://www.youtube.com/watch?v=kqtD5dpn9C8",
    }, headers=h_inst1).json()
    l2 = client.post(f"/api/v1/modules/{m1['id']}/lessons", json={
        "title": "Mastering Loops", "topic": "Loops",
        "content": "Loops automate repetition.",
        "transcript": "For loops iterate over sequences; while loops repeat while True.",
    }, headers=h_inst1).json()
    assert client.put(f"/api/v1/modules/{m1['id']}/lessons/reorder", json={"ordered_ids": [l2["id"], l1["id"]]}, headers=h_inst1).status_code == 200

    # Publish & enroll
    assert client.patch(f"/api/v1/courses/{course_id}/publish?is_published=true", headers=h_inst1).status_code == 200
    assert any(c["id"] == course_id for c in client.get("/api/v1/courses/catalog?search=Python", headers=h_stud1).json())
    assert client.get(f"/api/v1/lessons/{l1['id']}", headers=h_stud1).status_code == 403

    assert client.post(f"/api/v1/courses/{course_id}/enroll", headers=h_stud1).status_code == 201
    assert client.post(f"/api/v1/courses/{course_id}/enroll", headers=h_stud1).status_code == 409
    assert client.get(f"/api/v1/lessons/{l1['id']}", headers=h_stud1).status_code == 200

    # Progress tracking idempotency
    p1 = client.post(f"/api/v1/lessons/{l1['id']}/complete", json={"is_completed": True}, headers=h_stud1).json()
    assert p1["course_progress_percentage"] == 50.0
    p1_dup = client.post(f"/api/v1/lessons/{l1['id']}/complete", json={"is_completed": True}, headers=h_stud1).json()
    assert p1_dup["completed_lessons"] == 1

    client.post(f"/api/v1/courses/{course_id}/enroll", headers=h_stud2)
    assert client.get(f"/api/v1/courses/{course_id}/progress", headers=h_stud2).json()["progress_percentage"] == 0.0

    # AI Quiz generation + answer key security + scoring
    q_gen = client.post("/api/v1/quizzes/generate", json={
        "course_id": course_id, "lesson_id": l2["id"], "topic": "Loops", "difficulty": "Medium", "num_questions": 4
    }, headers=h_inst1)
    assert q_gen.status_code == 201
    quiz_inst = q_gen.json()
    quiz_id = quiz_inst["id"]

    q_stud = client.get(f"/api/v1/quizzes/{quiz_id}", headers=h_stud1).json()
    for q in q_stud["questions"]:
        assert "correct_answer" not in q
        assert "explanation" not in q

    answers = [
        {"question_id": q["id"], "selected_answer": q["correct_answer"] if i == 0 else next(o for o in q["options"] if o != q["correct_answer"])}
        for i, q in enumerate(quiz_inst["questions"])
    ]
    attempt = client.post(f"/api/v1/quizzes/{quiz_id}/submit", json={"answers": answers}, headers=h_stud1).json()
    assert attempt["score"] == 1
    assert attempt["percentage"] == 25.0
    assert client.get(f"/api/v1/quizzes/attempts/{attempt['id']}", headers=h_stud2).status_code == 403

    valid = validate_quiz_json(
        '```json\n{"questions":[{"question_text":"Q?","options":["A","B","C","D"],"correct_answer":"B","explanation":"Exp","topic":"Loops","difficulty":"Easy"}]}\n```',
        "Loops", "Easy",
    )
    assert valid[0].correct_answer == "B"

    # Document upload to Supabase Storage + background ingestion (TXT & PDF)
    assert client.post(
        "/api/v1/documents/upload",
        data={"course_id": course_id, "resource_kind": "material"},
        files={"file": ("bad.exe", b"bad", "application/octet-stream")},
        headers=h_inst1,
    ).status_code == 400

    txt_content = (
        "Lecture transcript on Python Loops and Iteration. "
        "A for loop iterates cleanly over lists, tuples, dictionaries, and range objects. "
        "A while loop continues executing while its boolean condition evaluates to True. "
        "Use break to exit early and continue to skip to the next iteration."
    )
    up_txt = client.post(
        "/api/v1/documents/upload",
        data={"course_id": course_id, "lesson_id": l2["id"], "resource_kind": "transcript"},
        files={"file": ("loops_lecture.txt", txt_content.encode("utf-8"), "text/plain")},
        headers=h_inst1,
    )
    assert up_txt.status_code == 202
    doc_id = up_txt.json()["id"]
    for _ in range(40):
        stat = client.get(f"/api/v1/documents/{doc_id}", headers=h_inst1).json()
        if stat["status"] in {"completed", "failed"}:
            break
        time.sleep(0.05)
    assert stat["status"] == "completed", stat
    assert stat["chunk_count"] >= 1

    # Download from Supabase Storage works
    dl = client.get(f"/api/v1/documents/{doc_id}/download", headers=h_stud1)
    assert dl.status_code == 200
    assert b"while loop" in dl.content

    # PDF ingestion works
    up_pdf = client.post(
        "/api/v1/documents/upload",
        data={"course_id": course_id, "lesson_id": l1["id"], "resource_kind": "material"},
        files={"file": ("functions.pdf", _make_minimal_pdf_bytes("Python Functions accept arguments cleanly."), "application/pdf")},
        headers=h_inst1,
    )
    assert up_pdf.status_code == 202
    pdf_id = up_pdf.json()["id"]
    for _ in range(40):
        pstat = client.get(f"/api/v1/documents/{pdf_id}", headers=h_inst1).json()
        if pstat["status"] in {"completed", "failed"}:
            break
        time.sleep(0.05)
    assert pstat["status"] == "completed", pstat

    # Verify chunks + embeddings saved in Supabase table
    chunks = fake_sb.table("document_chunks").select("*").eq("document_id", doc_id).execute().data
    assert len(chunks) >= 1 and len(chunks[0]["embedding"]) == settings.EMBEDDING_DIMENSION

    # RAG Chatbot via match_document_chunks RPC
    sess = client.post("/api/v1/chat/sessions", json={"course_id": course_id}, headers=h_stud1).json()
    assert client.get(f"/api/v1/chat/sessions/{sess['id']}", headers=h_stud2).status_code == 403

    ans_rel = client.post(
        f"/api/v1/chat/sessions/{sess['id']}/ask",
        json={"question": "What does a while loop do and when should I use break?"},
        headers=h_stud1,
    ).json()
    assert ans_rel["role"] == "assistant"
    assert len(ans_rel["sources"]) >= 1
    assert any(s["lesson_id"] == l2["id"] for s in ans_rel["sources"])

    ans_unrel = client.post(
        f"/api/v1/chat/sessions/{sess['id']}/ask",
        json={"question": "Who won the 1934 cricket test match in Antarctica?"},
        headers=h_stud1,
    ).json()
    assert "not appear to contain sufficient" in ans_unrel["content"].lower() or "could not find" in ans_unrel["content"].lower()

    assert client.delete(f"/api/v1/chat/sessions/{sess['id']}/messages", headers=h_stud1).status_code == 200

    # Analytics & Dashboards
    s_an = client.get("/api/v1/analytics/student", headers=h_stud1).json()
    assert s_an["overall_average_score"] == 25.0
    assert any(wt["topic"] == "Loops" and wt["is_weak"] for wt in s_an["weak_topics"])
    assert any(rec["lesson_id"] == l2["id"] for rec in s_an["recommendations"])

    i_an = client.get(f"/api/v1/analytics/instructor/courses/{course_id}", headers=h_inst1).json()
    assert i_an["enrolled_students"] == 2
    assert i_an["quiz_attempts"] == 1

    assert client.get("/api/v1/dashboard/student", headers=h_stud1).json()["enrolled_courses"] == 1
    assert client.get("/api/v1/dashboard/instructor", headers=h_inst1).json()["total_courses"] == 1


def test_phase10_multitenancy_and_rate_limiting(client):
    org_a_inst = register_user(client, "orga_i@s.com", "StrongPass@1", "A Inst", "instructor", "Org Alpha", "org-alpha")
    org_a_stud = register_user(client, "orga_s@s.com", "StrongPass@1", "A Stud", "student", "Org Alpha", "org-alpha")
    org_b_inst = register_user(client, "orgb_i@s.com", "StrongPass@1", "B Inst", "instructor", "Org Beta", "org-beta")
    org_b_stud = register_user(client, "orgb_s@s.com", "StrongPass@1", "B Stud", "student", "Org Beta", "org-beta")

    c_a = client.post("/api/v1/courses", json={
        "title": "Org Alpha Secret", "description": "Private", "category": "Sec", "difficulty": "Advanced", "is_published": True
    }, headers=auth_headers(org_a_inst["access_token"])).json()

    assert all(c["id"] != c_a["id"] for c in client.get("/api/v1/courses/catalog", headers=auth_headers(org_b_stud["access_token"])).json())
    assert client.post(f"/api/v1/courses/{c_a['id']}/enroll", headers=auth_headers(org_b_stud["access_token"])).status_code == 403
    assert client.get(f"/api/v1/courses/{c_a['id']}", headers=auth_headers(org_b_inst["access_token"])).status_code == 403
    assert client.post(f"/api/v1/courses/{c_a['id']}/enroll", headers=auth_headers(org_a_stud["access_token"])).status_code == 201

    orig = settings.RATE_LIMIT_QUIZ_GEN_PER_HOUR
    settings.RATE_LIMIT_QUIZ_GEN_PER_HOUR = 2
    try:
        for _ in range(2):
            assert client.post("/api/v1/quizzes/generate", json={"course_id": c_a["id"], "topic": "Sec", "difficulty": "Easy", "num_questions": 2}, headers=auth_headers(org_a_stud["access_token"])).status_code == 201
        assert client.post("/api/v1/quizzes/generate", json={"course_id": c_a["id"], "topic": "Sec", "difficulty": "Easy", "num_questions": 2}, headers=auth_headers(org_a_stud["access_token"])).status_code == 429
    finally:
        settings.RATE_LIMIT_QUIZ_GEN_PER_HOUR = orig

    assert client.get("/api/v1/analytics/ai-usage", headers=auth_headers(org_a_stud["access_token"])).json()["total_requests"] >= 2
