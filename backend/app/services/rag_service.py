from supabase import Client

from app.ai.embeddings import generate_embedding
from app.ai.provider import generate_rag_answer
from app.database.supabase_client import first_or_none, rows_of
from app.repositories.vector_repo import search_similar_chunks


def ask_course_rag_assistant(
    sb: Client,
    session: dict,
    user: dict,
    question: str,
    top_k: int = 4,
) -> tuple[dict, dict]:
    """
    Full RAG retrieval + grounded generation pipeline on Supabase pgvector:
    1. Persist user message
    2. Embed query
    3. Call match_document_chunks RPC scoped to (organization_id, course_id)
    4. Generate grounded answer with inline source citations
    5. Persist assistant message + sources + AI usage log
    """
    user_msg_res = sb.table("chat_messages").insert(
        {
            "session_id": session["id"],
            "role": "user",
            "content": question.strip(),
            "sources": [],
            "ai_provider": "",
        }
    ).execute()
    user_msg = first_or_none(user_msg_res)
    assert user_msg is not None

    recent_rows = rows_of(
        sb.table("chat_messages")
        .select("id, role, content, created_at")
        .eq("session_id", session["id"])
        .neq("id", user_msg["id"])
        .order("created_at", desc=True)
        .limit(6)
        .execute()
    )
    history = [{"role": m["role"], "content": m["content"]} for m in reversed(recent_rows)]

    query_vec, _emb_model, emb_tokens = generate_embedding(question)

    chunks = search_similar_chunks(
        sb=sb,
        query_embedding=query_vec,
        organization_id=session["organization_id"],
        course_id=session["course_id"],
        top_k=top_k,
        min_score=0.01,
    )

    result = generate_rag_answer(
        question=question,
        context_chunks=chunks,
        conversation_history=history,
    )

    sources = [
        {
            "document_id": c["document_id"],
            "filename": c["filename"],
            "lesson_id": c["lesson_id"],
            "lesson_title": c["lesson_title"],
            "module_id": c["module_id"],
            "chunk_index": c["chunk_index"],
            "excerpt": c["content"][:280],
            "score": c["score"],
        }
        for c in chunks
    ]

    assistant_res = sb.table("chat_messages").insert(
        {
            "session_id": session["id"],
            "role": "assistant",
            "content": result.answer,
            "sources": sources,
            "ai_provider": result.provider,
        }
    ).execute()
    assistant_msg = first_or_none(assistant_res)
    assert assistant_msg is not None

    if session.get("title") == "New Conversation":
        sb.table("chat_sessions").update({"title": question.strip()[:80]}).eq("id", session["id"]).execute()

    sb.table("ai_usage_logs").insert(
        {
            "organization_id": session["organization_id"],
            "user_id": user["id"],
            "course_id": session["course_id"],
            "operation": "rag_chat",
            "provider": result.provider,
            "model": result.model,
            "prompt_tokens": result.prompt_tokens + emb_tokens,
            "completion_tokens": result.completion_tokens,
            "total_tokens": result.total_tokens + emb_tokens,
            "status": "success",
        }
    ).execute()

    return user_msg, assistant_msg
