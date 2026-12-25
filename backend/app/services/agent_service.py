"""Service layer orchestrating LangGraph recruitment agent turns, memory, SSE, and audit logs."""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import logging
from typing import Any, AsyncIterator
from uuid import UUID

from fastapi import HTTPException, status

from app.agents.memory import ControlledAgentMemory
from app.agents.recruitment_graph import AgentGraphResult, RecruitmentAgentGraph
from app.core.audit import AuditService
from app.core.config import Settings
from app.core.security import CurrentUser, ensure_organization_access
from app.core.supabase import SupabaseClient
from app.models.entities import ActorType, TableName
from app.schemas.agent import AgentRunRequest, AgentRunResponse, AgentToolMetadata
from app.services.assistant_service import (
    CONVERSATIONS_TABLE,
    DEFAULT_CONVERSATION_TITLE,
    MESSAGES_TABLE,
    _derive_auto_title,
    _row_to_conversation,
    _row_to_message,
    format_sse_event,
    verify_org_entity,
)
from app.tools.recruitment_tools import build_recruitment_tool_registry

logger = logging.getLogger(__name__)


def _chunk_text_for_sse(text: str, *, chunk_size: int = 120) -> list[str]:
    if not text:
        return []
    return [text[i : i + chunk_size] for i in range(0, len(text), chunk_size)]


class AgentService:
    """Executes org- and user-scoped LangGraph agent turns with persistent memory and SSE."""

    def __init__(
        self,
        *,
        supabase: SupabaseClient,
        audit: AuditService,
        settings: Settings,
        agent_graph: RecruitmentAgentGraph | None = None,
        memory: ControlledAgentMemory | None = None,
    ) -> None:
        self.supabase = supabase
        self.audit = audit
        self.settings = settings
        self.memory = memory or ControlledAgentMemory(supabase=supabase)
        self.agent_graph = agent_graph or RecruitmentAgentGraph(
            supabase=supabase,
            settings=settings,
            audit=audit,
        )

    def _require_org_id(self, current_user: CurrentUser) -> UUID:
        if current_user.organization_id is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Active organization context is required",
            )
        return current_user.organization_id

    def list_tools(self, current_user: CurrentUser) -> list[AgentToolMetadata]:
        self._require_org_id(current_user)
        _, metadata = build_recruitment_tool_registry(
            supabase=self.supabase,
            settings=self.settings,
            current_user=current_user,
        )
        return list(metadata.values())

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

    async def _validate_context_entities(
        self,
        current_user: CurrentUser,
        *,
        candidate_id: UUID | None,
        job_id: UUID | None,
    ) -> None:
        if candidate_id is not None:
            await verify_org_entity(
                self.supabase,
                current_user,
                table=TableName.CANDIDATES.value,
                entity_id=candidate_id,
                label="Candidate",
            )
        if job_id is not None:
            await verify_org_entity(
                self.supabase,
                current_user,
                table=TableName.JOBS.value,
                entity_id=job_id,
                label="Job",
            )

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
        updated = await self.supabase.update(
            CONVERSATIONS_TABLE,
            filters={
                "id": f"eq.{conversation_row['id']}",
                "organization_id": f"eq.{org_id}",
            },
            payload=update_payload,
            returning=True,
            use_service_role=True,
        )
        if updated:
            return updated[0]
        merged = dict(conversation_row)
        merged.update(update_payload)
        return merged

    async def _persist_user_message(
        self,
        *,
        org_id: UUID,
        conversation_id: UUID,
        content: str,
        candidate_id: UUID | None,
        job_id: UUID | None,
    ) -> dict[str, Any]:
        safe_payload = self.memory.prepare_message_payload(
            organization_id=org_id,
            conversation_id=conversation_id,
            role="user",
            content=content,
            metadata={
                "candidate_id": str(candidate_id) if candidate_id else None,
                "job_id": str(job_id) if job_id else None,
            },
        )
        safe_payload.update(
            {
                "citations": [],
                "retrieved_chunks_count": 0,
            }
        )
        rows = await self.supabase.insert(
            MESSAGES_TABLE,
            safe_payload,
            returning=True,
            use_service_role=True,
        )
        return rows[0] if rows else safe_payload

    async def _persist_assistant_message(
        self,
        *,
        org_id: UUID,
        conversation_id: UUID,
        result: AgentGraphResult,
    ) -> dict[str, Any]:
        safe_base = self.memory.prepare_message_payload(
            organization_id=org_id,
            conversation_id=conversation_id,
            role="assistant",
            content=result.answer,
            metadata={
                "intent": result.intent,
                "evidence_status": result.evidence_status,
                "tool_names": [t.tool_name for t in result.tool_activity],
                "approval_request_ids": [str(a.id) for a in result.approval_requests],
                "candidate_ids": [str(c.id) for c in result.candidate_cards[:15]],
            },
        )
        # Attach UI telemetry under metadata after safe text sanitization
        meta = dict(safe_base["metadata"])
        meta["tool_activity"] = [t.model_dump(mode="json") for t in result.tool_activity]
        meta["candidate_cards"] = [c.model_dump(mode="json") for c in result.candidate_cards]
        meta["approval_requests"] = [a.model_dump(mode="json") for a in result.approval_requests]
        meta["execution_stats"] = result.execution_stats
        meta["explicit_evidence"] = result.explicit_evidence
        meta["interpretation"] = result.interpretation

        payload: dict[str, Any] = {
            **safe_base,
            "citations": [s.model_dump(mode="json") for s in result.sources],
            "retrieved_chunks_count": len(result.sources),
            "evidence_status": result.evidence_status,
            "model_version": result.model_version,
            "embedding_model": self.settings.gemini_embedding_model if result.sources else None,
            "metadata": meta,
        }
        rows = await self.supabase.insert(
            MESSAGES_TABLE,
            payload,
            returning=True,
            use_service_role=True,
        )
        return rows[0] if rows else payload

    async def prepare_turn(
        self,
        current_user: CurrentUser,
        conversation_id: UUID,
        payload: AgentRunRequest,
    ) -> tuple[dict[str, Any], dict[str, Any], list[dict[str, str]], UUID | None, UUID | None]:
        """Validate ownership & entity isolation, load bounded memory, persist user message."""
        org_id = self._require_org_id(current_user)
        convo = await self._get_owned_conversation(current_user, conversation_id)

        effective_candidate_id = payload.candidate_id or (
            UUID(str(convo["context_candidate_id"])) if convo.get("context_candidate_id") else None
        )
        effective_job_id = payload.job_id or (
            UUID(str(convo["context_job_id"])) if convo.get("context_job_id") else None
        )
        await self._validate_context_entities(
            current_user,
            candidate_id=effective_candidate_id,
            job_id=effective_job_id,
        )
        history = await self.memory.load_recent_messages(
            organization_id=org_id,
            user_id=current_user.user_id,
            conversation_id=conversation_id,
        )
        is_first = len(history) == 0

        user_row = await self._persist_user_message(
            org_id=org_id,
            conversation_id=conversation_id,
            content=payload.content,
            candidate_id=effective_candidate_id,
            job_id=effective_job_id,
        )
        updated_convo = await self._touch_conversation(
            org_id,
            convo,
            first_message=payload.content if is_first else None,
        )
        return updated_convo, user_row, history, effective_candidate_id, effective_job_id

    def _build_response(
        self,
        *,
        convo_row: dict[str, Any],
        user_row: dict[str, Any],
        assistant_row: dict[str, Any],
        result: AgentGraphResult,
    ) -> AgentRunResponse:
        return AgentRunResponse(
            conversation=_row_to_conversation(convo_row),
            user_message=_row_to_message(user_row),
            assistant_message=_row_to_message(assistant_row),
            intent=result.intent,
            tool_activity=result.tool_activity,
            candidate_cards=result.candidate_cards,
            sources=result.sources,
            approval_requests=result.approval_requests,
            execution_stats=result.execution_stats,
        )

    async def run_turn(
        self,
        current_user: CurrentUser,
        conversation_id: UUID,
        payload: AgentRunRequest,
    ) -> AgentRunResponse:
        org_id = self._require_org_id(current_user)
        convo_row, user_row, history, eff_cand, eff_job = await self.prepare_turn(
            current_user,
            conversation_id,
            payload,
        )
        result = await self.agent_graph.run(
            current_user=current_user,
            query=payload.content,
            history=history,
            conversation_id=conversation_id,
            context_candidate_id=eff_cand,
            context_job_id=eff_job,
            top_k=payload.top_k if payload.top_k is not None else self.settings.rag_top_k,
            min_similarity=(
                payload.min_similarity
                if payload.min_similarity is not None
                else self.settings.rag_min_similarity
            ),
        )
        assistant_row = await self._persist_assistant_message(
            org_id=org_id,
            conversation_id=conversation_id,
            result=result,
        )
        convo_row = await self._touch_conversation(org_id, convo_row)
        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="agent.turn_completed",
            entity_type="assistant_conversation",
            entity_id=conversation_id,
            details={
                "intent": result.intent,
                "tool_count": len(result.tool_activity),
                "approval_count": len(result.approval_requests),
                "evidence_status": result.evidence_status,
                "model_version": result.model_version,
            },
        )
        return self._build_response(
            convo_row=convo_row,
            user_row=user_row,
            assistant_row=assistant_row,
            result=result,
        )

    async def stream_turn(
        self,
        *,
        current_user: CurrentUser,
        conversation_row: dict[str, Any],
        user_row: dict[str, Any],
        history: list[dict[str, str]],
        payload: AgentRunRequest,
        effective_candidate_id: UUID | None,
        effective_job_id: UUID | None,
    ) -> AsyncIterator[str]:
        """Stream LangGraph node/tool events as SSE frames, ending with done or error."""
        org_id = self._require_org_id(current_user)
        conversation_id = UUID(str(conversation_row["id"]))
        queue: asyncio.Queue[tuple[str, dict[str, Any]] | None] = asyncio.Queue()

        async def _callback(event_name: str, data: dict[str, Any]) -> None:
            await queue.put((event_name, data))

        async def _runner() -> AgentGraphResult:
            try:
                return await self.agent_graph.run(
                    current_user=current_user,
                    query=payload.content,
                    history=history,
                    conversation_id=conversation_id,
                    context_candidate_id=effective_candidate_id,
                    context_job_id=effective_job_id,
                    top_k=payload.top_k if payload.top_k is not None else self.settings.rag_top_k,
                    min_similarity=(
                        payload.min_similarity
                        if payload.min_similarity is not None
                        else self.settings.rag_min_similarity
                    ),
                    event_callback=_callback,
                )
            finally:
                await queue.put(None)

        task = asyncio.create_task(_runner())
        try:
            while True:
                item = await queue.get()
                if item is None:
                    break
                event_name, event_data = item
                yield format_sse_event(event_name, event_data)
        finally:
            if not task.done():
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass

        try:
            result = await task
        except Exception:
            logger.exception("Unhandled agent stream error for conversation=%s", conversation_id)
            yield format_sse_event(
                "error",
                {"code": "agent_stream_failed", "message": "Agent run failed unexpectedly."},
            )
            return

        assistant_row = await self._persist_assistant_message(
            org_id=org_id,
            conversation_id=conversation_id,
            result=result,
        )
        updated_convo = await self._touch_conversation(org_id, conversation_row)
        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="agent.turn_streamed",
            entity_type="assistant_conversation",
            entity_id=conversation_id,
            details={
                "intent": result.intent,
                "tool_count": len(result.tool_activity),
                "approval_count": len(result.approval_requests),
                "evidence_status": result.evidence_status,
                "timed_out": bool(result.execution_stats.get("timed_out")),
            },
        )

        if result.execution_stats.get("timed_out"):
            yield format_sse_event(
                "error",
                {"code": "agent_timeout", "message": result.answer},
            )
            return

        for chunk in _chunk_text_for_sse(result.answer):
            yield format_sse_event("delta", {"text": chunk})

        response_payload = self._build_response(
            convo_row=updated_convo,
            user_row=user_row,
            assistant_row=assistant_row,
            result=result,
        )
        yield format_sse_event("done", response_payload.model_dump(mode="json"))
