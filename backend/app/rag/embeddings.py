"""Gemini 768-dimension embedding provider with batching, L2 normalization, and safe errors."""

from __future__ import annotations

import asyncio
import logging
import math
from typing import Any

from google import genai
from google.genai import types

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)

DEFAULT_EMBEDDING_MODEL = "gemini-embedding-001"
DEFAULT_EMBEDDING_DIMENSIONS = 768
EMBED_BATCH_SIZE = 32


class EmbeddingError(Exception):
    """Typed, secret-safe error raised during embedding generation."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def l2_normalize(vector: list[float]) -> list[float]:
    """L2-normalize a vector (returns unchanged zero vector when norm is 0)."""
    norm_sq = sum(float(v) * float(v) for v in vector)
    if norm_sq <= 0.0:
        return [0.0 for _ in vector]
    norm = math.sqrt(norm_sq)
    return [float(v) / norm for v in vector]


def format_pgvector(vector: list[float]) -> str:
    """Serialize a float embedding into pgvector literal string '[0.1,0.2,...]'."""
    return "[" + ",".join(f"{float(v):.8f}" for v in vector) + "]"


def _sanitize_error_detail(message: str, api_key: str) -> str:
    safe = message
    if api_key and api_key in safe:
        safe = safe.replace(api_key, "[REDACTED]")
    return safe


class GeminiEmbeddingProvider:
    """Generates normalized 768-dim embeddings via google-genai `gemini-embedding-001`."""

    def __init__(
        self,
        settings: Settings | None = None,
        *,
        client: Any = None,
        batch_size: int = EMBED_BATCH_SIZE,
    ) -> None:
        self.settings = settings or get_settings()
        self._client = client
        self._batch_size = max(1, min(batch_size, 100))

    @property
    def model_name(self) -> str:
        raw = getattr(self.settings, "gemini_embedding_model", "") or DEFAULT_EMBEDDING_MODEL
        return str(raw).strip() or DEFAULT_EMBEDDING_MODEL

    @property
    def dimensions(self) -> int:
        raw = getattr(self.settings, "gemini_embedding_dimensions", DEFAULT_EMBEDDING_DIMENSIONS)
        try:
            dims = int(raw)
        except (TypeError, ValueError):
            dims = DEFAULT_EMBEDDING_DIMENSIONS
        return dims if dims > 0 else DEFAULT_EMBEDDING_DIMENSIONS

    def _get_client(self) -> Any:
        if self._client is not None:
            return self._client
        if not self.settings.is_gemini_configured:
            raise EmbeddingError(
                "gemini_not_configured",
                "GEMINI_API_KEY is not configured for vector embeddings.",
            )
        self._client = genai.Client(api_key=self.settings.gemini_api_key)
        return self._client

    def _validate_and_normalize(self, raw_values: Any) -> list[float]:
        if raw_values is None:
            raise EmbeddingError(
                "embedding_invalid_response",
                "Embedding provider returned an empty vector.",
            )
        values = [float(v) for v in raw_values]
        if len(values) != self.dimensions:
            raise EmbeddingError(
                "embedding_dimension_mismatch",
                f"Expected {self.dimensions}-dimension embedding from {self.model_name}, "
                f"got {len(values)}.",
            )
        return l2_normalize(values)

    async def _embed_batch(self, texts: list[str], *, task_type: str) -> list[list[float]]:
        if not texts:
            return []

        client = self._get_client()
        config = types.EmbedContentConfig(
            output_dimensionality=self.dimensions,
            task_type=task_type,
        )
        timeout = float(getattr(self.settings, "gemini_timeout_seconds", 60.0))

        try:
            aio_attr = getattr(client, "aio", None)
            if aio_attr is not None and getattr(aio_attr, "models", None) is not None:
                response = await asyncio.wait_for(
                    aio_attr.models.embed_content(
                        model=self.model_name,
                        contents=texts,
                        config=config,
                    ),
                    timeout=timeout,
                )
            else:
                models_attr = getattr(client, "models", None)
                if models_attr is None or not hasattr(models_attr, "embed_content"):
                    raise EmbeddingError(
                        "gemini_client_invalid",
                        "Provided Gemini client does not expose a compatible models.embed_content interface.",
                    )
                response = await asyncio.wait_for(
                    asyncio.to_thread(
                        models_attr.embed_content,
                        model=self.model_name,
                        contents=texts,
                        config=config,
                    ),
                    timeout=timeout,
                )
        except EmbeddingError:
            raise
        except asyncio.TimeoutError as exc:
            logger.warning("Gemini embedding request timed out (model=%s)", self.model_name)
            raise EmbeddingError(
                "gemini_timeout",
                "Embedding request timed out. Please try again.",
            ) from exc
        except Exception as exc:
            safe_type = type(exc).__name__
            logger.warning("Gemini embedding provider error: %s", safe_type)
            _ = _sanitize_error_detail(str(exc), self.settings.gemini_api_key)
            raise EmbeddingError(
                "embedding_provider_error",
                f"Embedding generation failed ({safe_type}).",
            ) from exc

        embeddings = getattr(response, "embeddings", None)
        if embeddings is None:
            single = getattr(response, "embedding", None)
            embeddings = [single] if single is not None else []

        if len(embeddings) != len(texts):
            raise EmbeddingError(
                "embedding_count_mismatch",
                f"Expected {len(texts)} embeddings from {self.model_name}, got {len(embeddings)}.",
            )

        return [self._validate_and_normalize(getattr(item, "values", None)) for item in embeddings]

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        """Embed a batch of resume chunks using RETRIEVAL_DOCUMENT task type."""
        if not texts:
            return []
        results: list[list[float]] = []
        for start in range(0, len(texts), self._batch_size):
            batch = texts[start : start + self._batch_size]
            results.extend(await self._embed_batch(batch, task_type="RETRIEVAL_DOCUMENT"))
        return results

    async def embed_query(self, text: str) -> list[float]:
        """Embed a search query using RETRIEVAL_QUERY task type."""
        cleaned = (text or "").strip()
        if not cleaned:
            raise EmbeddingError("empty_query_text", "Query text cannot be empty.")
        vectors = await self._embed_batch([cleaned], task_type="RETRIEVAL_QUERY")
        return vectors[0]
