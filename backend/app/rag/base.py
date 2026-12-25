"""Base RAG interfaces for chunking, 768-dim embeddings, retrieval, and safe resume context."""

from __future__ import annotations

from typing import Any, Protocol
from uuid import UUID

from pydantic import BaseModel, Field

from app.core.security import sanitize_untrusted_resume_text


class TextChunk(BaseModel):
    """Single chunk produced from a parsed resume document."""

    chunk_index: int
    content: str
    metadata: dict[str, Any] = Field(default_factory=dict)


class RetrievedChunk(BaseModel):
    """Vector-retrieved resume chunk with similarity score for citations."""

    id: UUID
    organization_id: UUID
    resume_id: UUID
    candidate_id: UUID | None = None
    chunk_index: int
    content: str
    similarity: float
    metadata: dict[str, Any] = Field(default_factory=dict)


class ChunkerProtocol(Protocol):
    """Interface for splitting resume text into overlapping chunks."""

    def chunk(self, text: str) -> list[TextChunk]: ...


class EmbeddingProviderProtocol(Protocol):
    """Interface for generating 768-dimension embeddings matching vector(768)."""

    async def embed_documents(self, texts: list[str]) -> list[list[float]]: ...
    async def embed_query(self, text: str) -> list[float]: ...


class ResumeRetrieverProtocol(Protocol):
    """Interface for organization-scoped pgvector similarity retrieval."""

    async def retrieve(
        self,
        *,
        organization_id: UUID,
        query_embedding: list[float],
        match_count: int = 10,
        candidate_id: UUID | None = None,
    ) -> list[RetrievedChunk]: ...


class SimpleTextChunker:
    """Deterministic character-window chunker with configurable overlap."""

    def __init__(self, chunk_size: int = 1000, overlap: int = 150) -> None:
        if chunk_size <= 0:
            raise ValueError("chunk_size must be positive")
        if overlap < 0 or overlap >= chunk_size:
            raise ValueError("overlap must be >= 0 and < chunk_size")
        self.chunk_size = chunk_size
        self.overlap = overlap

    def chunk(self, text: str) -> list[TextChunk]:
        cleaned = (text or "").strip()
        if not cleaned:
            return []

        chunks: list[TextChunk] = []
        step = self.chunk_size - self.overlap
        index = 0
        start = 0

        while start < len(cleaned):
            end = min(start + self.chunk_size, len(cleaned))
            piece = cleaned[start:end].strip()
            if piece:
                chunks.append(TextChunk(chunk_index=index, content=piece))
                index += 1
            if end == len(cleaned):
                break
            start += step

        return chunks


def build_safe_rag_context(chunks: list[RetrievedChunk]) -> str:
    """Sanitize retrieved resume chunks and wrap them in an untrusted-data envelope."""
    sections: list[str] = []
    for chunk in chunks:
        scan = sanitize_untrusted_resume_text(chunk.content)
        sections.append(
            f"[citation resume_id={chunk.resume_id} chunk_index={chunk.chunk_index} "
            f"similarity={chunk.similarity:.4f}]\n{scan.wrapped_prompt_text}"
        )
    return "\n\n".join(sections)
