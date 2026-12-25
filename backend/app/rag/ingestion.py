"""Organization-scoped resume chunking and pgvector ingestion service."""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from app.core.config import Settings, get_settings
from app.rag.chunker import StructureAwareResumeChunker, clean_resume_text
from app.rag.embeddings import EmbeddingError, GeminiEmbeddingProvider, format_pgvector
from app.schemas.rag import RagIndexResponse

logger = logging.getLogger(__name__)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


PGVECTOR_DIMENSIONS = 768


def _extract_candidate_skills(candidate: dict[str, Any] | None) -> list[str]:
    if not candidate:
        return []
    raw_skills = candidate.get("skills")
    if not isinstance(raw_skills, list):
        return []
    extracted: list[str] = []
    for item in raw_skills:
        if isinstance(item, dict):
            val = str(item.get("name") or item.get("skill") or "").strip()
        else:
            val = str(item or "").strip()
        if val:
            extracted.append(val)
    return extracted[:50]


class ResumeRagIngestionService:
    """Indexes resume text into `public.resume_chunks` and maintains `resumes` RAG status."""

    def __init__(
        self,
        supabase: Any,
        settings: Settings | None = None,
        *,
        embedding_provider: Any = None,
        chunker: StructureAwareResumeChunker | None = None,
    ) -> None:
        self.supabase = supabase
        self.settings = settings or get_settings()
        self.embedding_provider = embedding_provider or GeminiEmbeddingProvider(self.settings)
        chunk_size = int(getattr(self.settings, "rag_chunk_size", 1000))
        chunk_overlap = int(getattr(self.settings, "rag_chunk_overlap", 150))
        self.chunker = chunker or StructureAwareResumeChunker(
            chunk_size=chunk_size,
            overlap=chunk_overlap,
        )

    @property
    def _model_name(self) -> str:
        return str(getattr(self.embedding_provider, "model_name", "gemini-embedding-001"))

    @property
    def _dimensions(self) -> int:
        return int(getattr(self.embedding_provider, "dimensions", 768))

    async def _fetch_resume(self, organization_id: UUID, resume_id: UUID) -> dict[str, Any]:
        rows = await self.supabase.select(
            "resumes",
            select=(
                "id,organization_id,candidate_id,file_name,raw_text,extracted_json,"
                "rag_status,rag_chunk_count,rag_indexed_at,rag_embedding_model,"
                "rag_embedding_dimensions,rag_error"
            ),
            filters={
                "id": f"eq.{resume_id}",
                "organization_id": f"eq.{organization_id}",
            },
            limit=1,
            use_service_role=True,
        )
        if not rows:
            raise LookupError("Resume not found in active organization.")
        return rows[0]

    async def _fetch_candidate(
        self,
        organization_id: UUID,
        candidate_id: UUID | str | None,
    ) -> dict[str, Any] | None:
        if not candidate_id:
            return None
        rows = await self.supabase.select(
            "candidates",
            select="id,organization_id,full_name,current_title,skills",
            filters={
                "id": f"eq.{candidate_id}",
                "organization_id": f"eq.{organization_id}",
            },
            limit=1,
            use_service_role=True,
        )
        return rows[0] if rows else None

    async def _mark_resume_status(
        self,
        organization_id: UUID,
        resume_id: UUID,
        payload: dict[str, Any],
    ) -> None:
        await self.supabase.update(
            "resumes",
            filters={
                "id": f"eq.{resume_id}",
                "organization_id": f"eq.{organization_id}",
            },
            payload=payload,
            returning=False,
            use_service_role=True,
        )

    async def delete_resume_chunks(self, organization_id: UUID, resume_id: UUID) -> int:
        """Delete all stored chunks for a resume strictly within `organization_id`."""
        deleted = await self.supabase.delete(
            "resume_chunks",
            filters={
                "organization_id": f"eq.{organization_id}",
                "resume_id": f"eq.{resume_id}",
            },
            returning=True,
            use_service_role=True,
        )
        return len(deleted) if isinstance(deleted, list) else 0

    async def index_resume(
        self,
        organization_id: UUID,
        resume_id: UUID,
        *,
        extracted_text: str | None = None,
        candidate_id: UUID | None = None,
        force: bool = False,
    ) -> RagIndexResponse:
        """Chunk, embed, replace stale chunks, and record RAG status for one resume."""
        resume = await self._fetch_resume(organization_id, resume_id)
        resolved_candidate_id = candidate_id or (
            UUID(str(resume["candidate_id"])) if resume.get("candidate_id") else None
        )

        # Skip already-indexed resumes on non-forced batch runs when model/dims match
        if (
            not force
            and extracted_text is None
            and resume.get("rag_status") == "indexed"
            and resume.get("rag_embedding_model") == self._model_name
            and resume.get("rag_embedding_dimensions") == self._dimensions
            and int(resume.get("rag_chunk_count") or 0) > 0
        ):
            return RagIndexResponse(
                resume_id=resume_id,
                candidate_id=resolved_candidate_id,
                rag_status="indexed",
                chunk_count=int(resume.get("rag_chunk_count") or 0),
                embedding_model=self._model_name,
                embedding_dimensions=self._dimensions,
                indexed_at=resume.get("rag_indexed_at"),
                skipped=True,
            )

        if self._dimensions != PGVECTOR_DIMENSIONS:
            err_msg = (
                f"Configured embedding dimensions ({self._dimensions}) do not match "
                f"pgvector column vector({PGVECTOR_DIMENSIONS})."
            )
            await self._mark_resume_status(
                organization_id,
                resume_id,
                {"rag_status": "failed", "rag_error": err_msg},
            )
            return RagIndexResponse(
                resume_id=resume_id,
                candidate_id=resolved_candidate_id,
                rag_status="failed",
                chunk_count=0,
                embedding_model=self._model_name,
                embedding_dimensions=self._dimensions,
                indexed_at=None,
                error=err_msg,
            )

        raw_source = extracted_text if extracted_text is not None else (resume.get("raw_text") or "")
        cleaned_text = clean_resume_text(str(raw_source))

        if not cleaned_text:
            err_msg = "Resume has no extracted text available for indexing."
            await self._mark_resume_status(
                organization_id,
                resume_id,
                {
                    "rag_status": "failed",
                    "rag_chunk_count": 0,
                    "rag_error": err_msg,
                },
            )
            return RagIndexResponse(
                resume_id=resume_id,
                candidate_id=resolved_candidate_id,
                rag_status="failed",
                chunk_count=0,
                embedding_model=self._model_name,
                embedding_dimensions=self._dimensions,
                indexed_at=None,
                error=err_msg,
            )

        chunks = self.chunker.chunk(cleaned_text)
        if not chunks:
            err_msg = "Resume text produced zero searchable chunks."
            await self._mark_resume_status(
                organization_id,
                resume_id,
                {
                    "rag_status": "failed",
                    "rag_chunk_count": 0,
                    "rag_error": err_msg,
                },
            )
            return RagIndexResponse(
                resume_id=resume_id,
                candidate_id=resolved_candidate_id,
                rag_status="failed",
                chunk_count=0,
                embedding_model=self._model_name,
                embedding_dimensions=self._dimensions,
                indexed_at=None,
                error=err_msg,
            )

        await self._mark_resume_status(
            organization_id,
            resume_id,
            {"rag_status": "indexing", "rag_error": None},
        )

        try:
            vectors = await self.embedding_provider.embed_documents([c.content for c in chunks])
        except EmbeddingError as exc:
            await self._mark_resume_status(
                organization_id,
                resume_id,
                {
                    "rag_status": "failed",
                    "rag_chunk_count": 0,
                    "rag_error": exc.message,
                },
            )
            return RagIndexResponse(
                resume_id=resume_id,
                candidate_id=resolved_candidate_id,
                rag_status="failed",
                chunk_count=0,
                embedding_model=self._model_name,
                embedding_dimensions=self._dimensions,
                indexed_at=None,
                error=exc.message,
            )
        except Exception as exc:
            err_msg = f"Unexpected embedding error ({type(exc).__name__})."
            logger.warning("RAG ingestion failed for resume %s: %s", resume_id, type(exc).__name__)
            await self._mark_resume_status(
                organization_id,
                resume_id,
                {
                    "rag_status": "failed",
                    "rag_chunk_count": 0,
                    "rag_error": err_msg,
                },
            )
            return RagIndexResponse(
                resume_id=resume_id,
                candidate_id=resolved_candidate_id,
                rag_status="failed",
                chunk_count=0,
                embedding_model=self._model_name,
                embedding_dimensions=self._dimensions,
                indexed_at=None,
                error=err_msg,
            )

        candidate = await self._fetch_candidate(organization_id, resolved_candidate_id)
        candidate_name = candidate.get("full_name") if candidate else None
        candidate_title = candidate.get("current_title") if candidate else None
        skills = _extract_candidate_skills(candidate)
        file_name = resume.get("file_name")

        rows_to_insert: list[dict[str, Any]] = []
        for chunk, vector in zip(chunks, vectors):
            metadata = {
                **chunk.metadata,
                "candidate_name": candidate_name,
                "candidate_title": candidate_title,
                "skills": skills,
                "file_name": file_name,
            }
            rows_to_insert.append(
                {
                    "organization_id": str(organization_id),
                    "resume_id": str(resume_id),
                    "candidate_id": str(resolved_candidate_id) if resolved_candidate_id else None,
                    "chunk_index": chunk.chunk_index,
                    "content": chunk.content,
                    "embedding": format_pgvector(vector),
                    "metadata": metadata,
                    "embedding_model": self._model_name,
                    "embedding_dimensions": self._dimensions,
                    "token_count": int(chunk.metadata.get("token_estimate") or 0),
                    "content_hash": str(chunk.metadata.get("content_hash") or ""),
                }
            )

        # Upsert before pruning trailing stale chunks so a write error never wipes the live index
        try:
            await self.supabase.upsert(
                "resume_chunks",
                rows_to_insert,
                on_conflict="resume_id,chunk_index",
                returning=False,
                use_service_role=True,
            )
        except Exception as exc:
            err_msg = f"Failed to persist resume chunks ({type(exc).__name__})."
            logger.warning("RAG chunk upsert failed for resume %s: %s", resume_id, type(exc).__name__)
            await self._mark_resume_status(
                organization_id,
                resume_id,
                {
                    "rag_status": "failed",
                    "rag_error": err_msg,
                },
            )
            return RagIndexResponse(
                resume_id=resume_id,
                candidate_id=resolved_candidate_id,
                rag_status="failed",
                chunk_count=0,
                embedding_model=self._model_name,
                embedding_dimensions=self._dimensions,
                indexed_at=None,
                error=err_msg,
            )

        try:
            await self.supabase.delete(
                "resume_chunks",
                filters={
                    "organization_id": f"eq.{organization_id}",
                    "resume_id": f"eq.{resume_id}",
                    "chunk_index": f"gte.{len(rows_to_insert)}",
                },
                returning=False,
                use_service_role=True,
            )
        except Exception as exc:
            logger.warning("Trailing stale chunk prune failed for resume %s: %s", resume_id, type(exc).__name__)

        indexed_at = _utc_now_iso()
        await self._mark_resume_status(
            organization_id,
            resume_id,
            {
                "rag_status": "indexed",
                "rag_chunk_count": len(rows_to_insert),
                "rag_indexed_at": indexed_at,
                "rag_embedding_model": self._model_name,
                "rag_embedding_dimensions": self._dimensions,
                "rag_error": None,
            },
        )
        return RagIndexResponse(
            resume_id=resume_id,
            candidate_id=resolved_candidate_id,
            rag_status="indexed",
            chunk_count=len(rows_to_insert),
            embedding_model=self._model_name,
            embedding_dimensions=self._dimensions,
            indexed_at=indexed_at,
            skipped=False,
        )
