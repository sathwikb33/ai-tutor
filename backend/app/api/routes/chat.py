from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from supabase import Client

from app.api.deps import (
    assert_user_can_access_course_content,
    get_course_or_404,
    get_current_user,
)
from app.core.config import settings
from app.core.rate_limit import rate_limiter
from app.database.supabase_client import first_or_none, get_db, rows_of
from app.schemas.chat import (
    ChatAskRequest,
    ChatMessageOut,
    ChatSessionCreate,
    ChatSessionDetailOut,
    ChatSessionOut,
    ChatSourceOut,
)
from app.schemas.common import MessageResponse
from app.services.rag_service import ask_course_rag_assistant

router = APIRouter(prefix="/chat", tags=["RAG AI Chatbot"])


def _serialize_message(m: dict) -> ChatMessageOut:
    raw_sources = m.get("sources") if isinstance(m.get("sources"), list) else []
    return ChatMessageOut(
        id=m["id"],
        session_id=m["session_id"],
        role=m["role"],
        content=m["content"],
        sources=[ChatSourceOut(**s) for s in raw_sources],
        ai_provider=m.get("ai_provider", ""),
        created_at=m["created_at"],
    )


def _assert_session_owner(session: dict, user: dict) -> None:
    if session["user_id"] != user["id"] or session["organization_id"] != user["organization_id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to this chat session")


@router.post("/sessions", response_model=ChatSessionOut, status_code=status.HTTP_201_CREATED)
def create_chat_session(
    payload: ChatSessionCreate,
    current_user: dict = Depends(get_current_user),
    sb: Client = Depends(get_db),
):
    course = get_course_or_404(sb, payload.course_id)
    assert_user_can_access_course_content(sb, course, current_user)

    res = sb.table("chat_sessions").insert(
        {
            "organization_id": current_user["organization_id"],
            "course_id": course["id"],
            "user_id": current_user["id"],
            "title": (payload.title or "New Conversation").strip(),
        }
    ).execute()
    session = first_or_none(res)
    assert session is not None
    return ChatSessionOut(
        id=session["id"],
        course_id=session["course_id"],
        course_title=course["title"],
        user_id=session["user_id"],
        title=session["title"],
        message_count=0,
        created_at=session["created_at"],
        updated_at=session["updated_at"],
    )


@router.get("/sessions", response_model=list[ChatSessionOut])
def list_chat_sessions(
    course_id: Optional[str] = Query(default=None),
    current_user: dict = Depends(get_current_user),
    sb: Client = Depends(get_db),
):
    q = (
        sb.table("chat_sessions")
        .select("*")
        .eq("user_id", current_user["id"])
        .eq("organization_id", current_user["organization_id"])
    )
    if course_id:
        q = q.eq("course_id", course_id)
    sessions = rows_of(q.order("updated_at", desc=True).execute())
    if not sessions:
        return []

    course_ids = list({s["course_id"] for s in sessions})
    course_map = {c["id"]: c["title"] for c in rows_of(sb.table("courses").select("id, title").in_("id", course_ids).execute())}

    session_ids = [s["id"] for s in sessions]
    msg_rows = rows_of(sb.table("chat_messages").select("session_id").in_("session_id", session_ids).execute())
    counts: dict[str, int] = {}
    for mr in msg_rows:
        counts[mr["session_id"]] = counts.get(mr["session_id"], 0) + 1

    return [
        ChatSessionOut(
            id=s["id"],
            course_id=s["course_id"],
            course_title=course_map.get(s["course_id"], ""),
            user_id=s["user_id"],
            title=s["title"],
            message_count=counts.get(s["id"], 0),
            created_at=s["created_at"],
            updated_at=s["updated_at"],
        )
        for s in sessions
    ]


@router.get("/sessions/{session_id}", response_model=ChatSessionDetailOut)
def get_chat_session(session_id: str, current_user: dict = Depends(get_current_user), sb: Client = Depends(get_db)):
    session = first_or_none(sb.table("chat_sessions").select("*").eq("id", session_id).execute())
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found")
    _assert_session_owner(session, current_user)
    course = first_or_none(sb.table("courses").select("title").eq("id", session["course_id"]).execute())
    messages = rows_of(
        sb.table("chat_messages").select("*").eq("session_id", session_id).order("created_at").execute()
    )
    return ChatSessionDetailOut(
        id=session["id"],
        course_id=session["course_id"],
        course_title=course["title"] if course else "",
        user_id=session["user_id"],
        title=session["title"],
        message_count=len(messages),
        created_at=session["created_at"],
        updated_at=session["updated_at"],
        messages=[_serialize_message(m) for m in messages],
    )


@router.post("/sessions/{session_id}/ask", response_model=ChatMessageOut)
def ask_assistant(
    session_id: str,
    payload: ChatAskRequest,
    current_user: dict = Depends(get_current_user),
    sb: Client = Depends(get_db),
):
    rate_limiter.enforce(
        key=f"ai_chat:{current_user['id']}",
        limit=settings.RATE_LIMIT_AI_CHAT_PER_MINUTE,
        window_seconds=60,
        message="AI chat rate limit exceeded. Please wait a moment before asking again.",
    )

    session = first_or_none(sb.table("chat_sessions").select("*").eq("id", session_id).execute())
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found")
    _assert_session_owner(session, current_user)

    course = get_course_or_404(sb, session["course_id"])
    assert_user_can_access_course_content(sb, course, current_user)

    try:
        _user_msg, assistant_msg = ask_course_rag_assistant(
            sb=sb,
            session=session,
            user=current_user,
            question=payload.question,
            top_k=payload.top_k,
        )
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"AI assistant error: {exc}")
    return _serialize_message(assistant_msg)


@router.delete("/sessions/{session_id}/messages", response_model=MessageResponse)
def clear_chat_messages(session_id: str, current_user: dict = Depends(get_current_user), sb: Client = Depends(get_db)):
    session = first_or_none(sb.table("chat_sessions").select("*").eq("id", session_id).execute())
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found")
    _assert_session_owner(session, current_user)
    sb.table("chat_messages").delete().eq("session_id", session_id).execute()
    sb.table("chat_sessions").update({"title": "New Conversation"}).eq("id", session_id).execute()
    return MessageResponse(message="Conversation cleared")


@router.delete("/sessions/{session_id}", response_model=MessageResponse)
def delete_chat_session(session_id: str, current_user: dict = Depends(get_current_user), sb: Client = Depends(get_db)):
    session = first_or_none(sb.table("chat_sessions").select("*").eq("id", session_id).execute())
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found")
    _assert_session_owner(session, current_user)
    sb.table("chat_sessions").delete().eq("id", session_id).execute()
    return MessageResponse(message="Chat session deleted")
