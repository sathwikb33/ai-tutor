from io import BytesIO
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from supabase import Client

from app.api.deps import (
    assert_instructor_owns_course,
    assert_user_can_access_course_content,
    get_course_or_404,
    get_current_user,
    require_instructor,
)
from app.core.config import settings
from app.database.supabase_client import first_or_none, get_db, rows_of
from app.schemas.common import MessageResponse
from app.schemas.document import DocumentChunkOut, DocumentOut
from app.services.storage_service import (
    ALLOWED_DOC_EXTENSIONS,
    delete_from_supabase_storage,
    download_from_supabase_storage,
    read_and_validate_upload,
    upload_to_supabase_storage,
)
from app.workers.tasks import enqueue_document_processing

router = APIRouter(prefix="/documents", tags=["Documents & RAG Ingestion"])


@router.post("/upload", response_model=DocumentOut, status_code=status.HTTP_202_ACCEPTED)
def upload_document(
    course_id: str = Form(...),
    file: UploadFile = File(...),
    module_id: Optional[str] = Form(default=None),
    lesson_id: Optional[str] = Form(default=None),
    resource_kind: str = Form(default="material"),
    current_user: dict = Depends(require_instructor),
    sb: Client = Depends(get_db),
):
    course = get_course_or_404(sb, course_id)
    assert_instructor_owns_course(course, current_user)

    if module_id:
        mod = first_or_none(sb.table("modules").select("id, course_id").eq("id", module_id).execute())
        if not mod or mod["course_id"] != course_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid module_id for course")
    if lesson_id:
        lesson = first_or_none(sb.table("lessons").select("id, course_id, module_id").eq("id", lesson_id).execute())
        if not lesson or lesson["course_id"] != course_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid lesson_id for course")
        if not module_id:
            module_id = lesson["module_id"]

    if resource_kind not in {"material", "transcript"}:
        resource_kind = "material"

    data, original_name, stored_name, ext = read_and_validate_upload(file, ALLOWED_DOC_EXTENSIONS)
    storage_path = f"{course['organization_id']}/{course_id}/{stored_name}"
    bucket = settings.SUPABASE_MATERIALS_BUCKET

    upload_to_supabase_storage(
        sb=sb,
        bucket=bucket,
        storage_path=storage_path,
        data=data,
        content_type=file.content_type or "application/octet-stream",
    )

    doc_res = sb.table("documents").insert(
        {
            "organization_id": course["organization_id"],
            "course_id": course_id,
            "module_id": module_id,
            "lesson_id": lesson_id,
            "uploaded_by": current_user["id"],
            "filename": stored_name,
            "original_filename": original_name,
            "storage_bucket": bucket,
            "storage_path": storage_path,
            "file_type": ext,
            "content_type": file.content_type or "application/octet-stream",
            "file_size_bytes": len(data),
            "resource_kind": resource_kind,
            "status": "pending",
        }
    ).execute()
    doc = first_or_none(doc_res)
    assert doc is not None

    enqueue_document_processing(doc["id"])
    refreshed = first_or_none(sb.table("documents").select("*").eq("id", doc["id"]).execute())
    return refreshed or doc


@router.get("/course/{course_id}", response_model=list[DocumentOut])
def list_course_documents(course_id: str, current_user: dict = Depends(get_current_user), sb: Client = Depends(get_db)):
    course = get_course_or_404(sb, course_id)
    assert_user_can_access_course_content(sb, course, current_user)
    return rows_of(
        sb.table("documents")
        .select("*")
        .eq("course_id", course_id)
        .eq("organization_id", current_user["organization_id"])
        .order("created_at", desc=True)
        .execute()
    )


@router.get("/{document_id}", response_model=DocumentOut)
def get_document_status(document_id: str, current_user: dict = Depends(get_current_user), sb: Client = Depends(get_db)):
    doc = first_or_none(sb.table("documents").select("*").eq("id", document_id).execute())
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    course = get_course_or_404(sb, doc["course_id"])
    assert_user_can_access_course_content(sb, course, current_user)
    return doc


@router.get("/{document_id}/chunks", response_model=list[DocumentChunkOut])
def list_document_chunks(document_id: str, current_user: dict = Depends(require_instructor), sb: Client = Depends(get_db)):
    doc = first_or_none(sb.table("documents").select("id, course_id").eq("id", document_id).execute())
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    course = get_course_or_404(sb, doc["course_id"])
    assert_instructor_owns_course(course, current_user)
    chunks = rows_of(
        sb.table("document_chunks")
        .select("id, document_id, course_id, lesson_id, chunk_index, content, token_estimate, embedding")
        .eq("document_id", document_id)
        .order("chunk_index")
        .execute()
    )
    return [
        DocumentChunkOut(
            id=c["id"],
            document_id=c["document_id"],
            course_id=c["course_id"],
            lesson_id=c.get("lesson_id"),
            chunk_index=int(c["chunk_index"]),
            content=c["content"],
            token_estimate=int(c.get("token_estimate", 0)),
            has_embedding=c.get("embedding") is not None,
        )
        for c in chunks
    ]


@router.get("/{document_id}/download")
def download_document(document_id: str, current_user: dict = Depends(get_current_user), sb: Client = Depends(get_db)):
    doc = first_or_none(sb.table("documents").select("*").eq("id", document_id).execute())
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    course = get_course_or_404(sb, doc["course_id"])
    assert_user_can_access_course_content(sb, course, current_user)

    file_bytes = download_from_supabase_storage(sb, doc["storage_bucket"], doc["storage_path"])
    return StreamingResponse(
        BytesIO(file_bytes),
        media_type=doc.get("content_type") or "application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{doc["original_filename"]}"'},
    )


@router.post("/{document_id}/retry", response_model=DocumentOut, status_code=status.HTTP_202_ACCEPTED)
def retry_document_processing(
    document_id: str,
    current_user: dict = Depends(require_instructor),
    sb: Client = Depends(get_db),
):
    doc = first_or_none(sb.table("documents").select("*").eq("id", document_id).execute())
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    course = get_course_or_404(sb, doc["course_id"])
    assert_instructor_owns_course(course, current_user)

    res = sb.table("documents").update(
        {"status": "pending", "error_message": "", "retry_count": int(doc.get("retry_count", 0)) + 1}
    ).eq("id", document_id).execute()
    updated = first_or_none(res) or doc

    enqueue_document_processing(document_id)
    return first_or_none(sb.table("documents").select("*").eq("id", document_id).execute()) or updated


@router.delete("/{document_id}", response_model=MessageResponse)
def delete_document(document_id: str, current_user: dict = Depends(require_instructor), sb: Client = Depends(get_db)):
    doc = first_or_none(sb.table("documents").select("*").eq("id", document_id).execute())
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    course = get_course_or_404(sb, doc["course_id"])
    assert_instructor_owns_course(course, current_user)
    delete_from_supabase_storage(sb, doc["storage_bucket"], doc["storage_path"])
    sb.table("documents").delete().eq("id", document_id).execute()
    return MessageResponse(message="Document deleted")
