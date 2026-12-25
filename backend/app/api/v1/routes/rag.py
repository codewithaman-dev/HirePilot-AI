"""Organization-scoped RAG indexing, status, chunk cleanup, and semantic search routes."""

from __future__ import annotations

from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.audit import AuditService, get_audit_service
from app.core.config import Settings, get_settings
from app.core.permissions import Permission, require_permission
from app.core.security import CurrentUser
from app.core.supabase import SupabaseClient, SupabaseConfigError, SupabaseRequestError, get_supabase_client
from app.models.entities import ActorType, TableName
from app.rag.embeddings import EmbeddingError
from app.rag.ingestion import ResumeRagIngestionService
from app.rag.retriever import PgVectorResumeRetriever
from app.schemas.assistant import (
    RagBatchIndexRequest,
    RagDeleteChunksResponse,
    RagIndexResumeRequest,
)
from app.schemas.rag import (
    RagBatchIndexResponse,
    RagIndexResponse,
    RagSearchRequest,
    RagSearchResponse,
    RagStatusResponse,
)
from app.services.assistant_service import (
    build_job_query_context,
    map_embedding_error_to_http,
    verify_org_entity,
)

router = APIRouter(prefix="/rag", tags=["RAG"])


def get_rag_ingestion_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
    settings: Settings = Depends(get_settings),
) -> ResumeRagIngestionService:
    """FastAPI dependency returning the organization-scoped RAG ingestion service."""
    return ResumeRagIngestionService(supabase=supabase, settings=settings)


def get_rag_retriever(
    supabase: SupabaseClient = Depends(get_supabase_client),
    settings: Settings = Depends(get_settings),
) -> PgVectorResumeRetriever:
    """FastAPI dependency returning the pgvector semantic resume retriever."""
    return PgVectorResumeRetriever(supabase=supabase, settings=settings)


def _require_org_id(current_user: CurrentUser) -> UUID:
    if current_user.organization_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Active organization context is required",
        )
    return current_user.organization_id


def _parse_iso_datetime(value: str | datetime | None) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value
    raw = str(value).strip()
    if not raw:
        return None
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None


@router.get(
    "/status",
    response_model=RagStatusResponse,
    summary="Get RAG indexing coverage and embedding configuration for the active organization",
)
async def get_rag_status(
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    supabase: SupabaseClient = Depends(get_supabase_client),
    settings: Settings = Depends(get_settings),
) -> RagStatusResponse:
    """Return counts of indexed/unindexed/failed resumes, chunk count, and embedding model info."""
    org_id = _require_org_id(current_user)
    resume_rows = await supabase.select_all(
        TableName.RESUMES.value,
        select="id,rag_status,rag_chunk_count,rag_indexed_at,rag_embedding_model,rag_embedding_dimensions",
        filters={"organization_id": f"eq.{org_id}"},
        use_service_role=True,
    )

    indexed_resumes = 0
    not_indexed_resumes = 0
    failed_resumes = 0
    chunk_sum_from_resumes = 0
    last_indexed_dt: datetime | None = None

    for row in resume_rows:
        rag_status = str(row.get("rag_status") or "not_indexed")
        if rag_status == "indexed":
            indexed_resumes += 1
        elif rag_status == "failed":
            failed_resumes += 1
        else:
            not_indexed_resumes += 1
        chunk_sum_from_resumes += int(row.get("rag_chunk_count") or 0)
        ts = _parse_iso_datetime(row.get("rag_indexed_at"))
        if ts is not None and (last_indexed_dt is None or ts > last_indexed_dt):
            last_indexed_dt = ts

    try:
        total_chunks = await supabase.count(
            TableName.RESUME_CHUNKS.value,
            filters={"organization_id": f"eq.{org_id}"},
            use_service_role=True,
        )
    except (SupabaseRequestError, SupabaseConfigError, AttributeError):
        total_chunks = chunk_sum_from_resumes

    return RagStatusResponse(
        total_resumes=len(resume_rows),
        indexed_resumes=indexed_resumes,
        not_indexed_resumes=not_indexed_resumes,
        failed_resumes=failed_resumes,
        total_chunks=total_chunks,
        embedding_model=settings.gemini_embedding_model,
        embedding_dimensions=settings.gemini_embedding_dimensions,
        last_indexed_at=last_indexed_dt,
    )


@router.post(
    "/resumes/{resume_id}/index",
    response_model=RagIndexResponse,
    summary="Chunk and embed a single resume into pgvector",
)
async def index_resume(
    resume_id: UUID,
    force: bool = Query(default=False),
    payload: RagIndexResumeRequest | None = None,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_WRITE)),
    supabase: SupabaseClient = Depends(get_supabase_client),
    audit: AuditService = Depends(get_audit_service),
    ingestion: ResumeRagIngestionService = Depends(get_rag_ingestion_service),
) -> RagIndexResponse:
    """Index a single organization-owned resume into resume_chunks."""
    org_id = _require_org_id(current_user)
    await verify_org_entity(
        supabase,
        current_user,
        table=TableName.RESUMES.value,
        entity_id=resume_id,
        label="Resume",
    )
    effective_force = bool(force or (payload.force if payload else False))
    try:
        result = await ingestion.index_resume(org_id, resume_id, force=effective_force)
    except EmbeddingError as exc:
        raise map_embedding_error_to_http(exc) from exc

    await audit.record_safe(
        organization_id=org_id,
        actor_id=current_user.user_id,
        actor_type=ActorType.USER.value,
        action="rag.resume_indexed",
        entity_type="resume",
        entity_id=resume_id,
        details={
            "rag_status": result.rag_status,
            "chunk_count": result.chunk_count,
            "skipped": result.skipped,
            "embedding_model": result.embedding_model,
        },
    )
    return result


@router.post(
    "/index-all",
    response_model=RagBatchIndexResponse,
    summary="Batch index organization resumes into pgvector",
)
async def index_all_resumes(
    payload: RagBatchIndexRequest | None = None,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_WRITE)),
    supabase: SupabaseClient = Depends(get_supabase_client),
    audit: AuditService = Depends(get_audit_service),
    settings: Settings = Depends(get_settings),
    ingestion: ResumeRagIngestionService = Depends(get_rag_ingestion_service),
) -> RagBatchIndexResponse:
    """Index up to `limit` unindexed (or all when `force=true`) resumes in the active organization."""
    org_id = _require_org_id(current_user)
    req = payload or RagBatchIndexRequest()

    resume_rows = await supabase.select_all(
        TableName.RESUMES.value,
        select="id,rag_status,rag_chunk_count,created_at",
        filters={"organization_id": f"eq.{org_id}"},
        order="created_at.desc",
        use_service_role=True,
    )

    if req.force:
        candidates_to_index = resume_rows[: req.limit]
    else:
        candidates_to_index = [
            row
            for row in resume_rows
            if str(row.get("rag_status") or "not_indexed") != "indexed"
        ][: req.limit]

    results: list[RagIndexResponse] = []
    indexed = 0
    failed = 0
    skipped = 0
    total_chunks = 0

    for row in candidates_to_index:
        rid = UUID(str(row["id"]))
        try:
            res = await ingestion.index_resume(org_id, rid, force=req.force)
        except EmbeddingError as exc:
            if exc.code == "gemini_not_configured":
                raise map_embedding_error_to_http(exc) from exc
            res = RagIndexResponse(
                resume_id=rid,
                candidate_id=None,
                rag_status="failed",
                chunk_count=0,
                embedding_model=settings.gemini_embedding_model,
                embedding_dimensions=settings.gemini_embedding_dimensions,
                indexed_at=datetime.now(timezone.utc),
                skipped=False,
                error=exc.code,
            )
        results.append(res)
        if res.skipped:
            skipped += 1
        elif res.rag_status == "indexed":
            indexed += 1
            total_chunks += res.chunk_count
        else:
            failed += 1

    await audit.record_safe(
        organization_id=org_id,
        actor_id=current_user.user_id,
        actor_type=ActorType.USER.value,
        action="rag.batch_indexed",
        entity_type="organization",
        entity_id=org_id,
        details={
            "force": req.force,
            "limit": req.limit,
            "indexed": indexed,
            "failed": failed,
            "skipped": skipped,
            "total_chunks": total_chunks,
        },
    )

    return RagBatchIndexResponse(
        indexed=indexed,
        failed=failed,
        skipped=skipped,
        total_chunks=total_chunks,
        embedding_model=settings.gemini_embedding_model,
        embedding_dimensions=settings.gemini_embedding_dimensions,
        results=results,
    )


@router.delete(
    "/resumes/{resume_id}/chunks",
    response_model=RagDeleteChunksResponse,
    summary="Delete indexed vector chunks for a resume",
)
async def delete_resume_chunks(
    resume_id: UUID,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_DELETE)),
    supabase: SupabaseClient = Depends(get_supabase_client),
    audit: AuditService = Depends(get_audit_service),
    ingestion: ResumeRagIngestionService = Depends(get_rag_ingestion_service),
) -> RagDeleteChunksResponse:
    """Remove all resume_chunks for an organization-owned resume and reset its RAG status."""
    org_id = _require_org_id(current_user)
    await verify_org_entity(
        supabase,
        current_user,
        table=TableName.RESUMES.value,
        entity_id=resume_id,
        label="Resume",
    )

    deleted_chunks = await ingestion.delete_resume_chunks(org_id, resume_id)
    try:
        await supabase.update(
            TableName.RESUMES.value,
            filters={"id": f"eq.{resume_id}", "organization_id": f"eq.{org_id}"},
            payload={
                "rag_status": "not_indexed",
                "rag_chunk_count": 0,
                "rag_indexed_at": None,
                "rag_error": None,
            },
            returning=False,
            use_service_role=True,
        )
    except (SupabaseRequestError, SupabaseConfigError):
        pass

    await audit.record_safe(
        organization_id=org_id,
        actor_id=current_user.user_id,
        actor_type=ActorType.USER.value,
        action="rag.chunks_deleted",
        entity_type="resume",
        entity_id=resume_id,
        details={"deleted_chunks": deleted_chunks},
    )
    return RagDeleteChunksResponse(resume_id=resume_id, deleted_chunks=deleted_chunks)


@router.post(
    "/search",
    response_model=RagSearchResponse,
    summary="Run organization-scoped semantic vector search across resume chunks",
)
async def semantic_search(
    payload: RagSearchRequest,
    current_user: CurrentUser = Depends(require_permission(Permission.CANDIDATES_READ)),
    supabase: SupabaseClient = Depends(get_supabase_client),
    retriever: PgVectorResumeRetriever = Depends(get_rag_retriever),
) -> RagSearchResponse:
    """Search resume chunks via pgvector cosine similarity with strict tenant isolation."""
    org_id = _require_org_id(current_user)
    extra_query_context: str | None = None

    if payload.candidate_id is not None:
        await verify_org_entity(
            supabase,
            current_user,
            table=TableName.CANDIDATES.value,
            entity_id=payload.candidate_id,
            label="Candidate",
        )
    if payload.resume_id is not None:
        await verify_org_entity(
            supabase,
            current_user,
            table=TableName.RESUMES.value,
            entity_id=payload.resume_id,
            label="Resume",
        )
    if payload.job_id is not None:
        job_row = await verify_org_entity(
            supabase,
            current_user,
            table=TableName.JOBS.value,
            entity_id=payload.job_id,
            label="Job",
            select="id,organization_id,title,required_skills,preferred_skills",
        )
        extra_query_context, _ = build_job_query_context(job_row)

    try:
        return await retriever.search(
            org_id,
            payload.query,
            top_k=payload.top_k,
            min_similarity=payload.min_similarity,
            candidate_id=payload.candidate_id,
            resume_id=payload.resume_id,
            skills=payload.skills or None,
            extra_query_context=extra_query_context,
        )
    except EmbeddingError as exc:
        raise map_embedding_error_to_http(exc) from exc
