import logging

from supabase import Client

from app.ai.embeddings import generate_embeddings_batch
from app.database.supabase_client import first_or_none
from app.services.storage_service import download_from_supabase_storage
from app.utils.text import chunk_text, clean_text, extract_text_from_bytes

logger = logging.getLogger(__name__)


def process_document_by_id(sb: Client, document_id: str) -> dict:
    """
    Full RAG document ingestion pipeline on Supabase:
    download from Storage -> extract -> clean -> chunk -> embed -> insert document_chunks -> update status.
    """
    doc = first_or_none(sb.table("documents").select("*").eq("id", document_id).execute())
    if not doc:
        raise ValueError(f"Document not found: {document_id}")

    sb.table("documents").update({"status": "processing", "error_message": ""}).eq("id", document_id).execute()

    try:
        raw_bytes = download_from_supabase_storage(sb, doc["storage_bucket"], doc["storage_path"])
        raw_text = extract_text_from_bytes(raw_bytes, doc["file_type"])
        cleaned = clean_text(raw_text)
        if not cleaned:
            raise ValueError("No readable text could be extracted from the uploaded file")

        chunks = chunk_text(cleaned, chunk_size=800, overlap=150)
        if not chunks:
            raise ValueError("Document produced zero text chunks")

        vectors, model_name, token_est = generate_embeddings_batch(chunks)

        # Clear any previous chunks on retry
        sb.table("document_chunks").delete().eq("document_id", document_id).execute()

        chunk_payloads = []
        for idx, (content, vector) in enumerate(zip(chunks, vectors)):
            chunk_payloads.append(
                {
                    "organization_id": doc["organization_id"],
                    "document_id": doc["id"],
                    "course_id": doc["course_id"],
                    "module_id": doc.get("module_id"),
                    "lesson_id": doc.get("lesson_id"),
                    "chunk_index": idx,
                    "content": content,
                    "token_estimate": max(1, len(content.split())),
                    "metadata": {
                        "filename": doc["original_filename"],
                        "file_type": doc["file_type"],
                        "resource_kind": doc["resource_kind"],
                        "chunk_index": idx,
                        "course_id": doc["course_id"],
                        "module_id": doc.get("module_id"),
                        "lesson_id": doc.get("lesson_id"),
                    },
                    "embedding": vector,
                }
            )
        sb.table("document_chunks").insert(chunk_payloads).execute()

        updated_res = (
            sb.table("documents")
            .update(
                {
                    "extracted_text": cleaned[:100000],
                    "chunk_count": len(chunks),
                    "embedding_model": model_name,
                    "status": "completed",
                    "error_message": "",
                }
            )
            .eq("id", document_id)
            .execute()
        )
        updated_doc = first_or_none(updated_res) or doc

        # Populate lesson transcript when uploaded as a transcript attached to a lesson
        if doc.get("lesson_id") and doc.get("resource_kind") == "transcript":
            sb.table("lessons").update({"transcript": cleaned[:100000]}).eq("id", doc["lesson_id"]).execute()

        # Find uploader or course instructor for AI usage attribution
        user_id = doc.get("uploaded_by")
        if not user_id:
            course = first_or_none(sb.table("courses").select("instructor_id").eq("id", doc["course_id"]).execute())
            user_id = course["instructor_id"] if course else None
        if user_id:
            sb.table("ai_usage_logs").insert(
                {
                    "organization_id": doc["organization_id"],
                    "user_id": user_id,
                    "course_id": doc["course_id"],
                    "operation": "embedding",
                    "provider": "mock" if model_name.startswith("mock") else "gemini",
                    "model": model_name,
                    "prompt_tokens": token_est,
                    "completion_tokens": 0,
                    "total_tokens": token_est,
                    "status": "success",
                }
            ).execute()

        logger.info("Document %s processed: %d chunks (%s)", document_id, len(chunks), model_name)
        return updated_doc
    except Exception as exc:
        logger.exception("Document %s processing failed: %s", document_id, exc)
        sb.table("documents").update(
            {"status": "failed", "error_message": str(exc)[:2000]}
        ).eq("id", document_id).execute()
        raise
