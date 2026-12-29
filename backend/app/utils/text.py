from io import BytesIO
import re
from typing import List

from pypdf import PdfReader


def extract_text_from_bytes(data: bytes, file_ext: str) -> str:
    """Extract plain text from raw PDF, TXT, MD, VTT, or SRT bytes."""
    ext = file_ext.lower().lstrip(".")
    if ext == "pdf":
        reader = PdfReader(BytesIO(data))
        pages: List[str] = []
        for idx, page in enumerate(reader.pages):
            page_text = page.extract_text() or ""
            if page_text.strip():
                pages.append(f"[Page {idx + 1}]\n{page_text.strip()}")
        return "\n\n".join(pages)
    if ext in {"txt", "md", "vtt", "srt"}:
        return data.decode("utf-8", errors="replace")
    raise ValueError(f"Unsupported file format for text extraction: .{ext}")


def clean_text(raw: str) -> str:
    """Normalize whitespace, control characters, and line endings."""
    if not raw:
        return ""
    text = raw.replace("\x00", " ").replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    lines = [line.strip() for line in text.split("\n")]
    return "\n".join(lines).strip()


def chunk_text(text: str, chunk_size: int = 800, overlap: int = 150) -> List[str]:
    """Split cleaned text into overlapping chunks respecting paragraph/sentence boundaries."""
    cleaned = clean_text(text)
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size:
        return [cleaned]

    chunks: List[str] = []
    start = 0
    text_len = len(cleaned)
    safe_overlap = min(overlap, chunk_size // 2)

    while start < text_len:
        end = min(start + chunk_size, text_len)
        if end < text_len:
            for sep in ("\n\n", "\n", ". ", "? ", "! ", " "):
                split_pos = cleaned.rfind(sep, start + chunk_size // 3, end)
                if split_pos != -1:
                    end = split_pos + len(sep)
                    break
        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= text_len:
            break
        start = max(start + 1, end - safe_overlap)

    return chunks
