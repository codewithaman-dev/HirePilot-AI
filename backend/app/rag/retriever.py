"""Organization-scoped pgvector retriever wrapping the `match_resume_chunks` RPC."""

from __future__ import annotations

import logging
import time
from typing import Any
from uuid import UUID

from app.core.config import Settings, get_settings
from app.rag.embeddings import GeminiEmbeddingProvider, format_pgvector
from app.schemas.rag import RagSearchResponse, RagSearchResultItem

logger = logging.getLogger(__name__)

MAX_EXCERPT_CHARS = 320


def build_chunk_excerpt(content: str, max_chars: int = MAX_EXCERPT_CHARS) -> str:
    """Create a clean, bounded excerpt from chunk text."""
    compact = " ".join((content or "").split()).strip()
    if len(compact) <= max_chars:
        return compact
    clipped = compact[: max_chars - 1].rstrip()
    last_space = clipped.rfind(" ")
    if last_space > max_chars // 2:
        clipped = clipped[:last_space].rstrip(" ,;:-")
    return f"{clipped}…"


class PgVectorResumeRetriever:
    """Retrieves top-K similar resume chunks strictly scoped to the caller's organization."""

    def __init__(
        self,
        supabase: Any,
        settings: Settings | None = None,
        *,
        embedding_provider: Any = None,
    ) -> None:
        self.supabase = supabase
        self.settings = settings or get_settings()
        self.embedding_provider = embedding_provider or GeminiEmbeddingProvider(self.settings)

    @property
    def _model_name(self) -> str:
        return str(getattr(self.embedding_provider, "model_name", "gemini-embedding-001"))

    @property
    def _dimensions(self) -> int:
        return int(getattr(self.embedding_provider, "dimensions", 768))

    async def search(
        self,
        organization_id: UUID,
        query: str,
        *,
        top_k: int = 8,
        min_similarity: float = 0.66,
        candidate_id: UUID | None = None,
        resume_id: UUID | None = None,
        skills: list[str] | None = None,
        extra_query_context: str | None = None,
    ) -> RagSearchResponse:
        """Embed the query and execute tenant-isolated pgvector similarity search."""
        started = time.perf_counter()
        bounded_top_k = max(1, min(int(top_k), 30))
        bounded_min_sim = max(0.0, min(float(min_similarity), 1.0))

        effective_query = (query or "").strip()
        if extra_query_context and extra_query_context.strip():
            effective_query = f"{effective_query}\n{extra_query_context.strip()[:600]}"

        query_vector = await self.embedding_provider.embed_query(effective_query)

        cleaned_skills = [str(s).strip() for s in (skills or []) if str(s or "").strip()]
        rpc_params: dict[str, Any] = {
            "p_organization_id": str(organization_id),
            "p_query_embedding": format_pgvector(query_vector),
            "p_match_count": bounded_top_k,
            "p_candidate_id": str(candidate_id) if candidate_id else None,
            "p_resume_id": str(resume_id) if resume_id else None,
            "p_min_similarity": bounded_min_sim,
            "p_skills": cleaned_skills or None,
        }

        raw_rows = await self.supabase.rpc(
            "match_resume_chunks",
            rpc_params,
            use_service_role=True,
        )
        rows = raw_rows if isinstance(raw_rows, list) else []

        results: list[RagSearchResultItem] = []
        for row in rows:
            if not isinstance(row, dict):
                continue
            # Defense-in-depth: never return a row outside the caller's organization_id
            if str(row.get("organization_id")) != str(organization_id):
                logger.error(
                    "Blocked cross-organization chunk from match_resume_chunks (expected=%s actual=%s)",
                    organization_id,
                    row.get("organization_id"),
                )
                continue

            similarity = float(row.get("similarity") or 0.0)
            if similarity < bounded_min_sim:
                continue

            row_dims = row.get("embedding_dimensions")
            if row_dims is not None and int(row_dims) != self._dimensions:
                logger.warning(
                    "Skipping chunk %s due to embedding dimension mismatch (expected=%s actual=%s)",
                    row.get("id"),
                    self._dimensions,
                    row_dims,
                )
                continue

            row_model = row.get("embedding_model")
            if row_model and str(row_model).strip() != self._model_name:
                logger.warning(
                    "Skipping chunk %s due to embedding model mismatch (expected=%s actual=%s); re-index required",
                    row.get("id"),
                    self._model_name,
                    row_model,
                )
                continue

            meta = row.get("metadata") if isinstance(row.get("metadata"), dict) else {}
            content = str(row.get("content") or "")
            raw_cand_id = row.get("candidate_id")

            results.append(
                RagSearchResultItem(
                    id=UUID(str(row["id"])),
                    organization_id=UUID(str(row["organization_id"])),
                    resume_id=UUID(str(row["resume_id"])),
                    candidate_id=UUID(str(raw_cand_id)) if raw_cand_id else None,
                    candidate_name=row.get("candidate_name") or meta.get("candidate_name"),
                    candidate_title=row.get("candidate_title") or meta.get("candidate_title"),
                    resume_file_name=row.get("resume_file_name") or meta.get("file_name"),
                    chunk_index=int(row.get("chunk_index") or 0),
                    content=content,
                    excerpt=build_chunk_excerpt(content),
                    similarity=max(-1.0, min(1.0, similarity)),
                    metadata=meta,
                    embedding_model=row.get("embedding_model") or self._model_name,
                    embedding_dimensions=int(row.get("embedding_dimensions") or self._dimensions),
                )
            )

        elapsed_ms = max(0, int(round((time.perf_counter() - started) * 1000)))
        return RagSearchResponse(
            query=query.strip(),
            results=results,
            total=len(results),
            embedding_model=self._model_name,
            embedding_dimensions=self._dimensions,
            latency_ms=elapsed_ms,
        )
