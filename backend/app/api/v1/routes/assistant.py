"""Organization- and user-scoped AI Recruiter Assistant conversation and SSE routes."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, status
from fastapi.responses import StreamingResponse

from app.core.audit import AuditService, get_audit_service
from app.core.config import Settings, get_settings
from app.core.permissions import Permission, require_permission
from app.core.security import CurrentUser
from app.core.supabase import SupabaseClient, get_supabase_client
from app.rag.grounded_qa import GroundedResumeAssistant
from app.rag.retriever import PgVectorResumeRetriever
from app.schemas.assistant import (
    AssistantMessageCreateRequest,
    AssistantMessageResponse,
    ConversationCreateRequest,
    ConversationDeleteResponse,
    ConversationDetailResponse,
    ConversationListResponse,
    ConversationRenameRequest,
    ConversationSummary,
)
from app.services.assistant_service import AssistantService

router = APIRouter(prefix="/assistant", tags=["Assistant"])


def get_rag_retriever(
    supabase: SupabaseClient = Depends(get_supabase_client),
    settings: Settings = Depends(get_settings),
) -> PgVectorResumeRetriever:
    """FastAPI dependency returning the pgvector semantic resume retriever."""
    return PgVectorResumeRetriever(supabase=supabase, settings=settings)


def get_grounded_assistant(
    settings: Settings = Depends(get_settings),
) -> GroundedResumeAssistant:
    """FastAPI dependency returning the grounded RAG resume assistant."""
    return GroundedResumeAssistant(settings=settings)


def get_assistant_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
    audit: AuditService = Depends(get_audit_service),
    settings: Settings = Depends(get_settings),
    retriever: PgVectorResumeRetriever = Depends(get_rag_retriever),
    assistant: GroundedResumeAssistant = Depends(get_grounded_assistant),
) -> AssistantService:
    """FastAPI dependency constructing AssistantService with injectable RAG dependencies."""
    return AssistantService(
        supabase=supabase,
        audit=audit,
        settings=settings,
        retriever=retriever,
        assistant=assistant,
    )


@router.get(
    "/conversations",
    response_model=ConversationListResponse,
    summary="List the current user's assistant conversations in the active organization",
)
async def list_conversations(
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: AssistantService = Depends(get_assistant_service),
) -> ConversationListResponse:
    """Return conversations owned by the current user in the active organization, newest first."""
    return await service.list_conversations(current_user)


@router.post(
    "/conversations",
    response_model=ConversationSummary,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new assistant conversation",
)
async def create_conversation(
    payload: ConversationCreateRequest | None = None,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: AssistantService = Depends(get_assistant_service),
) -> ConversationSummary:
    """Create a conversation optionally scoped to an organization-owned candidate or job."""
    return await service.create_conversation(
        current_user,
        payload or ConversationCreateRequest(),
    )


@router.get(
    "/conversations/{conversation_id}",
    response_model=ConversationDetailResponse,
    summary="Get a conversation and its ordered message history",
)
async def get_conversation(
    conversation_id: UUID,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: AssistantService = Depends(get_assistant_service),
) -> ConversationDetailResponse:
    """Return conversation metadata and chronological messages (owning user + org only)."""
    return await service.get_conversation_detail(current_user, conversation_id)


@router.patch(
    "/conversations/{conversation_id}",
    response_model=ConversationSummary,
    summary="Rename an assistant conversation",
)
async def rename_conversation(
    conversation_id: UUID,
    payload: ConversationRenameRequest,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: AssistantService = Depends(get_assistant_service),
) -> ConversationSummary:
    """Rename a conversation owned by the current user in the active organization."""
    return await service.rename_conversation(current_user, conversation_id, payload)


@router.delete(
    "/conversations/{conversation_id}",
    response_model=ConversationDeleteResponse,
    summary="Delete an assistant conversation and its messages",
)
async def delete_conversation(
    conversation_id: UUID,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: AssistantService = Depends(get_assistant_service),
) -> ConversationDeleteResponse:
    """Delete a conversation owned by the current user in the active organization."""
    return await service.delete_conversation(current_user, conversation_id)


@router.post(
    "/conversations/{conversation_id}/messages",
    response_model=AssistantMessageResponse,
    summary="Send a question and receive a grounded cited assistant response",
)
async def send_message(
    conversation_id: UUID,
    payload: AssistantMessageCreateRequest,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: AssistantService = Depends(get_assistant_service),
) -> AssistantMessageResponse:
    """Persist user message, retrieve org-scoped chunks, run grounded QA, and persist response."""
    return await service.send_message(current_user, conversation_id, payload)


@router.post(
    "/conversations/{conversation_id}/stream",
    summary="Send a question and stream grounded assistant events over SSE",
)
async def stream_message(
    conversation_id: UUID,
    payload: AssistantMessageCreateRequest,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    service: AssistantService = Depends(get_assistant_service),
) -> StreamingResponse:
    """Persist user message before streaming SSE frames (sources, delta, done, error)."""
    (
        conversation_row,
        user_row,
        history,
        effective_candidate_id,
        extra_query_context,
        job_context,
    ) = await service.prepare_stream(current_user, conversation_id, payload)

    return StreamingResponse(
        service.stream_events(
            current_user=current_user,
            conversation_row=conversation_row,
            user_row=user_row,
            history=history,
            payload=payload,
            effective_candidate_id=effective_candidate_id,
            extra_query_context=extra_query_context,
            job_context=job_context,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
