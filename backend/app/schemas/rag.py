"""Pydantic schemas for Phase 5 RAG indexing, vector search, and grounded QA citations."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

RagStatusLiteral = Literal["not_indexed", "indexing", "indexed", "failed"]
EvidenceStatusLiteral = Literal["grounded", "partial", "insufficient_evidence", "error"]


class RagSearchRequest(BaseModel):
    """Organization-scoped semantic vector search request."""

    query: str = Field(..., min_length=1, max_length=2000)
    top_k: int = Field(default=8, ge=1, le=30)
    min_similarity: float = Field(default=0.66, ge=0.0, le=1.0)
    candidate_id: UUID | None = None
    resume_id: UUID | None = None
    job_id: UUID | None = None
    skills: list[str] = Field(default_factory=list, max_length=25)

    @field_validator("query", mode="before")
    @classmethod
    def strip_query(cls, value: Any) -> str:
        text = str(value or "").strip()
        if not text:
            raise ValueError("Search query must not be empty")
        return text

    @field_validator("skills", mode="before")
    @classmethod
    def normalize_skills(cls, value: Any) -> list[str]:
        if value is None:
            return []
        if not isinstance(value, (list, tuple)):
            raise ValueError("skills must be a list of strings")
        cleaned: list[str] = []
        seen: set[str] = set()
        for item in value:
            token = str(item or "").strip()
            if not token:
                continue
            key = token.lower()
            if key not in seen:
                seen.add(key)
                cleaned.append(token[:80])
        return cleaned


class RagSearchResultItem(BaseModel):
    """Single retrieved resume chunk with candidate metadata and cosine similarity."""

    id: UUID
    organization_id: UUID
    resume_id: UUID
    candidate_id: UUID | None = None
    candidate_name: str | None = None
    candidate_title: str | None = None
    resume_file_name: str | None = None
    chunk_index: int = Field(..., ge=0)
    content: str
    excerpt: str
    similarity: float = Field(..., ge=-1.0, le=1.0)
    metadata: dict[str, Any] = Field(default_factory=dict)
    embedding_model: str | None = None
    embedding_dimensions: int | None = None


class RagSearchResponse(BaseModel):
    """Semantic search response payload."""

    query: str
    results: list[RagSearchResultItem] = Field(default_factory=list)
    total: int = Field(default=0, ge=0)
    embedding_model: str
    embedding_dimensions: int = Field(..., gt=0)
    latency_ms: int = Field(default=0, ge=0)


class RagIndexResponse(BaseModel):
    """Result of indexing a single resume into pgvector."""

    resume_id: UUID
    candidate_id: UUID | None = None
    rag_status: RagStatusLiteral
    chunk_count: int = Field(default=0, ge=0)
    embedding_model: str
    embedding_dimensions: int = Field(..., gt=0)
    indexed_at: datetime | str | None = None
    skipped: bool = False
    error: str | None = None


class RagBatchIndexResponse(BaseModel):
    """Summary response for batch resume indexing."""

    indexed: int = Field(default=0, ge=0)
    failed: int = Field(default=0, ge=0)
    skipped: int = Field(default=0, ge=0)
    total_chunks: int = Field(default=0, ge=0)
    embedding_model: str
    embedding_dimensions: int = Field(..., gt=0)
    results: list[RagIndexResponse] = Field(default_factory=list)


class RagStatusResponse(BaseModel):
    """Organization-level RAG indexing status overview."""

    total_resumes: int = Field(default=0, ge=0)
    indexed_resumes: int = Field(default=0, ge=0)
    not_indexed_resumes: int = Field(default=0, ge=0)
    failed_resumes: int = Field(default=0, ge=0)
    total_chunks: int = Field(default=0, ge=0)
    embedding_model: str
    embedding_dimensions: int = Field(..., gt=0)
    last_indexed_at: datetime | str | None = None


class AssistantCitation(BaseModel):
    """Grounded citation pointing back to a retrieved resume chunk."""

    citation_index: int = Field(..., ge=1)
    chunk_id: UUID
    resume_id: UUID
    candidate_id: UUID | None = None
    candidate_name: str | None = None
    candidate_title: str | None = None
    resume_file_name: str | None = None
    chunk_index: int = Field(..., ge=0)
    similarity: float = Field(..., ge=-1.0, le=1.0)
    excerpt: str
    embedding_model: str | None = None


class GroundedAnswerResult(BaseModel):
    """Structured answer returned by the grounded recruiter assistant."""

    answer: str
    evidence_status: EvidenceStatusLiteral
    citations: list[AssistantCitation] = Field(default_factory=list)
    explicit_evidence: list[str] = Field(default_factory=list)
    interpretation: str | None = None
    insufficient_evidence: bool = False
    model_version: str
    embedding_model: str
    retrieved_chunks_count: int = Field(default=0, ge=0)
