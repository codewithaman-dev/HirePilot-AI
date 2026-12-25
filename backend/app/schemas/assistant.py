"""Pydantic schemas for RAG indexing controls and AI Recruiter Assistant conversations."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.rag import AssistantCitation, EvidenceStatusLiteral


class RagIndexResumeRequest(BaseModel):
    """Optional request body for indexing a single resume."""

    model_config = ConfigDict(extra="forbid")

    force: bool = False


class RagBatchIndexRequest(BaseModel):
    """Request body for batch indexing resumes within the active organization."""

    model_config = ConfigDict(extra="forbid")

    force: bool = False
    limit: int = Field(default=20, ge=1, le=50)


class RagDeleteChunksResponse(BaseModel):
    """Response confirming deletion of indexed chunks for a resume."""

    resume_id: UUID
    deleted_chunks: int = Field(ge=0)


class ConversationCreateRequest(BaseModel):
    """Create a new AI assistant conversation scoped to the active user and org."""

    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, max_length=200)
    context_candidate_id: UUID | None = None
    context_job_id: UUID | None = None

    @field_validator("title")
    @classmethod
    def _clean_optional_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = " ".join(value.split()).strip()
        return cleaned or None


class ConversationRenameRequest(BaseModel):
    """Rename an existing AI assistant conversation."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=1, max_length=200)

    @field_validator("title")
    @classmethod
    def _clean_title(cls, value: str) -> str:
        cleaned = " ".join(value.split()).strip()
        if not cleaned:
            raise ValueError("Title cannot be blank")
        return cleaned


class ConversationSummary(BaseModel):
    """Summary representation of an assistant conversation."""

    id: UUID
    organization_id: UUID
    user_id: UUID
    title: str
    context_candidate_id: UUID | None = None
    context_job_id: UUID | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class ConversationListResponse(BaseModel):
    """Paginated/listed conversations for the current user in the active organization."""

    items: list[ConversationSummary]
    total: int = Field(ge=0)


class AssistantMessageItem(BaseModel):
    """Persisted message inside an assistant conversation."""

    id: UUID
    conversation_id: UUID
    organization_id: UUID
    role: Literal["user", "assistant", "system"]
    content: str
    citations: list[AssistantCitation] = Field(default_factory=list)
    retrieved_chunks_count: int = Field(default=0, ge=0)
    evidence_status: EvidenceStatusLiteral | None = None
    model_version: str | None = None
    embedding_model: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime | None = None


class ConversationDetailResponse(BaseModel):
    """Conversation header with ordered message history."""

    conversation: ConversationSummary
    messages: list[AssistantMessageItem]


class ConversationDeleteResponse(BaseModel):
    """Confirmation returned after deleting a conversation."""

    deleted: bool = True
    id: UUID


class AssistantMessageCreateRequest(BaseModel):
    """Request body for sending a grounded question to the AI recruiter assistant."""

    model_config = ConfigDict(extra="forbid")

    content: str = Field(..., min_length=1, max_length=4000)
    top_k: int | None = Field(default=None, ge=1, le=30)
    min_similarity: float | None = Field(default=None, ge=0.0, le=1.0)
    candidate_id: UUID | None = None
    resume_id: UUID | None = None
    job_id: UUID | None = None
    skills: list[str] = Field(default_factory=list, max_length=30)

    @field_validator("content")
    @classmethod
    def _clean_content(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message content cannot be blank")
        return cleaned

    @field_validator("skills")
    @classmethod
    def _clean_skills(cls, value: list[str]) -> list[str]:
        cleaned: list[str] = []
        seen: set[str] = set()
        for item in value:
            token = str(item or "").strip()
            if not token:
                continue
            low = token.lower()
            if low not in seen:
                seen.add(low)
                cleaned.append(token[:80])
        return cleaned


class AssistantMessageResponse(BaseModel):
    """Synchronous response returning persisted user and grounded assistant messages."""

    conversation: ConversationSummary
    user_message: AssistantMessageItem
    assistant_message: AssistantMessageItem
    sources: list[AssistantCitation] = Field(default_factory=list)
