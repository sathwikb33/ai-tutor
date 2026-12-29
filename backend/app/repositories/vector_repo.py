from typing import Any

from supabase import Client

from app.database.supabase_client import rows_of


def search_similar_chunks(
    sb: Client,
    query_embedding: list[float],
    organization_id: str,
    course_id: str,
    top_k: int = 4,
    min_score: float = 0.0,
) -> list[dict[str, Any]]:
    """
    Search document chunks using Supabase's native pgvector RPC function `match_document_chunks`.
    Strictly scoped by organization_id and course_id inside Postgres.
    """
    res = sb.rpc(
        "match_document_chunks",
        {
            "p_query_embedding": query_embedding,
            "p_organization_id": organization_id,
            "p_course_id": course_id,
            "p_match_count": top_k,
            "p_min_similarity": min_score,
        },
    ).execute()

    results: list[dict[str, Any]] = []
    for row in rows_of(res):
        results.append(
            {
                "chunk_id": row["chunk_id"],
                "document_id": row["document_id"],
                "filename": row["filename"],
                "course_id": row["course_id"],
                "module_id": row.get("module_id"),
                "lesson_id": row.get("lesson_id"),
                "lesson_title": row.get("lesson_title"),
                "chunk_index": row["chunk_index"],
                "content": row["content"],
                "score": round(float(row.get("similarity", 0.0) or 0.0), 4),
            }
        )
    return results
