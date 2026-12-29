import json
import logging
import re
import time
from dataclasses import dataclass, field
from typing import Any, List, Optional

from app.ai.prompts import QUIZ_GENERATION_SYSTEM_PROMPT, RAG_CHAT_SYSTEM_PROMPT
from app.core.config import settings

logger = logging.getLogger(__name__)


@dataclass
class GeneratedQuestion:
    question_text: str
    options: list[str]
    correct_answer: str
    explanation: str
    topic: str
    difficulty: str


@dataclass
class QuizGenerationResult:
    questions: list[GeneratedQuestion]
    provider: str  # "gemini" | "mock"
    model: str
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


@dataclass
class ChatGenerationResult:
    answer: str
    provider: str  # "gemini" | "mock"
    model: str
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    metadata: dict[str, Any] = field(default_factory=dict)


def _strip_code_fences(raw: str) -> str:
    cleaned = raw.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    return cleaned.strip()


def validate_quiz_json(raw_json: str, expected_topic: str, default_difficulty: str) -> list[GeneratedQuestion]:
    text = _strip_code_fences(raw_json)
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError as exc:
        # Attempt to extract outer JSON object
        match = re.search(r"\{.*\}", text, flags=re.DOTALL)
        if not match:
            raise ValueError(f"AI returned invalid JSON: {exc}") from exc
        parsed = json.loads(match.group(0))

    items = parsed.get("questions") if isinstance(parsed, dict) else parsed
    if not isinstance(items, list) or not items:
        raise ValueError("AI quiz response did not contain a non-empty 'questions' list")

    validated: list[GeneratedQuestion] = []
    for idx, item in enumerate(items):
        if not isinstance(item, dict):
            continue
        q_text = str(item.get("question_text") or item.get("question") or "").strip()
        options = [str(o).strip() for o in (item.get("options") or []) if str(o).strip()]
        correct = str(item.get("correct_answer") or "").strip()
        explanation = str(item.get("explanation") or "Grounded in the lesson material.").strip()
        topic = str(item.get("topic") or expected_topic or "General").strip()
        difficulty = str(item.get("difficulty") or default_difficulty or "Medium").strip()
        if difficulty not in {"Easy", "Medium", "Hard"}:
            difficulty = default_difficulty if default_difficulty in {"Easy", "Medium", "Hard"} else "Medium"

        if not q_text or len(options) != 4:
            logger.warning("Skipping malformed AI question at index %d", idx)
            continue
        # Ensure unique options and correct_answer membership
        if len(set(options)) < 4:
            continue
        if correct not in options:
            # Handle letter answers like "A", "B", "C", "D"
            letter_map = {"a": 0, "b": 1, "c": 2, "d": 3}
            if correct.lower() in letter_map:
                correct = options[letter_map[correct.lower()]]
            else:
                correct = options[0]

        validated.append(
            GeneratedQuestion(
                question_text=q_text,
                options=options,
                correct_answer=correct,
                explanation=explanation,
                topic=topic,
                difficulty=difficulty,
            )
        )

    if not validated:
        raise ValueError("No valid 4-option MCQs could be parsed from the AI response")
    return validated


def _extract_sentences(text: str) -> list[str]:
    clean = re.sub(r"\s+", " ", text or "").strip()
    if not clean:
        return []
    parts = re.split(r"(?<=[.!?])\s+", clean)
    return [p.strip() for p in parts if len(p.strip()) >= 25]


def _mock_generate_quiz(
    source_text: str,
    topic: str,
    difficulty: str,
    num_questions: int,
    focus_topics: Optional[list[str]] = None,
) -> QuizGenerationResult:
    """
    Deterministic mock quiz generator used when GEMINI_API_KEY is absent.
    Constructs grounded MCQs directly from the provided lesson text so the
    entire end-to-end quiz workflow works cleanly and transparently.
    """
    topics = [t.strip() for t in (focus_topics or []) if t.strip()]
    if not topics:
        topics = [topic.strip() or "Core Concepts"]

    sentences = _extract_sentences(source_text)
    if not sentences:
        sentences = [
            f"{topics[0]} is a foundational concept covered in this course module.",
            f"Applying {topics[0]} correctly improves problem-solving clarity and maintainability.",
            f"Reviewing examples of {topics[0]} reinforces long-term mastery and recall.",
        ]

    distractor_pool = [
        "It bypasses all validation and executes randomly without predictable state.",
        "It is only applicable to hardware assembly instructions and never high-level systems.",
        "It permanently deletes course data and prevents further iteration.",
        "It replaces all structured workflows with unindexed manual lookups.",
        "It disables error handling and ignores input constraints entirely.",
        "It guarantees zero complexity regardless of data size or architecture.",
    ]

    questions: list[GeneratedQuestion] = []
    for i in range(num_questions):
        q_topic = topics[i % len(topics)]
        sentence = sentences[i % len(sentences)]
        snippet = sentence[:180].rstrip(".,;:")
        if len(sentence) > 180:
            snippet += "..."

        correct = snippet if len(snippet) > 15 else f"Understanding {q_topic} helps apply the lesson accurately."
        d1 = distractor_pool[(i * 2) % len(distractor_pool)]
        d2 = distractor_pool[(i * 2 + 1) % len(distractor_pool)]
        d3 = distractor_pool[(i * 2 + 2) % len(distractor_pool)]
        options = [correct, d1, d2, d3]
        # Rotate answer position deterministically so correct isn't always option 0
        shift = i % 4
        rotated = options[shift:] + options[:shift]

        questions.append(
            GeneratedQuestion(
                question_text=f"[Mock AI] Based on the lesson material about {q_topic}, which statement is accurate? (Q{i + 1})",
                options=rotated,
                correct_answer=correct,
                explanation=(
                    f"[Mock AI Explanation] This answer is taken directly from the provided lesson context on '{q_topic}': \"{snippet}\"."
                ),
                topic=q_topic,
                difficulty=difficulty,
            )
        )

    return QuizGenerationResult(
        questions=questions,
        provider="mock",
        model="mock-quiz-generator-v1",
        prompt_tokens=max(10, len(source_text.split())),
        completion_tokens=num_questions * 65,
        total_tokens=max(10, len(source_text.split())) + num_questions * 65,
    )


def _mock_generate_rag_answer(question: str, context_chunks: list[dict[str, Any]]) -> ChatGenerationResult:
    """Deterministic grounded mock RAG responder when GEMINI_API_KEY is absent."""
    if not context_chunks:
        answer = (
            "[Mock AI Mode — GEMINI_API_KEY not configured]\n\n"
            "I could not find relevant information in this course's uploaded materials to answer your question: "
            f"\"{question}\".\n\n"
            "Please try rephrasing using terms from your lessons, or ask your instructor to upload additional notes or transcripts."
        )
        return ChatGenerationResult(
            answer=answer,
            provider="mock",
            model="mock-rag-assistant-v1",
            prompt_tokens=max(5, len(question.split())),
            completion_tokens=len(answer.split()),
            total_tokens=max(5, len(question.split())) + len(answer.split()),
        )

    # Check whole-word topical overlap (excluding common stopwords) to avoid fabricating answers
    from app.ai.embeddings import STOPWORDS

    q_words = {w for w in re.findall(r"[a-z0-9]{3,}", question.lower()) if w not in STOPWORDS}
    top_score = float(context_chunks[0].get("score", 0.0))
    context_words = set(re.findall(r"[a-z0-9]{3,}", " ".join(c["content"].lower() for c in context_chunks)))
    overlap = q_words & context_words

    if not overlap or top_score < 0.05:
        answer = (
            "[Mock AI Mode — GEMINI_API_KEY not configured]\n\n"
            "The uploaded course materials do not appear to contain sufficient information about "
            f"\"{question}\". I cannot answer this reliably without risking fabricated details.\n\n"
            "Try asking about topics covered in the enrolled lessons or ask your instructor to upload relevant materials."
        )
    else:
        bullet_lines = []
        for idx, chunk in enumerate(context_chunks[:3], start=1):
            excerpt = re.sub(r"\s+", " ", chunk["content"]).strip()
            if len(excerpt) > 260:
                excerpt = excerpt[:260].rsplit(" ", 1)[0] + "..."
            label = chunk.get("lesson_title") or chunk.get("filename") or f"Source {idx}"
            bullet_lines.append(f"- **{label}** [Source {idx}]: {excerpt}")
        answer = (
            "[Mock AI Mode — GEMINI_API_KEY not configured]\n\n"
            f"Based on your course materials, here is what relates to **\"{question}\"**:\n\n"
            + "\n".join(bullet_lines)
            + "\n\nReview the cited lesson excerpts above for full context."
        )

    prompt_toks = len(question.split()) + sum(len(c["content"].split()) for c in context_chunks)
    comp_toks = len(answer.split())
    return ChatGenerationResult(
        answer=answer,
        provider="mock",
        model="mock-rag-assistant-v1",
        prompt_tokens=prompt_toks,
        completion_tokens=comp_toks,
        total_tokens=prompt_toks + comp_toks,
    )


def _call_gemini_with_retry(prompt: str, system_instruction: str, json_mode: bool = False, max_retries: int = 2):
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=settings.GEMINI_API_KEY)
    config_kwargs: dict[str, Any] = {
        "system_instruction": system_instruction,
        "temperature": 0.3 if json_mode else 0.4,
    }
    if json_mode:
        config_kwargs["response_mime_type"] = "application/json"

    last_exc: Optional[Exception] = None
    for attempt in range(max_retries + 1):
        try:
            response = client.models.generate_content(
                model=settings.GEMINI_CHAT_MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(**config_kwargs),
            )
            usage = getattr(response, "usage_metadata", None)
            p_tok = int(getattr(usage, "prompt_token_count", 0) or 0)
            c_tok = int(getattr(usage, "candidates_token_count", 0) or 0)
            t_tok = int(getattr(usage, "total_token_count", p_tok + c_tok) or (p_tok + c_tok))
            return response.text or "", p_tok, c_tok, t_tok
        except Exception as exc:
            last_exc = exc
            err_str = str(exc).lower()
            is_retryable = "429" in err_str or "rate" in err_str or "timeout" in err_str or "503" in err_str
            if attempt < max_retries and is_retryable:
                time.sleep(1.2 * (attempt + 1))
                continue
            break
    raise RuntimeError(f"Gemini API call failed: {last_exc}") from last_exc


def generate_quiz(
    source_text: str,
    topic: str,
    difficulty: str,
    num_questions: int,
    focus_topics: Optional[list[str]] = None,
) -> QuizGenerationResult:
    if settings.use_mock_ai:
        return _mock_generate_quiz(source_text, topic, difficulty, num_questions, focus_topics)

    topics_str = ", ".join(focus_topics) if focus_topics else (topic or "General")
    user_prompt = (
        f"Generate exactly {num_questions} multiple-choice questions at '{difficulty}' difficulty.\n"
        f"Focus topic(s): {topics_str}\n\n"
        f"Course Material:\n\"\"\"\n{source_text[:12000]}\n\"\"\""
    )

    raw_text, p_tok, c_tok, t_tok = _call_gemini_with_retry(
        prompt=user_prompt,
        system_instruction=QUIZ_GENERATION_SYSTEM_PROMPT,
        json_mode=True,
    )
    questions = validate_quiz_json(raw_text, expected_topic=topics_str, default_difficulty=difficulty)
    return QuizGenerationResult(
        questions=questions[:num_questions],
        provider="gemini",
        model=settings.GEMINI_CHAT_MODEL,
        prompt_tokens=p_tok,
        completion_tokens=c_tok,
        total_tokens=t_tok,
    )


def generate_rag_answer(
    question: str,
    context_chunks: list[dict[str, Any]],
    conversation_history: Optional[list[dict[str, str]]] = None,
) -> ChatGenerationResult:
    if settings.use_mock_ai:
        return _mock_generate_rag_answer(question, context_chunks)

    if not context_chunks:
        return ChatGenerationResult(
            answer=(
                "I could not find sufficient context in the uploaded course materials to answer your question accurately. "
                "Please ask about topics covered in your lessons or contact your instructor for additional resources."
            ),
            provider="gemini",
            model=settings.GEMINI_CHAT_MODEL,
            prompt_tokens=len(question.split()),
            completion_tokens=30,
            total_tokens=len(question.split()) + 30,
        )

    context_blocks = []
    for idx, c in enumerate(context_chunks, start=1):
        label = c.get("lesson_title") or c.get("filename") or f"Material {idx}"
        context_blocks.append(f"[Source {idx} | {label}]\n{c['content']}")
    context_str = "\n\n".join(context_blocks)

    history_str = ""
    if conversation_history:
        recent = conversation_history[-6:]
        history_str = "\n".join(f"{m['role'].upper()}: {m['content']}" for m in recent) + "\n\n"

    prompt = (
        f"Course Context Excerpts:\n{context_str}\n\n"
        f"{history_str}"
        f"STUDENT QUESTION: {question}\n\n"
        "Answer clearly and cite relevant sources using [Source N] notation."
    )
    answer, p_tok, c_tok, t_tok = _call_gemini_with_retry(
        prompt=prompt,
        system_instruction=RAG_CHAT_SYSTEM_PROMPT,
        json_mode=False,
    )
    return ChatGenerationResult(
        answer=answer.strip(),
        provider="gemini",
        model=settings.GEMINI_CHAT_MODEL,
        prompt_tokens=p_tok,
        completion_tokens=c_tok,
        total_tokens=t_tok,
    )
