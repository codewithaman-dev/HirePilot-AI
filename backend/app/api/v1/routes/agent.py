"""FastAPI routes for the LangGraph recruitment agent under /api/v1/agent."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.core.audit import AuditService, get_audit_service
from app.core.config import Settings, get_settings
from app.core.permissions import Permission, require_permission
from app.core.security import CurrentUser
from app.core.supabase import SupabaseClient, get_supabase_client
from app.schemas.agent import AgentRunRequest, AgentRunResponse, AgentToolMetadata
from app.services.agent_service import AgentService

router = APIRouter(prefix="/agent", tags=["Agent"])


class AgentToolListResponse(BaseModel):
    """Response wrapper listing registered recruitment agent tools and provider modes."""

    tools: list[AgentToolMetadata] = Field(default_factory=list)


def get_agent_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
    audit: AuditService = Depends(get_audit_service),
    settings: Settings = Depends(get_settings),
) -> AgentService:
    """FastAPI dependency constructing AgentService."""
    return AgentService(
        supabase=supabase,
        audit=audit,
        settings=settings,
    )


@router.get(
    "/tools",
    response_model=AgentToolListResponse,
    summary="List registered recruitment agent tools with approval gates and provider modes",
)
async def list_agent_tools(
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: AgentService = Depends(get_agent_service),
) -> AgentToolListResponse:
    """Return metadata for all registered agent tools."""
    return AgentToolListResponse(tools=service.list_tools(current_user))


@router.post(
    "/conversations/{conversation_id}/run",
    response_model=AgentRunResponse,
    summary="Run one LangGraph recruitment agent turn synchronously",
)
async def run_agent_turn(
    conversation_id: UUID,
    payload: AgentRunRequest,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: AgentService = Depends(get_agent_service),
) -> AgentRunResponse:
    """Validate ownership/context, load bounded memory, run LangGraph, and persist results."""
    return await service.run_turn(current_user, conversation_id, payload)


@router.post(
    "/conversations/{conversation_id}/stream",
    summary="Run one LangGraph recruitment agent turn and stream SSE events",
)
async def stream_agent_turn(
    conversation_id: UUID,
    payload: AgentRunRequest,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: AgentService = Depends(get_agent_service),
) -> StreamingResponse:
    """Validate ownership/context before flushing SSE headers, then stream agent events."""
    (
        conversation_row,
        user_row,
        history,
        effective_candidate_id,
        effective_job_id,
    ) = await service.prepare_turn(current_user, conversation_id, payload)

    return StreamingResponse(
        service.stream_turn(
            current_user=current_user,
            conversation_row=conversation_row,
            user_row=user_row,
            history=history,
            payload=payload,
            effective_candidate_id=effective_candidate_id,
            effective_job_id=effective_job_id,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
