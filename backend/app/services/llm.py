"""Hosted model access. Swap providers by implementing LLMProvider."""
import logging
import math
import random
import time
from functools import lru_cache
from typing import Protocol, TypeVar

from pydantic import BaseModel

from .. import config

log = logging.getLogger("quely.llm")
T = TypeVar("T", bound=BaseModel)


class LLMError(RuntimeError):
    pass


class LLMProvider(Protocol):
    def generate(self, system: str, prompt: str, schema: type[T]) -> T: ...
    def embed(self, texts: list[str], *, is_query: bool = False) -> list[list[float]]: ...


class GeminiProvider:
    def __init__(self) -> None:
        from google import genai

        if not config.GEMINI_API_KEY:
            raise LLMError("GEMINI_API_KEY is not set")
        self.client = genai.Client(api_key=config.GEMINI_API_KEY)

    def _retry(self, call, attempts: int):
        from google.genai import errors

        for attempt in range(attempts):
            try:
                return call()
            except errors.APIError as exc:
                if exc.code not in (429, 500, 503) or attempt == attempts - 1:
                    raise LLMError(_explain(exc)) from exc
                time.sleep(min(2 ** attempt * 2, 30) + random.random())
            except Exception as exc:  # network, DNS, timeout
                if attempt == attempts - 1:
                    log.warning("Gemini call failed: %r", exc)
                    raise LLMError(
                        "Couldn't reach the AI service. Check the network connection and try again."
                    ) from exc
                time.sleep(2 + random.random())

    def generate(self, system: str, prompt: str, schema: type[T]) -> T: ...
    def embed(self, texts: list[str], *, is_query: bool = False) -> list[list[float]]: ...


class GeminiProvider:
    def __init__(self) -> None:
        from google import genai

        if not config.GEMINI_API_KEY:
            raise LLMError("GEMINI_API_KEY is not set")
        self.client = genai.Client(api_key=config.GEMINI_API_KEY)

    def _retry(self, call, attempts: int):
        from google.genai import errors

        for attempt in range(attempts):
            try:
                return call()
            except errors.APIError as exc:
                if exc.code not in (429, 500, 503) or attempt == attempts - 1:
                    if exc.code == 429:
                        raise LLMError("The model's rate limit was reached. Try again shortly.") from exc
                    detail = " ".join(str(getattr(exc, "message", None) or exc).split())[:260]
                    log.warning("Gemini request failed: %s %s", exc.code, detail)
                    hint = " Check GEMINI_API_KEY." if exc.code in (400, 401, 403) and "key" in detail.lower() else ""
                    raise LLMError(f"Gemini rejected the request ({exc.code}): {detail}{hint}") from exc
                time.sleep(min(2 ** attempt * 2, 30) + random.random())

    def generate(self, system: str, prompt: str, schema: type[T]) -> T:
        from google.genai import types

        response = self._retry(
            lambda: self.client.models.generate_content(
                model=config.LLM_MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    system_instruction=system,
                    response_mime_type="application/json",
                    response_schema=schema,
                    temperature=0.1,
                ),
            ),
            attempts=3,
        )
        try:
            return schema.model_validate_json(response.text or "")
        except ValueError as exc:
            raise LLMError("The AI returned an answer Quely couldn't read. Please ask again, or try a narrower question.") from exc

    def embed(self, texts: list[str], *, is_query: bool = False) -> list[list[float]]:
        from google.genai import types

        task = "RETRIEVAL_QUERY" if is_query else "RETRIEVAL_DOCUMENT"
        vectors: list[list[float]] = []
        for start in range(0, len(texts), 20):
            batch = texts[start:start + 20]
            response = self._retry(
                lambda: self.client.models.embed_content(
                    model=config.EMBEDDING_MODEL,
                    contents=batch,
                    config=types.EmbedContentConfig(
                        task_type=task, output_dimensionality=config.EMBEDDING_DIM
                    ),
                ),
                # Ingestion runs in the background, so it can wait out rate limits.
                attempts=3 if is_query else 6,
            )
            vectors.extend(_normalise(e.values) for e in response.embeddings)
        return vectors


def _explain(exc) -> str:
    code = exc.code
    detail = " ".join(str(getattr(exc, "message", None) or exc).split())[:260]
    low = detail.lower()
    log.warning("Gemini request failed: %s %s", code, detail)
    if "location is not supported" in low:
        return "The AI service isn't available from this server's region. Redeploy the service in a supported region (e.g. Oregon)."
    if code == 429 or "quota" in low:
        return "The AI usage limit was reached (free-tier quota). Wait a minute and try again, or try again tomorrow."
    if "token" in low and ("exceed" in low or "limit" in low or "too long" in low):
        return "The question and documents are too large for the model's token limit. Ask a narrower question or use smaller documents."
    if code in (401, 403) or "api key" in low or "api_key" in low:
        return "The AI service rejected the API key. Check GEMINI_API_KEY in the server settings."
    if code == 404:
        return "The configured AI model wasn't found. Check LLM_MODEL / EMBEDDING_MODEL in the server settings."
    if code in (500, 502, 503, 504):
        return "The AI service is overloaded right now. Please try again in a moment."
    return f"The AI service rejected the request ({code}): {detail}"


def _normalise(vector: list[float]) -> list[float]:
    length = math.sqrt(sum(v * v for v in vector)) or 1.0
    return [v / length for v in vector]


def to_pgvector(vector: list[float]) -> str:
    return "[" + ",".join(f"{v:.7f}" for v in vector) + "]"


@lru_cache(maxsize=1)
def get_provider() -> LLMProvider:
    return GeminiProvider()
