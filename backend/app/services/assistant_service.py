"""Service layer for org- and user-scoped AI Recruiter Assistant conversations and grounded QA."""

from __future__ import annotations

from datetime import datetime, timezone
import json
import logging
from typing import Any, AsyncIterator
from uuid import UUID

from fastapi import HTTPException, status

from app.core.audit import AuditService
from app.core.config import Settings
from app.core.security import CurrentUser, ensure_organization_access
from app.core.supabase import SupabaseClient, SupabaseConfigError, SupabaseRequestError
from app.models.entities import ActorType, TableName
from app.rag.embeddings import EmbeddingError
from app.rag.grounded_qa import GroundedAssistantError, GroundedResumeAssistant
from app.rag.retriever import PgVectorResumeRetriever
from app.schemas.assistant import (
    AssistantMessageCreateRequest,
    AssistantMessageItem,
    AssistantMessageResponse,
    ConversationCreateRequest,
    ConversationDeleteResponse,
    ConversationDetailResponse,
    ConversationListResponse,
    ConversationRenameRequest,
    ConversationSummary,
)
from app.schemas.rag import AssistantCitation, GroundedAnswerResult

logger = logging.getLogger(__name__)

CONVERSATIONS_TABLE = "assistant_conversations"
MESSAGES_TABLE = "assistant_messages"
DEFAULT_CONVERSATION_TITLE = "New chat"
_MAX_HISTORY_MESSAGES = 10
_AUTO_TITLE_MAX_LEN = 72


def format_sse_event(event: str, data: dict[str, Any]) -> str:
    """Format a Server-Sent Event frame with JSON payload."""
    serialized = json.dumps(data, default=str, ensure_ascii=False)
    return f"event: {event}\ndata: {serialized}\n\n"


def _derive_auto_title(content: str) -> str:
    """Build a short, readable conversation title from the first user prompt."""
    collapsed = " ".join(content.split()).strip()
    if not collapsed:
        return DEFAULT_CONVERSATION_TITLE
    if len(collapsed) <= _AUTO_TITLE_MAX_LEN:
        return collapsed
    truncated = collapsed[:_AUTO_TITLE_MAX_LEN].rsplit(" ", 1)[0].strip()
    return f"{truncated or collapsed[:_AUTO_TITLE_MAX_LEN]}..."


def _coerce_str_list(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(item).strip() for item in value if item is not None and str(item).strip()]


def build_job_query_context(job_row: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    """Build enriched retrieval context text and structured metadata from a job row."""
    title = str(job_row.get("title") or "").strip()
    required_skills = _coerce_str_list(job_row.get("required_skills"))
    preferred_skills = _coerce_str_list(job_row.get("preferred_skills"))
    parts: list[str] = []
    if title:
        parts.append(f"Target role: {title}")
    if required_skills:
        parts.append(f"Required skills: {', '.join(required_skills)}")
    if preferred_skills:
        parts.append(f"Preferred skills: {', '.join(preferred_skills)}")
    context_dict: dict[str, Any] = {
        "job_id": str(job_row["id"]),
        "title": title,
        "required_skills": required_skills,
        "preferred_skills": preferred_skills,
    }
    return " | ".join(parts), context_dict


def map_embedding_error_to_http(exc: EmbeddingError) -> HTTPException:
    """Convert an EmbeddingError into a sanitized HTTPException without leaking internals."""
    if exc.code == "gemini_not_configured":
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Embedding service is not configured for this environment.",
        )
    return HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail="Embedding service failed to process the request. Please try again.",
    )


def _row_to_conversation(row: dict[str, Any]) -> ConversationSummary:
    return ConversationSummary(
        id=UUID(str(row["id"])),
        organization_id=UUID(str(row["organization_id"])),
        user_id=UUID(str(row["user_id"])),
        title=str(row.get("title") or DEFAULT_CONVERSATION_TITLE),
        context_candidate_id=(
            UUID(str(row["context_candidate_id"])) if row.get("context_candidate_id") else None
        ),
        context_job_id=UUID(str(row["context_job_id"])) if row.get("context_job_id") else None,
        created_at=row.get("created_at"),
        updated_at=row.get("updated_at"),
    )


def _parse_citations(raw: Any) -> list[AssistantCitation]:
    if not isinstance(raw, list):
        return []
    citations: list[AssistantCitation] = []
    for item in raw:
        if isinstance(item, AssistantCitation):
            citations.append(item)
            continue
        if isinstance(item, dict):
            try:
                citations.append(AssistantCitation.model_validate(item))
            except Exception:
                continue
    return citations


def _row_to_message(row: dict[str, Any]) -> AssistantMessageItem:
    raw_metadata = row.get("metadata")
    return AssistantMessageItem(
        id=UUID(str(row["id"])),
        conversation_id=UUID(str(row["conversation_id"])),
        organization_id=UUID(str(row["organization_id"])),
        role=str(row.get("role") or "assistant"),  # type: ignore[arg-type]
        content=str(row.get("content") or ""),
        citations=_parse_citations(row.get("citations")),
        retrieved_chunks_count=int(row.get("retrieved_chunks_count") or 0),
        evidence_status=row.get("evidence_status"),
        model_version=row.get("model_version"),
        embedding_model=row.get("embedding_model"),
        metadata=raw_metadata if isinstance(raw_metadata, dict) else {},
        created_at=row.get("created_at"),
    )


async def verify_org_entity(
    supabase: SupabaseClient,
    current_user: CurrentUser,
    *,
    table: str,
    entity_id: UUID,
    label: str,
    select: str = "id,organization_id",
) -> dict[str, Any]:
    """Fetch an entity by ID and enforce strict active-organization isolation (404 missing, 403 cross-org)."""
    rows = await supabase.select(
        table,
        select=select,
        filters={"id": f"eq.{entity_id}"},
        limit=1,
        use_service_role=True,
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"{label} not found",
        )
    row = rows[0]
    ensure_organization_access(current_user, row["organization_id"])
    return row


class AssistantService:
    """Manages persistent assistant conversations, grounded RAG retrieval, and SSE streaming."""

    def __init__(
        self,
        supabase: SupabaseClient,
        audit: AuditService,
        settings: Settings,
        retriever: PgVectorResumeRetriever,
        assistant: GroundedResumeAssistant,
    ) -> None:
        self.supabase = supabase
        self.audit = audit
        self.settings = settings
        self.retriever = retriever
        self.assistant = assistant

    def _require_org_id(self, current_user: CurrentUser) -> UUID:
        if current_user.organization_id is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Active organization context is required",
            )
        return current_user.organization_id

    async def _get_owned_conversation(
        self,
        current_user: CurrentUser,
        conversation_id: UUID,
    ) -> dict[str, Any]:
        rows = await self.supabase.select(
            CONVERSATIONS_TABLE,
            select="id,organization_id,user_id,title,context_candidate_id,context_job_id,created_at,updated_at",
            filters={"id": f"eq.{conversation_id}"},
            limit=1,
            use_service_role=True,
        )
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found",
            )
        row = rows[0]
        ensure_organization_access(current_user, row["organization_id"])
        if str(row.get("user_id")) != str(current_user.user_id):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied for another user's conversation",
            )
        return row

    async def _validate_retrieval_context(
        self,
        current_user: CurrentUser,
        *,
        candidate_id: UUID | None,
        resume_id: UUID | None,
        job_id: UUID | None,
    ) -> tuple[str | None, dict[str, Any] | None]:
        if candidate_id is not None:
            await verify_org_entity(
                self.supabase,
                current_user,
                table=TableName.CANDIDATES.value,
                entity_id=candidate_id,
                label="Candidate",
            )
        if resume_id is not None:
            await verify_org_entity(
                self.supabase,
                current_user,
                table=TableName.RESUMES.value,
                entity_id=resume_id,
                label="Resume",
            )
        if job_id is not None:
            job_row = await verify_org_entity(
                self.supabase,
                current_user,
                table=TableName.JOBS.value,
                entity_id=job_id,
                label="Job",
                select="id,organization_id,title,required_skills,preferred_skills",
            )
            return build_job_query_context(job_row)
        return None, None

    async def _load_recent_history(
        self,
        org_id: UUID,
        conversation_id: UUID,
    ) -> list[dict[str, str]]:
        rows = await self.supabase.select(
            MESSAGES_TABLE,
            select="id,role,content,created_at",
            filters={
                "organization_id": f"eq.{org_id}",
                "conversation_id": f"eq.{conversation_id}",
            },
            order="created_at.asc",
            limit=100,
            use_service_role=True,
        )
        history: list[dict[str, str]] = []
        for row in rows[-_MAX_HISTORY_MESSAGES:]:
            role = str(row.get("role") or "")
            content = str(row.get("content") or "").strip()
            if role in {"user", "assistant"} and content:
                history.append({"role": role, "content": content})
        return history

    async def _insert_message(
        self,
        *,
        org_id: UUID,
        conversation_id: UUID,
        role: str,
        content: str,
        citations: list[AssistantCitation] | None = None,
        retrieved_chunks_count: int = 0,
        evidence_status: str | None = None,
        model_version: str | None = None,
        embedding_model: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "conversation_id": str(conversation_id),
            "organization_id": str(org_id),
            "role": role,
            "content": content,
            "citations": [c.model_dump(mode="json") for c in (citations or [])],
            "retrieved_chunks_count": max(0, retrieved_chunks_count),
            "evidence_status": evidence_status,
            "model_version": model_version,
            "embedding_model": embedding_model,
            "metadata": metadata or {},
        }
        rows = await self.supabase.insert(
            MESSAGES_TABLE,
            payload,
            returning=True,
            use_service_role=True,
        )
        return rows[0] if rows else payload

    async def _touch_conversation(
        self,
        org_id: UUID,
        conversation_row: dict[str, Any],
        *,
        first_message: str | None = None,
    ) -> dict[str, Any]:
        now_iso = datetime.now(timezone.utc).isoformat()
        update_payload: dict[str, Any] = {"updated_at": now_iso}
        current_title = str(conversation_row.get("title") or "").strip()
        if first_message and current_title == DEFAULT_CONVERSATION_TITLE:
            update_payload["title"] = _derive_auto_title(first_message)
        updated_rows = await self.supabase.update(
            CONVERSATIONS_TABLE,
            filters={
                "id": f"eq.{conversation_row['id']}",
                "organization_id": f"eq.{org_id}",
            },
            payload=update_payload,
            returning=True,
            use_service_role=True,
        )
        if updated_rows:
            return updated_rows[0]
        merged = dict(conversation_row)
        merged.update(update_payload)
        return merged

    async def _record_agent_run_safe(
        self,
        *,
        org_id: UUID,
        user_id: UUID,
        conversation_id: UUID,
        query: str,
        answer_result: GroundedAnswerResult | None,
        status_value: str,
        error_message: str | None = None,
    ) -> None:
        try:
            output_summary = (
                f"evidence_status={answer_result.evidence_status}, "
                f"citations={len(answer_result.citations)}, "
                f"retrieved={answer_result.retrieved_chunks_count}"
                if answer_result is not None
                else (f"error={error_message}" if error_message else None)
            )
            await self.supabase.insert(
                TableName.AGENT_RUNS.value,
                {
                    "organization_id": str(org_id),
                    "user_id": str(user_id),
                    "workflow_name": "rag_recruiter_assistant",
                    "input_summary": f"conversation={conversation_id} (query_len={len(query)})",
                    "output_summary": output_summary,
                    "status": status_value,
                    "latency_ms": None,
                    "token_usage": {},
                },
                returning=False,
                use_service_role=True,
            )
        except (SupabaseConfigError, SupabaseRequestError, AttributeError) as exc:
            logger.debug("Agent run log skipped/failed for conversation=%s: %s", conversation_id, exc)

    async def list_conversations(self, current_user: CurrentUser) -> ConversationListResponse:
        org_id = self._require_org_id(current_user)
        rows = await self.supabase.select(
            CONVERSATIONS_TABLE,
            select="id,organization_id,user_id,title,context_candidate_id,context_job_id,created_at,updated_at",
            filters={
                "organization_id": f"eq.{org_id}",
                "user_id": f"eq.{current_user.user_id}",
            },
            order="updated_at.desc",
            limit=100,
            use_service_role=True,
        )
        items = [_row_to_conversation(row) for row in rows]
        return ConversationListResponse(items=items, total=len(items))

    async def create_conversation(
        self,
        current_user: CurrentUser,
        payload: ConversationCreateRequest,
    ) -> ConversationSummary:
        org_id = self._require_org_id(current_user)
        if payload.context_candidate_id is not None:
            await verify_org_entity(
                self.supabase,
                current_user,
                table=TableName.CANDIDATES.value,
                entity_id=payload.context_candidate_id,
                label="Candidate",
            )
        if payload.context_job_id is not None:
            await verify_org_entity(
                self.supabase,
                current_user,
                table=TableName.JOBS.value,
                entity_id=payload.context_job_id,
                label="Job",
            )
        insert_payload: dict[str, Any] = {
            "organization_id": str(org_id),
            "user_id": str(current_user.user_id),
            "title": payload.title or DEFAULT_CONVERSATION_TITLE,
            "context_candidate_id": (
                str(payload.context_candidate_id) if payload.context_candidate_id else None
            ),
            "context_job_id": str(payload.context_job_id) if payload.context_job_id else None,
        }
        rows = await self.supabase.insert(
            CONVERSATIONS_TABLE,
            insert_payload,
            returning=True,
            use_service_role=True,
        )
        created = rows[0]
        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="assistant.conversation_created",
            entity_type="assistant_conversation",
            entity_id=created["id"],
            details={"title": created.get("title")},
        )
        return _row_to_conversation(created)

    async def get_conversation_detail(
        self,
        current_user: CurrentUser,
        conversation_id: UUID,
    ) -> ConversationDetailResponse:
        org_id = self._require_org_id(current_user)
        convo = await self._get_owned_conversation(current_user, conversation_id)
        rows = await self.supabase.select(
            MESSAGES_TABLE,
            select=(
                "id,conversation_id,organization_id,role,content,citations,"
                "retrieved_chunks_count,evidence_status,model_version,embedding_model,"
                "metadata,created_at"
            ),
            filters={
                "organization_id": f"eq.{org_id}",
                "conversation_id": f"eq.{conversation_id}",
            },
            order="created_at.asc",
            limit=500,
            use_service_role=True,
        )
        return ConversationDetailResponse(
            conversation=_row_to_conversation(convo),
            messages=[_row_to_message(row) for row in rows],
        )

    async def rename_conversation(
        self,
        current_user: CurrentUser,
        conversation_id: UUID,
        payload: ConversationRenameRequest,
    ) -> ConversationSummary:
        org_id = self._require_org_id(current_user)
        await self._get_owned_conversation(current_user, conversation_id)
        updated_rows = await self.supabase.update(
            CONVERSATIONS_TABLE,
            filters={
                "id": f"eq.{conversation_id}",
                "organization_id": f"eq.{org_id}",
                "user_id": f"eq.{current_user.user_id}",
            },
            payload={
                "title": payload.title,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            },
            returning=True,
            use_service_role=True,
        )
        if not updated_rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found",
            )
        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="assistant.conversation_renamed",
            entity_type="assistant_conversation",
            entity_id=conversation_id,
            details={"title": payload.title},
        )
        return _row_to_conversation(updated_rows[0])

    async def delete_conversation(
        self,
        current_user: CurrentUser,
        conversation_id: UUID,
    ) -> ConversationDeleteResponse:
        org_id = self._require_org_id(current_user)
        await self._get_owned_conversation(current_user, conversation_id)
        deleted_rows = await self.supabase.delete(
            CONVERSATIONS_TABLE,
            filters={
                "id": f"eq.{conversation_id}",
                "organization_id": f"eq.{org_id}",
                "user_id": f"eq.{current_user.user_id}",
            },
            returning=True,
            use_service_role=True,
        )
        if not deleted_rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found",
            )
        # Ensure child messages are removed in environments without DB cascade (e.g. mock stores)
        try:
            await self.supabase.delete(
                MESSAGES_TABLE,
                filters={
                    "conversation_id": f"eq.{conversation_id}",
                    "organization_id": f"eq.{org_id}",
                },
                returning=False,
                use_service_role=True,
            )
        except (SupabaseRequestError, SupabaseConfigError, AttributeError):
            pass
        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="assistant.conversation_deleted",
            entity_type="assistant_conversation",
            entity_id=conversation_id,
            details={},
        )
        return ConversationDeleteResponse(deleted=True, id=conversation_id)

    async def send_message(
        self,
        current_user: CurrentUser,
        conversation_id: UUID,
        payload: AssistantMessageCreateRequest,
    ) -> AssistantMessageResponse:
        org_id = self._require_org_id(current_user)
        convo = await self._get_owned_conversation(current_user, conversation_id)

        effective_candidate_id = payload.candidate_id or (
            UUID(str(convo["context_candidate_id"])) if convo.get("context_candidate_id") else None
        )
        effective_job_id = payload.job_id or (
            UUID(str(convo["context_job_id"])) if convo.get("context_job_id") else None
        )
        extra_query_context, job_context = await self._validate_retrieval_context(
            current_user,
            candidate_id=effective_candidate_id,
            resume_id=payload.resume_id,
            job_id=effective_job_id,
        )

        history = await self._load_recent_history(org_id, conversation_id)
        is_first_message = len(history) == 0

        user_row = await self._insert_message(
            org_id=org_id,
            conversation_id=conversation_id,
            role="user",
            content=payload.content,
            metadata={
                "candidate_id": str(effective_candidate_id) if effective_candidate_id else None,
                "resume_id": str(payload.resume_id) if payload.resume_id else None,
                "job_id": str(effective_job_id) if effective_job_id else None,
                "skills": payload.skills,
            },
        )
        updated_convo = await self._touch_conversation(
            org_id,
            convo,
            first_message=payload.content if is_first_message else None,
        )

        top_k = payload.top_k if payload.top_k is not None else self.settings.rag_top_k
        min_sim = (
            payload.min_similarity
            if payload.min_similarity is not None
            else self.settings.rag_min_similarity
        )

        try:
            search_response = await self.retriever.search(
                org_id,
                payload.content,
                top_k=top_k,
                min_similarity=min_sim,
                candidate_id=effective_candidate_id,
                resume_id=payload.resume_id,
                skills=payload.skills or None,
                extra_query_context=extra_query_context,
            )
        except EmbeddingError as exc:
            await self._record_agent_run_safe(
                org_id=org_id,
                user_id=current_user.user_id,
                conversation_id=conversation_id,
                query=payload.content,
                answer_result=None,
                status_value="failed",
                error_message=exc.code,
            )
            raise map_embedding_error_to_http(exc) from exc

        try:
            answer_result = await self.assistant.answer_query(
                payload.content,
                search_response.results,
                history=history,
                job_context=job_context,
                embedding_model=search_response.embedding_model,
            )
        except GroundedAssistantError as exc:
            await self._record_agent_run_safe(
                org_id=org_id,
                user_id=current_user.user_id,
                conversation_id=conversation_id,
                query=payload.content,
                answer_result=None,
                status_value="failed",
                error_message=exc.code,
            )
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Assistant failed to generate a grounded response. Please try again.",
            ) from exc

        assistant_row = await self._insert_message(
            org_id=org_id,
            conversation_id=conversation_id,
            role="assistant",
            content=answer_result.answer,
            citations=answer_result.citations,
            retrieved_chunks_count=answer_result.retrieved_chunks_count,
            evidence_status=answer_result.evidence_status,
            model_version=answer_result.model_version,
            embedding_model=answer_result.embedding_model,
            metadata={
                "explicit_evidence": answer_result.explicit_evidence,
                "interpretation": answer_result.interpretation,
                "insufficient_evidence": answer_result.insufficient_evidence,
                "latency_ms": search_response.latency_ms,
            },
        )
        updated_convo = await self._touch_conversation(org_id, updated_convo)

        await self._record_agent_run_safe(
            org_id=org_id,
            user_id=current_user.user_id,
            conversation_id=conversation_id,
            query=payload.content,
            answer_result=answer_result,
            status_value="completed",
        )
        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="assistant.message_sent",
            entity_type="assistant_conversation",
            entity_id=conversation_id,
            details={
                "evidence_status": answer_result.evidence_status,
                "citations_count": len(answer_result.citations),
                "retrieved_chunks_count": answer_result.retrieved_chunks_count,
                "model_version": answer_result.model_version,
            },
        )

        return AssistantMessageResponse(
            conversation=_row_to_conversation(updated_convo),
            user_message=_row_to_message(user_row),
            assistant_message=_row_to_message(assistant_row),
            sources=answer_result.citations,
        )

    async def prepare_stream(
        self,
        current_user: CurrentUser,
        conversation_id: UUID,
        payload: AssistantMessageCreateRequest,
    ) -> tuple[dict[str, Any], dict[str, Any], list[dict[str, str]], UUID | None, str | None, dict[str, Any] | None]:
        """Validate ownership/context and persist user message BEFORE SSE headers are flushed."""
        org_id = self._require_org_id(current_user)
        convo = await self._get_owned_conversation(current_user, conversation_id)

        effective_candidate_id = payload.candidate_id or (
            UUID(str(convo["context_candidate_id"])) if convo.get("context_candidate_id") else None
        )
        effective_job_id = payload.job_id or (
            UUID(str(convo["context_job_id"])) if convo.get("context_job_id") else None
        )
        extra_query_context, job_context = await self._validate_retrieval_context(
            current_user,
            candidate_id=effective_candidate_id,
            resume_id=payload.resume_id,
            job_id=effective_job_id,
        )
        history = await self._load_recent_history(org_id, conversation_id)
        is_first_message = len(history) == 0

        user_row = await self._insert_message(
            org_id=org_id,
            conversation_id=conversation_id,
            role="user",
            content=payload.content,
            metadata={
                "candidate_id": str(effective_candidate_id) if effective_candidate_id else None,
                "resume_id": str(payload.resume_id) if payload.resume_id else None,
                "job_id": str(effective_job_id) if effective_job_id else None,
                "skills": payload.skills,
            },
        )
        updated_convo = await self._touch_conversation(
            org_id,
            convo,
            first_message=payload.content if is_first_message else None,
        )
        return (
            updated_convo,
            user_row,
            history,
            effective_candidate_id,
            extra_query_context,
            job_context,
        )

    async def stream_events(
        self,
        *,
        current_user: CurrentUser,
        conversation_row: dict[str, Any],
        user_row: dict[str, Any],
        history: list[dict[str, str]],
        payload: AssistantMessageCreateRequest,
        effective_candidate_id: UUID | None,
        extra_query_context: str | None,
        job_context: dict[str, Any] | None,
    ) -> AsyncIterator[str]:
        """Yield SSE frames for sources, delta tokens, done (persisted), or sanitized error."""
        org_id = self._require_org_id(current_user)
        conversation_id = UUID(str(conversation_row["id"]))
        top_k = payload.top_k if payload.top_k is not None else self.settings.rag_top_k
        min_sim = (
            payload.min_similarity
            if payload.min_similarity is not None
            else self.settings.rag_min_similarity
        )

        try:
            search_response = await self.retriever.search(
                org_id,
                payload.content,
                top_k=top_k,
                min_similarity=min_sim,
                candidate_id=effective_candidate_id,
                resume_id=payload.resume_id,
                skills=payload.skills or None,
                extra_query_context=extra_query_context,
            )
        except EmbeddingError as exc:
            error_code = exc.code
            error_message = (
                "Embedding service is not configured for this environment."
                if exc.code == "gemini_not_configured"
                else "Embedding service failed to process the request."
            )
            await self._insert_message(
                org_id=org_id,
                conversation_id=conversation_id,
                role="assistant",
                content=error_message,
                evidence_status="error",
                metadata={"error_code": error_code},
            )
            await self._record_agent_run_safe(
                org_id=org_id,
                user_id=current_user.user_id,
                conversation_id=conversation_id,
                query=payload.content,
                answer_result=None,
                status_value="failed",
                error_message=error_code,
            )
            yield format_sse_event("error", {"code": error_code, "message": error_message})
            return
        except Exception:
            logger.exception("Unexpected retrieval failure in SSE stream for conversation=%s", conversation_id)
            yield format_sse_event(
                "error",
                {"code": "retrieval_failed", "message": "Unable to retrieve candidate evidence right now."},
            )
            return

        persisted_done = False
        try:
            async for item in self.assistant.stream_answer_query(
                payload.content,
                search_response.results,
                history=history,
                job_context=job_context,
                embedding_model=search_response.embedding_model,
            ):
                event_name = str(item.get("event") or "delta")
                event_data = item.get("data") if isinstance(item.get("data"), dict) else {}

                if event_name == "done":
                    answer_result = GroundedAnswerResult.model_validate(event_data)
                    assistant_row = await self._insert_message(
                        org_id=org_id,
                        conversation_id=conversation_id,
                        role="assistant",
                        content=answer_result.answer,
                        citations=answer_result.citations,
                        retrieved_chunks_count=answer_result.retrieved_chunks_count,
                        evidence_status=answer_result.evidence_status,
                        model_version=answer_result.model_version,
                        embedding_model=answer_result.embedding_model,
                        metadata={
                            "explicit_evidence": answer_result.explicit_evidence,
                            "interpretation": answer_result.interpretation,
                            "insufficient_evidence": answer_result.insufficient_evidence,
                            "latency_ms": search_response.latency_ms,
                        },
                    )
                    updated_convo = await self._touch_conversation(org_id, conversation_row)
                    await self._record_agent_run_safe(
                        org_id=org_id,
                        user_id=current_user.user_id,
                        conversation_id=conversation_id,
                        query=payload.content,
                        answer_result=answer_result,
                        status_value="completed",
                    )
                    await self.audit.record_safe(
                        organization_id=org_id,
                        actor_id=current_user.user_id,
                        actor_type=ActorType.USER.value,
                        action="assistant.message_streamed",
                        entity_type="assistant_conversation",
                        entity_id=conversation_id,
                        details={
                            "evidence_status": answer_result.evidence_status,
                            "citations_count": len(answer_result.citations),
                            "retrieved_chunks_count": answer_result.retrieved_chunks_count,
                        },
                    )
                    persisted_done = True
                    done_payload = dict(event_data)
                    done_payload["conversation"] = _row_to_conversation(updated_convo).model_dump(mode="json")
                    done_payload["user_message"] = _row_to_message(user_row).model_dump(mode="json")
                    done_payload["assistant_message"] = _row_to_message(assistant_row).model_dump(mode="json")
                    yield format_sse_event("done", done_payload)
                elif event_name == "error":
                    safe_code = str(event_data.get("code") or "assistant_error")
                    safe_msg = str(event_data.get("message") or "Unable to generate a response right now.")
                    await self._insert_message(
                        org_id=org_id,
                        conversation_id=conversation_id,
                        role="assistant",
                        content=safe_msg,
                        evidence_status="error",
                        metadata={"error_code": safe_code},
                    )
                    await self._record_agent_run_safe(
                        org_id=org_id,
                        user_id=current_user.user_id,
                        conversation_id=conversation_id,
                        query=payload.content,
                        answer_result=None,
                        status_value="failed",
                        error_message=safe_code,
                    )
                    persisted_done = True
                    yield format_sse_event("error", {"code": safe_code, "message": safe_msg})
                else:
                    yield format_sse_event(event_name, event_data)
        except GroundedAssistantError as exc:
            if not persisted_done:
                await self._insert_message(
                    org_id=org_id,
                    conversation_id=conversation_id,
                    role="assistant",
                    content="Assistant failed to generate a grounded response.",
                    evidence_status="error",
                    metadata={"error_code": exc.code},
                )
            yield format_sse_event(
                "error",
                {"code": exc.code, "message": "Assistant failed to generate a grounded response."},
            )
        except Exception:
            logger.exception("Unexpected error in assistant SSE stream for conversation=%s", conversation_id)
            yield format_sse_event(
                "error",
                {"code": "stream_failed", "message": "Assistant stream ended unexpectedly."},
            )
