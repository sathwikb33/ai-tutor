import hashlib
import math
import re
from typing import List

from app.core.config import settings
from app.utils.vectors import normalize_vector

STOPWORDS = {
    "the", "and", "for", "that", "this", "with", "from", "your", "are", "was", "were",
    "have", "has", "had", "not", "but", "what", "when", "where", "which", "who", "how",
    "why", "can", "will", "would", "could", "should", "into", "about", "there", "their",
    "they", "them", "then", "than", "also", "more", "some", "such", "only", "very", "just",
    "been", "being", "does", "did", "done", "each", "other", "both", "many", "most", "much",
}


def deterministic_mock_embedding(text: str, dimensions: int | None = None) -> List[float]:
    """
    Create a deterministic semantic-ish hashing bag-of-words embedding.
    Produces meaningful cosine similarity for overlapping course keywords when
    Gemini API credentials are not configured in local dev/testing.
    """
    dim = dimensions or settings.EMBEDDING_DIMENSION
    vec = [0.0] * dim
    tokens = re.findall(r"[a-z0-9_]+", text.lower())
    filtered = [t for t in tokens if len(t) > 2 and t not in STOPWORDS]
    if not filtered:
        filtered = tokens or ["empty"]

    # Unigrams + bigrams for better topical matching
    features: list[tuple[str, float]] = [(t, 1.0) for t in filtered]
    for i in range(len(filtered) - 1):
        features.append((f"{filtered[i]}_{filtered[i+1]}", 0.6))

    for feat, weight in features:
        digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
        idx = int.from_bytes(digest[:4], "big") % dim
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign * weight

    return normalize_vector(vec)


def generate_embedding(text: str) -> tuple[List[float], str, int]:
    """Returns (vector, model_label, token_estimate)."""
    token_est = max(1, len(text.split()))
    if settings.use_mock_ai:
        return deterministic_mock_embedding(text), "mock-embedding-v1", token_est

    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        target = settings.EMBEDDING_DIMENSION
        response = client.models.embed_content(
            model=settings.GEMINI_EMBEDDING_MODEL,
            contents=text,
            config=types.EmbedContentConfig(output_dimensionality=target),
        )
        values = list(response.embeddings[0].values)
        if len(values) > target:
            values = values[:target]
        elif len(values) < target:
            values = values + [0.0] * (target - len(values))
        return normalize_vector(values), settings.GEMINI_EMBEDDING_MODEL, token_est
    except Exception as exc:
        raise RuntimeError(f"Gemini embedding generation failed: {exc}") from exc


def generate_embeddings_batch(texts: list[str]) -> tuple[list[List[float]], str, int]:
    vectors: list[List[float]] = []
    model_used = "mock-embedding-v1"
    total_tokens = 0
    for text in texts:
        vec, model_used, tok = generate_embedding(text)
        vectors.append(vec)
        total_tokens += tok
    return vectors, model_used, total_tokens


def cosine_score(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)
