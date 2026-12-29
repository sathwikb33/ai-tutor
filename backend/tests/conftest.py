import copy
import os
import sys
import threading
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

BACKEND_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_ROOT))

# Configure isolated test environment BEFORE importing app
os.environ["ENVIRONMENT"] = "testing"
os.environ["SUPABASE_URL"] = "https://mock-test.supabase.co"
os.environ["SUPABASE_ANON_KEY"] = "test-anon"
os.environ["SUPABASE_SERVICE_ROLE_KEY"] = "test-service-role"
os.environ["AI_MOCK_MODE"] = "true"
os.environ["GEMINI_API_KEY"] = ""
os.environ["RATE_LIMIT_ENABLED"] = "true"
os.environ["ALLOW_INLINE_BACKGROUND_FALLBACK"] = "true"

import pytest
from fastapi.testclient import TestClient

from app.core.rate_limit import rate_limiter
from app.database import supabase_client as sb_mod
from app.utils.vectors import cosine_similarity
from main import app


@dataclass
class FakeResponse:
    data: Any


class FakeQuery:
    def __init__(self, client: "FakeSupabaseClient", table: str):
        self.client = client
        self.table = table
        self._op = "select"
        self._payload: Any = None
        self._filters: list[tuple[str, str, Any]] = []
        self._order_col: Optional[str] = None
        self._order_desc = False
        self._limit: Optional[int] = None
        self._select_cols: Optional[list[str]] = None

    def select(self, cols: str = "*"):
        self._op = "select"
        if cols and cols.strip() != "*":
            self._select_cols = [c.strip() for c in cols.split(",")]
        return self

    def insert(self, payload: Any):
        self._op = "insert"
        self._payload = payload
        return self

    def update(self, payload: dict):
        self._op = "update"
        self._payload = payload
        return self

    def delete(self):
        self._op = "delete"
        return self

    def eq(self, col: str, val: Any):
        self._filters.append(("eq", col, val))
        return self

    def neq(self, col: str, val: Any):
        self._filters.append(("neq", col, val))
        return self

    def in_(self, col: str, vals: list):
        self._filters.append(("in", col, set(vals)))
        return self

    def order(self, col: str, desc: bool = False):
        self._order_col = col
        self._order_desc = desc
        return self

    def limit(self, n: int):
        self._limit = n
        return self

    def _matches(self, row: dict) -> bool:
        for op, col, val in self._filters:
            rv = row.get(col)
            if op == "eq" and rv != val:
                return False
            if op == "neq" and rv == val:
                return False
            if op == "in" and rv not in val:
                return False
        return True

    def execute(self) -> FakeResponse:
        with self.client._lock:
            table_rows = self.client._tables.setdefault(self.table, [])
            now = datetime.now(timezone.utc).isoformat()

            if self._op == "insert":
                items = self._payload if isinstance(self._payload, list) else [self._payload]
                inserted = []
                for raw in items:
                    row = copy.deepcopy(raw)
                    row.setdefault("id", str(uuid.uuid4()))
                    row.setdefault("created_at", now)
                    row.setdefault("updated_at", now)
                    if self.table == "enrollments":
                        row.setdefault("enrolled_at", now)
                    if self.table == "quiz_attempts":
                        row.setdefault("submitted_at", now)
                    table_rows.append(row)
                    inserted.append(copy.deepcopy(row))
                return FakeResponse(inserted)

            matched = [r for r in table_rows if self._matches(r)]

            if self._op == "update":
                updated = []
                for r in matched:
                    r.update(copy.deepcopy(self._payload))
                    r["updated_at"] = now
                    updated.append(copy.deepcopy(r))
                return FakeResponse(updated)

            if self._op == "delete":
                deleted = [copy.deepcopy(r) for r in matched]
                ids = {r["id"] for r in matched}
                self.client._tables[self.table] = [r for r in table_rows if r["id"] not in ids]
                # Cascade deletes for core relations
                if self.table == "courses":
                    for sub in ("modules", "lessons", "enrollments", "lesson_progress", "documents", "document_chunks", "quizzes", "quiz_attempts", "chat_sessions"):
                        self.client._tables[sub] = [x for x in self.client._tables.get(sub, []) if x.get("course_id") not in ids]
                elif self.table == "modules":
                    self.client._tables["lessons"] = [x for x in self.client._tables.get("lessons", []) if x.get("module_id") not in ids]
                elif self.table == "documents":
                    self.client._tables["document_chunks"] = [x for x in self.client._tables.get("document_chunks", []) if x.get("document_id") not in ids]
                elif self.table == "quizzes":
                    self.client._tables["quiz_questions"] = [x for x in self.client._tables.get("quiz_questions", []) if x.get("quiz_id") not in ids]
                    self.client._tables["quiz_attempts"] = [x for x in self.client._tables.get("quiz_attempts", []) if x.get("quiz_id") not in ids]
                elif self.table == "chat_sessions":
                    self.client._tables["chat_messages"] = [x for x in self.client._tables.get("chat_messages", []) if x.get("session_id") not in ids]
                return FakeResponse(deleted)

            # SELECT
            if self._order_col:
                matched.sort(key=lambda r: (r.get(self._order_col) is None, r.get(self._order_col)), reverse=self._order_desc)
            if self._limit is not None:
                matched = matched[: self._limit]

            if self._select_cols:
                return FakeResponse([{k: copy.deepcopy(r.get(k)) for k in self._select_cols} for r in matched])
            return FakeResponse([copy.deepcopy(r) for r in matched])


class FakeBucket:
    def __init__(self, store: dict[str, bytes], name: str):
        self._store = store
        self._name = name

    def upload(self, path: str, file: bytes, file_options: Optional[dict] = None):
        self._store[f"{self._name}/{path}"] = file
        return {"path": path}

    def download(self, path: str) -> bytes:
        key = f"{self._name}/{path}"
        if key not in self._store:
            raise FileNotFoundError(key)
        return self._store[key]

    def remove(self, paths: list[str]):
        for p in paths:
            self._store.pop(f"{self._name}/{p}", None)

    def get_public_url(self, path: str) -> str:
        return f"https://mock-test.supabase.co/storage/v1/object/public/{self._name}/{path}"


class FakeStorage:
    def __init__(self):
        self._store: dict[str, bytes] = {}

    def from_(self, bucket: str) -> FakeBucket:
        return FakeBucket(self._store, bucket)


class FakeSupabaseClient:
    def __init__(self):
        self._lock = threading.RLock()
        self._tables: dict[str, list[dict]] = {}
        self.storage = FakeStorage()

    def table(self, name: str) -> FakeQuery:
        return FakeQuery(self, name)

    def rpc(self, fn_name: str, params: dict):
        if fn_name != "match_document_chunks":
            raise ValueError(f"Unsupported RPC: {fn_name}")
        q_vec = params["p_query_embedding"]
        org_id = params["p_organization_id"]
        course_id = params["p_course_id"]
        top_k = int(params.get("p_match_count", 4))
        min_sim = float(params.get("p_min_similarity", 0.0))

        class _RPCExec:
            def __init__(self, outer):
                self.outer = outer

            def execute(self_inner):
                with self_inner.outer._lock:
                    docs = {d["id"]: d for d in self_inner.outer._tables.get("documents", [])}
                    lessons = {l["id"]: l for l in self_inner.outer._tables.get("lessons", [])}
                    scored = []
                    for c in self_inner.outer._tables.get("document_chunks", []):
                        if c.get("organization_id") != org_id or c.get("course_id") != course_id:
                            continue
                        doc = docs.get(c.get("document_id"))
                        if not doc or doc.get("status") != "completed":
                            continue
                        emb = c.get("embedding")
                        if not emb:
                            continue
                        sim = cosine_similarity(q_vec, emb)
                        if sim < min_sim:
                            continue
                        lesson = lessons.get(c.get("lesson_id"))
                        scored.append(
                            {
                                "chunk_id": c["id"],
                                "document_id": c["document_id"],
                                "filename": doc["original_filename"],
                                "course_id": c["course_id"],
                                "module_id": c.get("module_id"),
                                "lesson_id": c.get("lesson_id"),
                                "lesson_title": lesson["title"] if lesson else None,
                                "chunk_index": c["chunk_index"],
                                "content": c["content"],
                                "similarity": sim,
                            }
                        )
                    scored.sort(key=lambda x: x["similarity"], reverse=True)
                    return FakeResponse(scored[:top_k])

        return _RPCExec(self)


@pytest.fixture(scope="session")
def fake_sb():
    client = FakeSupabaseClient()
    sb_mod._supabase_client = client
    yield client
    sb_mod._supabase_client = None


@pytest.fixture(autouse=True)
def reset_state(fake_sb):
    rate_limiter.reset_local()
    sb_mod._supabase_client = fake_sb
    yield


@pytest.fixture
def client(fake_sb):
    with TestClient(app) as c:
        yield c


def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def register_user(
    client: TestClient,
    email: str,
    password: str,
    full_name: str,
    role: str,
    org_name: str | None = None,
    org_slug: str | None = None,
):
    payload: dict[str, Any] = {
        "email": email,
        "password": password,
        "full_name": full_name,
        "role": role,
    }
    if org_name:
        payload["organization_name"] = org_name
    if org_slug:
        payload["organization_slug"] = org_slug
    res = client.post("/api/v1/auth/register", json=payload)
    assert res.status_code == 201, res.text
    return res.json()
