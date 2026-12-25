"""Typed, Pydantic-validated, permission-aware recruitment tools for LangGraph agents."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta, timezone
import logging
import re
import time
from typing import Any
from uuid import UUID, uuid4

from fastapi import HTTPException
import httpx
from pydantic import BaseModel, Field, ValidationError

from app.core.audit import AuditService
from app.core.config import Settings, get_settings
from app.core.permissions import Permission, ROLE_PERMISSION_MATRIX, has_permission
from app.core.security import CurrentUser
from app.core.supabase import SupabaseClient, SupabaseConfigError, SupabaseRequestError
from app.models.entities import ApprovalStatus, InterviewStatus, TableName
from app.rag.retriever import PgVectorResumeRetriever
from app.schemas.agent import (
    TOOL_ARG_SCHEMAS,
    AgentToolMetadata,
    ApprovalCheckpointItem,
    CandidateCardItem,
    CheckCalendarArgs,
    CreateInterviewArgs,
    GetCandidateDetailsArgs,
    ListJobsArgs,
    MatchJobDescriptionArgs,
    SearchCandidatesArgs,
    SearchResumeKnowledgeArgs,
    SendEmailArgs,
    ToolActivityItem,
    ToolStepStatus,
)
from app.schemas.rag import AssistantCitation
from app.services.candidate_matching_engine import score_candidate_against_job
from app.services.candidate_service import CandidateService
from app.services.job_service import coerce_float, coerce_str_list, fetch_job_for_org
from app.tools.adapters import (
    CalendarAdapter,
    EmailAdapter,
    ProviderError,
    compute_approval_payload_hash,
    get_calendar_adapter,
    get_email_adapter,
    normalize_to_utc,
)
from app.tools.base import ControlledToolRegistry, ToolDefinition, ToolExecutionResult

logger = logging.getLogger(__name__)

_SECRET_KEYS: frozenset[str] = frozenset(
    {
        "api_key",
        "apikey",
        "access_token",
        "refresh_token",
        "token",
        "secret",
        "password",
        "authorization",
        "cookie",
        "service_role",
        "service_role_key",
        "jwt",
    }
)
_PII_REDACT_KEYS: frozenset[str] = frozenset(
    {
        "email",
        "to_email",
        "recipient",
        "phone",
        "mobile",
    }
)
_EMAIL_INLINE_RE = re.compile(r"([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*(@[A-Za-z0-9.-]+\.[A-Za-z]{2,})")
_GENERIC_SEARCH_TERMS: frozenset[str] = frozenset(
    {"all", "*", "any", "candidates", "candidate", "list", "show", "find", "me"}
)
_APPROVAL_GATED_TOOLS: frozenset[str] = frozenset({"check_calendar", "create_interview", "send_email"})
_TOOL_PERMISSIONS: dict[str, tuple[Permission, ...]] = {
    "search_candidates": (Permission.CANDIDATES_READ,),
    "get_candidate_details": (Permission.CANDIDATES_READ,),
    "match_job_description": (Permission.CANDIDATES_READ, Permission.JOBS_READ),
    "search_resume_knowledge": (Permission.CANDIDATES_READ,),
    "list_jobs": (Permission.JOBS_READ,),
    "check_calendar": (Permission.CANDIDATES_READ, Permission.CANDIDATES_WRITE),
    "create_interview": (Permission.CANDIDATES_WRITE,),
    "send_email": (Permission.CANDIDATES_WRITE,),
}


class ToolExecutionError(Exception):
    """Base error raised by recruitment tool handlers."""


class ToolValidationError(ToolExecutionError):
    """Raised when tool arguments or referenced entities fail validation."""


class ToolPermissionError(ToolExecutionError):
    """Raised when an actor lacks RBAC permission for a tool."""


class ToolTimeoutError(ToolExecutionError):
    """Raised when a tool execution exceeds its timeout budget."""

    def __init__(self, message: str, *, retries: int = 0) -> None:
        super().__init__(message)
        self.retries = retries


class _ToolFailedError(ToolExecutionError):
    """Internal wrapper preserving retry counts for logging/telemetry."""

    def __init__(self, message: str, *, retries: int = 0) -> None:
        super().__init__(message)
        self.retries = retries


class RecruitmentToolOutcome(BaseModel):
    """Structured outcome returned by invoke_recruitment_tool for graph state updates."""

    activity: ToolActivityItem
    output: dict[str, Any] = Field(default_factory=dict)
    candidate_cards: list[CandidateCardItem] = Field(default_factory=list)
    sources: list[AssistantCitation] = Field(default_factory=list)
    approval_request: ApprovalCheckpointItem | None = None


def _mask_emails_in_text(text: str) -> str:
    return _EMAIL_INLINE_RE.sub(r"\1***\2", text)


def redact_for_logs(data: Any, *, max_str: int = 300, _depth: int = 0) -> Any:
    """Redact secrets, PII fields, and oversized bodies before logging or UI summaries."""
    if _depth > 4:
        return "<truncated>"
    if isinstance(data, dict):
        cleaned: dict[str, Any] = {}
        for key, value in data.items():
            low = str(key).strip().lower()
            if low in _SECRET_KEYS:
                cleaned[str(key)] = "<redacted_secret>"
            elif low in _PII_REDACT_KEYS:
                cleaned[str(key)] = "<redacted_pii>"
            elif low == "body" and isinstance(value, str):
                cleaned[str(key)] = f"<redacted_body:{len(value)}_chars>"
            else:
                cleaned[str(key)] = redact_for_logs(value, max_str=max_str, _depth=_depth + 1)
        return cleaned
    if isinstance(data, (list, tuple)):
        return [redact_for_logs(item, max_str=max_str, _depth=_depth + 1) for item in data[:25]]
    if isinstance(data, UUID):
        return str(data)
    if isinstance(data, datetime):
        return data.isoformat()
    if isinstance(data, str):
        masked = _mask_emails_in_text(data)
        return masked if len(masked) <= max_str else f"{masked[:max_str]}..."
    return data


def is_transient_tool_error(exc: Exception) -> bool:
    """Return True only for transient errors eligible for a bounded retry."""
    if isinstance(exc, (ValidationError, ToolValidationError, ToolPermissionError, SupabaseConfigError)):
        return False
    if isinstance(exc, ProviderError):
        return exc.retryable
    if isinstance(exc, HTTPException):
        return exc.status_code == 429 or exc.status_code >= 500
    if isinstance(exc, SupabaseRequestError):
        return exc.status_code == 429 or exc.status_code >= 500
    return isinstance(
        exc,
        (asyncio.TimeoutError, TimeoutError, httpx.TimeoutException, httpx.ConnectError, httpx.NetworkError, ConnectionError),
    )


def _roles_for_permissions(permissions: tuple[Permission, ...]) -> tuple[str, ...]:
    allowed: list[str] = []
    for role in ROLE_PERMISSION_MATRIX:
        if all(
            has_permission(role, *perm.value.split(":", maxsplit=1))
            for perm in permissions
        ):
            allowed.append(role)
    return tuple(allowed)


def _check_permissions(role: str | None, tool_name: str) -> None:
    perms = _TOOL_PERMISSIONS.get(tool_name, ())
    for perm in perms:
        res, act = perm.value.split(":", maxsplit=1)
        if not has_permission(role, res, act):
            raise ToolPermissionError(f"Role '{role or 'unknown'}' lacks permission '{perm.value}'")


def _strip_context_keys(tool_input: dict[str, Any]) -> dict[str, Any]:
    return {
        k: v
        for k, v in tool_input.items()
        if k not in {"organization_id", "actor_id", "actor_role", "approval_request_id"}
    }


def _resolve_actor(tool_input: dict[str, Any], fallback_user: CurrentUser | None) -> CurrentUser:
    raw_org = tool_input.get("organization_id")
    raw_actor = tool_input.get("actor_id")
    raw_role = tool_input.get("actor_role")
    if raw_org is not None:
        org_id = UUID(str(raw_org))
        user_id = UUID(str(raw_actor)) if raw_actor else (fallback_user.user_id if fallback_user else uuid4())
        role = str(raw_role or (fallback_user.role if fallback_user else "viewer"))
        return CurrentUser(user_id=user_id, role=role, organization_id=org_id)
    if fallback_user is not None and fallback_user.organization_id is not None:
        return fallback_user
    raise ToolValidationError("organization_id is required to execute recruitment tools")


def _parse_args(tool_name: str, raw_args: dict[str, Any]) -> BaseModel:
    schema = TOOL_ARG_SCHEMAS.get(tool_name)
    if schema is None:
        raise ToolValidationError(f"Unsupported tool: {tool_name}")
    try:
        return schema.model_validate(raw_args)
    except ValidationError as exc:
        first_msg = exc.errors()[0].get("msg", "Invalid tool arguments") if exc.errors() else str(exc)
        raise ToolValidationError(first_msg) from exc


async def _run_with_timeout_and_retry(
    operation: Callable[[], Awaitable[dict[str, Any]]],
    *,
    timeout_seconds: float,
    max_retries: int,
) -> tuple[dict[str, Any], int]:
    attempts = max(0, min(int(max_retries), 1)) + 1
    last_retries = 0
    for attempt in range(attempts):
        last_retries = attempt
        try:
            result = await asyncio.wait_for(operation(), timeout=timeout_seconds)
            return result, attempt
        except (asyncio.TimeoutError, TimeoutError) as exc:
            if attempt + 1 < attempts:
                await asyncio.sleep(0.05)
                continue
            raise ToolTimeoutError(f"Tool execution timed out after {timeout_seconds:.1f}s", retries=last_retries) from exc
        except Exception as exc:
            if is_transient_tool_error(exc) and attempt + 1 < attempts:
                await asyncio.sleep(0.05)
                continue
            if isinstance(exc, ToolExecutionError):
                raise
            if isinstance(exc, HTTPException):
                raise _ToolFailedError(str(exc.detail), retries=last_retries) from exc
            raise _ToolFailedError(str(exc), retries=last_retries) from exc
    raise _ToolFailedError("Tool execution exhausted retries", retries=last_retries)


async def _require_org_row(
    supabase: SupabaseClient,
    table: str,
    organization_id: UUID,
    entity_id: UUID,
    label: str,
) -> dict[str, Any]:
    rows = await supabase.select(
        table,
        select="*",
        filters={"id": f"eq.{entity_id}", "organization_id": f"eq.{organization_id}"},
        limit=1,
        use_service_role=True,
    )
    if not rows:
        raise ToolValidationError(f"{label} not found in active organization")
    return rows[0]


def _candidate_card_from_row(row: dict[str, Any], *, match_score: float | None = None) -> CandidateCardItem:
    return CandidateCardItem(
        id=UUID(str(row["id"])),
        full_name=str(row.get("full_name") or "Unknown Candidate"),
        current_title=row.get("current_title"),
        location=row.get("location"),
        years_experience=coerce_float(row.get("years_experience")),
        pipeline_stage=str(row.get("pipeline_stage") or "new"),
        skills=coerce_str_list(row.get("skills"))[:10],
        match_score=match_score,
        summary=(str(row["summary"])[:220] if row.get("summary") else None),
    )


def _summarize_result(tool_name: str, output: dict[str, Any]) -> dict[str, Any]:
    summary: dict[str, Any] = {}
    if "count" in output:
        summary["count"] = output["count"]
    if "total" in output:
        summary["total"] = output["total"]
    if "candidate" in output and isinstance(output["candidate"], dict):
        summary["candidate_name"] = output["candidate"].get("full_name")
        summary["pipeline_stage"] = output["candidate"].get("pipeline_stage")
    if "job_title" in output:
        summary["job_title"] = output["job_title"]
    if "is_mock" in output:
        summary["is_mock"] = bool(output["is_mock"])
    if "provider" in output:
        summary["provider"] = output["provider"]
    if "delivered" in output:
        summary["delivered"] = bool(output["delivered"])
    if "suggested_slots" in output and isinstance(output["suggested_slots"], list):
        summary["suggested_slots_count"] = len(output["suggested_slots"])
    if "message" in output:
        summary["message"] = str(output["message"])[:220]
    if not summary:
        summary = redact_for_logs(output)
    return summary


def build_recruitment_tool_registry(
    *,
    supabase: SupabaseClient,
    settings: Settings | None = None,
    current_user: CurrentUser | None = None,
    calendar_adapter: CalendarAdapter | None = None,
    email_adapter: EmailAdapter | None = None,
    retriever: Any = None,
    audit: AuditService | None = None,
    timeout_seconds: float = 10.0,
    max_retries: int = 1,
) -> tuple[ControlledToolRegistry, dict[str, AgentToolMetadata]]:
    """Register all 8 typed, permission-aware, org-isolated recruitment tools."""
    resolved_settings = settings or get_settings()
    resolved_audit = audit or AuditService(supabase=supabase)
    resolved_calendar = calendar_adapter or get_calendar_adapter()
    resolved_email = email_adapter or get_email_adapter()
    resolved_retriever = retriever or PgVectorResumeRetriever(supabase=supabase, settings=resolved_settings)
    candidate_service = CandidateService(supabase=supabase, audit=resolved_audit)
    registry = ControlledToolRegistry()
    metadata: dict[str, AgentToolMetadata] = {}

    def _register(
        name: str,
        description: str,
        handler: Callable[[CurrentUser, BaseModel, dict[str, Any]], Awaitable[dict[str, Any]]],
        *,
        requires_approval: bool = False,
        provider_mode: str = "local",
        provider: str | None = None,
    ) -> None:
        roles = _roles_for_permissions(_TOOL_PERMISSIONS[name])

        async def _wrapped(tool_input: dict[str, Any]) -> dict[str, Any]:
            actor = _resolve_actor(tool_input, current_user)
            _check_permissions(actor.role, name)
            parsed = _parse_args(name, _strip_context_keys(tool_input))
            output, retries = await _run_with_timeout_and_retry(
                lambda: handler(actor, parsed, tool_input),
                timeout_seconds=timeout_seconds,
                max_retries=max_retries,
            )
            output["_retries"] = retries
            return output

        registry.register(
            ToolDefinition(
                name=name,
                description=description,
                requires_approval=requires_approval,
                allowed_roles=roles,
            ),
            _wrapped,
        )
        metadata[name] = AgentToolMetadata(
            name=name,
            description=description,
            requires_approval=requires_approval,
            allowed_roles=list(roles),
            provider_mode=provider_mode,  # type: ignore[arg-type]
            provider=provider,
        )

    async def _search_candidates(actor: CurrentUser, args: BaseModel, _: dict[str, Any]) -> dict[str, Any]:
        assert isinstance(args, SearchCandidatesArgs)
        listing = await candidate_service.list_candidates(
            actor,
            pipeline_stage=args.pipeline_stage,
            page=1,
            page_size=100,
        )
        q_lower = args.query.lower()
        q_tokens = [tok for tok in re.split(r"[^a-z0-9+#.]+", q_lower) if len(tok) > 1 and tok not in _GENERIC_SEARCH_TERMS]
        req_skills = [s.lower() for s in args.skills]

        scored: list[tuple[int, CandidateCardItem]] = []
        for item in listing.items:
            if args.min_experience is not None and (item.years_experience or 0.0) < args.min_experience:
                continue
            cand_skills_low = [s.lower() for s in item.skills]
            if req_skills and not all(any(rs in cs for cs in cand_skills_low) for rs in req_skills):
                continue
            haystack = " ".join(
                [
                    item.full_name,
                    item.current_title or "",
                    item.location or "",
                    item.summary or "",
                    " ".join(item.skills),
                ]
            ).lower()
            score = 0
            if q_lower in _GENERIC_SEARCH_TERMS:
                score = 1
            elif q_lower in haystack:
                score = 10 + len(q_tokens)
            elif q_tokens:
                score = sum(1 for tok in q_tokens if tok in haystack)
            if score == 0:
                continue
            card = CandidateCardItem(
                id=item.id,
                full_name=item.full_name,
                current_title=item.current_title,
                location=item.location,
                years_experience=item.years_experience,
                pipeline_stage=item.pipeline_stage,
                skills=item.skills[:10],
                summary=(item.summary[:220] if item.summary else None),
            )
            scored.append((score, card))

        scored.sort(key=lambda pair: (-pair[0], -(pair[1].years_experience or 0.0), pair[1].full_name.lower()))
        cards = [pair[1] for pair in scored[: args.limit]]
        return {
            "query": args.query,
            "count": len(cards),
            "candidates": [c.model_dump(mode="json") for c in cards],
            "_candidate_cards": cards,
        }

    async def _get_candidate_details(actor: CurrentUser, args: BaseModel, _: dict[str, Any]) -> dict[str, Any]:
        assert isinstance(args, GetCandidateDetailsArgs)
        detail = await candidate_service.get_candidate(actor, args.candidate_id)
        card = CandidateCardItem(
            id=detail.id,
            full_name=detail.full_name,
            current_title=detail.current_title,
            location=detail.location,
            years_experience=detail.years_experience,
            pipeline_stage=detail.pipeline_stage,
            skills=detail.skills[:12],
            summary=(detail.summary[:300] if detail.summary else None),
        )
        safe_profile = {
            "id": str(detail.id),
            "full_name": detail.full_name,
            "current_title": detail.current_title,
            "location": detail.location,
            "years_experience": detail.years_experience,
            "pipeline_stage": detail.pipeline_stage,
            "skills": detail.skills,
            "summary": detail.summary,
            "work_history": [w.model_dump(mode="json") for w in detail.work_history[:5]],
            "education": [e.model_dump(mode="json") for e in detail.education[:5]],
            "resume_count": len(detail.resumes),
            "has_email": bool(detail.email),
            "has_phone": bool(detail.phone),
        }
        return {"candidate": safe_profile, "_candidate_cards": [card]}

    async def _match_job_description(actor: CurrentUser, args: BaseModel, _: dict[str, Any]) -> dict[str, Any]:
        assert isinstance(args, MatchJobDescriptionArgs)
        org_id = actor.organization_id
        assert org_id is not None
        job = await fetch_job_for_org(supabase, actor, args.job_id)

        candidates = await supabase.select_all(
            TableName.CANDIDATES.value,
            select="*",
            filters={"organization_id": f"eq.{org_id}"},
            use_service_role=True,
        )
        if args.candidate_ids:
            allowed_ids = {str(cid) for cid in args.candidate_ids}
            candidates = [c for c in candidates if str(c.get("id")) in allowed_ids]

        existing_matches = await supabase.select_all(
            TableName.CANDIDATE_JOB_MATCHES.value,
            select="*",
            filters={"organization_id": f"eq.{org_id}", "job_id": f"eq.{args.job_id}"},
            use_service_role=True,
        )
        existing_by_cand = {str(r["candidate_id"]): r for r in existing_matches}

        resumes = await supabase.select_all(
            TableName.RESUMES.value,
            select="id,candidate_id,raw_text,created_at",
            filters={"organization_id": f"eq.{org_id}"},
            order="created_at.desc",
            use_service_role=True,
        )
        resume_by_cand: dict[str, dict[str, Any]] = {}
        for r in resumes:
            cid = str(r.get("candidate_id") or "")
            if cid and cid not in resume_by_cand:
                resume_by_cand[cid] = r

        ranked: list[tuple[float, dict[str, Any], CandidateCardItem]] = []
        for cand in candidates:
            cid_str = str(cand["id"])
            existing = existing_by_cand.get(cid_str)
            if existing:
                score = float(existing.get("overall_score") or 0.0)
                match_summary = {
                    "candidate_id": cid_str,
                    "candidate_name": cand.get("full_name"),
                    "overall_score": score,
                    "required_skills_matched": coerce_str_list(existing.get("required_skills_matched")),
                    "missing_required_skills": coerce_str_list(existing.get("missing_required_skills")),
                    "explanation": str(existing.get("explanation") or "")[:300],
                    "source": "persisted_match",
                }
            else:
                res = resume_by_cand.get(cid_str)
                computed = score_candidate_against_job(
                    job,
                    cand,
                    resume_text=str(res.get("raw_text") or "") if res else "",
                    resume_id=res.get("id") if res else None,
                )
                score = float(computed.overall_score)
                match_summary = {
                    "candidate_id": cid_str,
                    "candidate_name": cand.get("full_name"),
                    "overall_score": score,
                    "required_skills_matched": computed.required_skills_matched,
                    "missing_required_skills": computed.missing_required_skills,
                    "explanation": computed.explanation[:300],
                    "source": "computed_read_only",
                }
            card = _candidate_card_from_row(cand, match_score=round(score, 1))
            ranked.append((score, match_summary, card))

        ranked.sort(key=lambda item: (-item[0], item[2].full_name.lower()))
        top = ranked[: args.top_k]
        return {
            "job_id": str(args.job_id),
            "job_title": str(job.get("title") or ""),
            "count": len(top),
            "matches": [item[1] for item in top],
            "_candidate_cards": [item[2] for item in top],
        }

    async def _search_resume_knowledge(actor: CurrentUser, args: BaseModel, _: dict[str, Any]) -> dict[str, Any]:
        assert isinstance(args, SearchResumeKnowledgeArgs)
        org_id = actor.organization_id
        assert org_id is not None
        if args.candidate_id is not None:
            await _require_org_row(supabase, TableName.CANDIDATES.value, org_id, args.candidate_id, "Candidate")
        extra_context: str | None = None
        if args.job_id is not None:
            job = await _require_org_row(supabase, TableName.JOBS.value, org_id, args.job_id, "Job")
            extra_context = f"{job.get('title', '')} {' '.join(coerce_str_list(job.get('required_skills')))}"

        rag_resp = await resolved_retriever.search(
            org_id,
            args.query,
            top_k=args.top_k,
            min_similarity=args.min_similarity,
            candidate_id=args.candidate_id,
            extra_query_context=extra_context,
        )
        citations = [
            AssistantCitation(
                citation_index=idx,
                chunk_id=hit.id,
                resume_id=hit.resume_id,
                candidate_id=hit.candidate_id,
                candidate_name=hit.candidate_name,
                candidate_title=hit.candidate_title,
                resume_file_name=hit.resume_file_name,
                chunk_index=hit.chunk_index,
                similarity=hit.similarity,
                excerpt=hit.excerpt,
                embedding_model=hit.embedding_model,
            )
            for idx, hit in enumerate(rag_resp.results, start=1)
        ]
        return {
            "query": args.query,
            "count": len(citations),
            "embedding_model": rag_resp.embedding_model,
            "results": [
                {
                    "citation_index": c.citation_index,
                    "candidate_id": str(c.candidate_id) if c.candidate_id else None,
                    "candidate_name": c.candidate_name,
                    "similarity": round(c.similarity, 3),
                    "excerpt": c.excerpt,
                }
                for c in citations
            ],
            "_sources": citations,
        }

    async def _list_jobs(actor: CurrentUser, args: BaseModel, _: dict[str, Any]) -> dict[str, Any]:
        assert isinstance(args, ListJobsArgs)
        org_id = actor.organization_id
        assert org_id is not None
        filters: dict[str, str] = {"organization_id": f"eq.{org_id}"}
        if args.status:
            filters["status"] = f"eq.{args.status}"
        rows = await supabase.select_all(
            TableName.JOBS.value,
            select="id,organization_id,title,department,location,employment_type,status,required_skills,preferred_skills,minimum_experience,created_at",
            filters=filters,
            order="created_at.desc",
            use_service_role=True,
        )
        search_q = args.search.lower().strip() if args.search else None
        jobs: list[dict[str, Any]] = []
        for row in rows:
            req_skills = coerce_str_list(row.get("required_skills"))
            if search_q:
                haystack = " ".join(
                    [
                        str(row.get("title") or ""),
                        str(row.get("department") or ""),
                        str(row.get("location") or ""),
                        " ".join(req_skills),
                    ]
                ).lower()
                if search_q not in haystack:
                    continue
            jobs.append(
                {
                    "id": str(row["id"]),
                    "title": str(row.get("title") or ""),
                    "department": row.get("department"),
                    "location": row.get("location"),
                    "employment_type": row.get("employment_type"),
                    "status": str(row.get("status") or "draft"),
                    "required_skills": req_skills[:10],
                    "minimum_experience": coerce_float(row.get("minimum_experience")),
                }
            )
            if len(jobs) >= args.limit:
                break
        return {"count": len(jobs), "jobs": jobs}

    async def _check_calendar(actor: CurrentUser, args: BaseModel, _: dict[str, Any]) -> dict[str, Any]:
        assert isinstance(args, CheckCalendarArgs)
        org_id = actor.organization_id
        assert org_id is not None
        if args.candidate_id is not None:
            await _require_org_row(supabase, TableName.CANDIDATES.value, org_id, args.candidate_id, "Candidate")

        events = await supabase.select_all(
            TableName.INTERVIEW_EVENTS.value,
            select="scheduled_start,scheduled_end,status,candidate_id",
            filters={"organization_id": f"eq.{org_id}"},
            use_service_role=True,
        )
        busy_windows: list[tuple[datetime, datetime]] = []
        for ev in events:
            if str(ev.get("status") or "scheduled") == InterviewStatus.CANCELLED.value:
                continue
            try:
                s = datetime.fromisoformat(str(ev["scheduled_start"]).replace("Z", "+00:00"))
                e = datetime.fromisoformat(str(ev["scheduled_end"]).replace("Z", "+00:00"))
                busy_windows.append((s, e))
            except Exception:
                continue

        return await resolved_calendar.check_availability(
            start_after=args.start_after,
            end_before=args.end_before,
            duration_minutes=args.duration_minutes,
            busy_windows=busy_windows,
        )

    async def _create_interview(actor: CurrentUser, args: BaseModel, tool_input: dict[str, Any]) -> dict[str, Any]:
        assert isinstance(args, CreateInterviewArgs)
        org_id = actor.organization_id
        assert org_id is not None
        cand = await _require_org_row(supabase, TableName.CANDIDATES.value, org_id, args.candidate_id, "Candidate")
        job_title = None
        if args.job_id is not None:
            job = await _require_org_row(supabase, TableName.JOBS.value, org_id, args.job_id, "Job")
            job_title = str(job.get("title") or "")

        cal_event = await resolved_calendar.create_event(
            title=f"Interview: {cand.get('full_name', 'Candidate')}" + (f" — {job_title}" if job_title else ""),
            start=args.scheduled_start,
            end=args.scheduled_end,
            attendees=[str(cand["email"])] if cand.get("email") else [],
            meeting_link=args.meeting_link,
            description=args.notes,
        )
        is_demo = bool(cal_event.get("is_demo_event", cal_event.get("is_mock", True)))
        cal_provider = str(cal_event.get("calendar_provider") or ("demo_calendar" if is_demo else resolved_calendar.provider))
        row = {
            "organization_id": str(org_id),
            "candidate_id": str(args.candidate_id),
            "job_id": str(args.job_id) if args.job_id else None,
            "approval_request_id": (
                str(tool_input["approval_request_id"]) if tool_input.get("approval_request_id") else None
            ),
            "scheduled_start": normalize_to_utc(args.scheduled_start).isoformat(),
            "scheduled_end": normalize_to_utc(args.scheduled_end).isoformat(),
            "timezone": "UTC",
            "interview_type": args.interview_type,
            "meeting_link": args.meeting_link,
            "calendar_provider": cal_provider,
            "external_event_id": cal_event.get("external_event_id"),
            "external_event_url": cal_event.get("external_event_url"),
            "is_demo_event": is_demo,
            "status": InterviewStatus.SCHEDULED.value,
            "notes": args.notes,
            "created_by": str(actor.user_id),
        }
        inserted = await supabase.insert(
            TableName.INTERVIEW_EVENTS.value,
            row,
            returning=True,
            use_service_role=True,
        )
        return {
            "interview_event": inserted[0] if inserted else row,
            "calendar_event": cal_event,
            "is_mock": bool(cal_event["is_mock"]),
            "is_demo_event": is_demo,
            "provider": cal_event["provider"],
            "calendar_provider": cal_provider,
            "message": cal_event["message"],
        }

    async def _send_email(actor: CurrentUser, args: BaseModel, _: dict[str, Any]) -> dict[str, Any]:
        assert isinstance(args, SendEmailArgs)
        org_id = actor.organization_id
        assert org_id is not None
        cand = await _require_org_row(supabase, TableName.CANDIDATES.value, org_id, args.candidate_id, "Candidate")
        result = await resolved_email.send_email(
            to_email=cand.get("email"),
            subject=args.subject,
            body=args.body,
            purpose=args.purpose,
        )
        return result

    _register(
        "search_candidates",
        "Search organization candidates by keywords, skills, pipeline stage, and minimum experience.",
        _search_candidates,
        provider_mode="local",
    )
    _register(
        "get_candidate_details",
        "Retrieve full non-protected profile details for a single organization candidate.",
        _get_candidate_details,
        provider_mode="local",
    )
    _register(
        "match_job_description",
        "Rank organization candidates against a job description using the deterministic matching rubric.",
        _match_job_description,
        provider_mode="local",
    )
    _register(
        "search_resume_knowledge",
        "Search indexed resume chunks using organization-scoped pgvector similarity retrieval.",
        _search_resume_knowledge,
        provider_mode="local",
    )
    _register(
        "list_jobs",
        "List job requisitions in the active organization with optional status and keyword filters.",
        _list_jobs,
        provider_mode="local",
    )
    _register(
        "check_calendar",
        "Check interview availability slots (approval-gated; uses honest mock calendar when unconfigured).",
        _check_calendar,
        requires_approval=True,
        provider_mode=resolved_calendar.provider_mode,
        provider=resolved_calendar.provider,
    )
    _register(
        "create_interview",
        "Schedule a candidate interview after human approval (uses honest mock calendar when unconfigured).",
        _create_interview,
        requires_approval=True,
        provider_mode=resolved_calendar.provider_mode,
        provider=resolved_calendar.provider,
    )
    _register(
        "send_email",
        "Send candidate email outreach after human approval (uses honest mock email when unconfigured).",
        _send_email,
        requires_approval=True,
        provider_mode=resolved_email.provider_mode,
        provider=resolved_email.provider,
    )
    return registry, metadata


async def _create_pending_approval_checkpoint(
    *,
    supabase: SupabaseClient,
    current_user: CurrentUser,
    tool_name: str,
    validated_args: BaseModel,
    meta: AgentToolMetadata,
) -> ApprovalCheckpointItem:
    org_id = current_user.organization_id
    assert org_id is not None

    args_dict = validated_args.model_dump(mode="json")
    target_entity_type = "candidate"
    target_entity_id: UUID | None = None
    target_label: str | None = None
    recipient: str | None = None
    job_id_str: str | None = None
    proposed_start: str | None = None
    proposed_end: str | None = None

    if args_dict.get("candidate_id"):
        cand_id = UUID(str(args_dict["candidate_id"]))
        cand = await _require_org_row(supabase, TableName.CANDIDATES.value, org_id, cand_id, "Candidate")
        target_entity_id = cand_id
        target_label = str(cand.get("full_name") or "Candidate")
        if cand.get("email") and tool_name in {"create_interview", "send_email"}:
            recipient = str(cand["email"])
    elif tool_name == "check_calendar":
        target_entity_type = "interview"
        target_label = "Interview calendar availability"

    if args_dict.get("job_id"):
        await _require_org_row(supabase, TableName.JOBS.value, org_id, UUID(str(args_dict["job_id"])), "Job")
        job_id_str = str(args_dict["job_id"])

    if args_dict.get("scheduled_start"):
        proposed_start = normalize_to_utc(str(args_dict["scheduled_start"])).isoformat()
    elif args_dict.get("start_after"):
        proposed_start = normalize_to_utc(str(args_dict["start_after"])).isoformat()
    if args_dict.get("scheduled_end"):
        proposed_end = normalize_to_utc(str(args_dict["scheduled_end"])).isoformat()
    elif args_dict.get("end_before"):
        proposed_end = normalize_to_utc(str(args_dict["end_before"])).isoformat()

    is_mock = meta.provider_mode == "mock"
    payload = {
        **args_dict,
        "is_mock_provider": is_mock,
        "provider": meta.provider,
    }
    payload_hash = compute_approval_payload_hash(
        action_type=tool_name,
        target_entity_type=target_entity_type,
        target_entity_id=target_entity_id,
        payload=payload,
    )
    expires_at = (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
    rationale = f"Agent requested approval to run '{tool_name}'."
    if is_mock:
        rationale += f" Provider '{meta.provider}' is in mock mode (no external action will be sent)."

    inserted = await supabase.insert(
        TableName.APPROVAL_REQUESTS.value,
        {
            "organization_id": str(org_id),
            "action_type": tool_name,
            "target_entity_type": target_entity_type,
            "target_entity_id": str(target_entity_id) if target_entity_id else None,
            "job_id": job_id_str,
            "recipient": recipient,
            "proposed_start": proposed_start,
            "proposed_end": proposed_end,
            "expires_at": expires_at,
            "payload_hash": payload_hash,
            "payload": payload,
            "rationale": rationale,
            "status": ApprovalStatus.PENDING.value,
            "requested_by": str(current_user.user_id),
        },
        returning=True,
        use_service_role=True,
    )
    record = inserted[0]
    return ApprovalCheckpointItem(
        id=UUID(str(record["id"])),
        action_type=tool_name,
        target_entity_type=target_entity_type,
        target_entity_id=target_entity_id,
        target_label=target_label,
        status=str(record.get("status") or "pending"),
        rationale=rationale,
        payload_preview=redact_for_logs(args_dict),
        is_mock_provider=is_mock,
        provider=meta.provider,
    )


async def invoke_recruitment_tool(
    *,
    registry: ControlledToolRegistry,
    metadata: dict[str, AgentToolMetadata],
    tool_name: str,
    arguments: dict[str, Any],
    current_user: CurrentUser,
    supabase: SupabaseClient,
    settings: Settings | None = None,
    approved: bool = False,
    approval_request_id: UUID | None = None,
    step_id: str | None = None,
    calendar_adapter: CalendarAdapter | None = None,
    email_adapter: EmailAdapter | None = None,
    retriever: Any = None,
    timeout_seconds: float = 10.0,
    max_retries: int = 1,
) -> RecruitmentToolOutcome:
    """Validate, RBAC-check, approval-gate, execute, and redact a recruitment tool call."""
    del settings, calendar_adapter, email_adapter, retriever
    effective_retries = max(0, min(int(max_retries), 1))
    outer_timeout = timeout_seconds * (effective_retries + 1) + (0.08 if effective_retries > 0 else 0.0)
    resolved_step_id = step_id or f"step-{uuid4().hex[:10]}"
    safe_args = redact_for_logs(arguments)
    meta = metadata.get(tool_name)
    started = time.perf_counter()

    if meta is None:
        return RecruitmentToolOutcome(
            activity=ToolActivityItem(
                id=resolved_step_id,
                tool_name=tool_name,
                status="failed",
                arguments_summary=safe_args,
                error=f"Tool '{tool_name}' is not registered",
                duration_ms=0,
            )
        )

    is_mock = meta.provider_mode == "mock"
    try:
        _check_permissions(current_user.role, tool_name)
    except ToolPermissionError as exc:
        logger.warning("Tool permission denied tool=%s role=%s", tool_name, current_user.role)
        return RecruitmentToolOutcome(
            activity=ToolActivityItem(
                id=resolved_step_id,
                tool_name=tool_name,
                status="blocked",
                requires_approval=meta.requires_approval,
                arguments_summary=safe_args,
                error=str(exc),
                duration_ms=max(0, int((time.perf_counter() - started) * 1000)),
                is_mock=is_mock,
                provider=meta.provider,
            )
        )

    try:
        parsed_args = _parse_args(tool_name, arguments)
    except ToolValidationError as exc:
        logger.warning("Tool validation failed tool=%s args=%s error=%s", tool_name, safe_args, exc)
        return RecruitmentToolOutcome(
            activity=ToolActivityItem(
                id=resolved_step_id,
                tool_name=tool_name,
                status="failed",
                requires_approval=meta.requires_approval,
                arguments_summary=safe_args,
                error=str(exc),
                duration_ms=max(0, int((time.perf_counter() - started) * 1000)),
                is_mock=is_mock,
                provider=meta.provider,
            )
        )

    if meta.requires_approval and not approved:
        try:
            checkpoint = await _create_pending_approval_checkpoint(
                supabase=supabase,
                current_user=current_user,
                tool_name=tool_name,
                validated_args=parsed_args,
                meta=meta,
            )
        except ToolValidationError as exc:
            return RecruitmentToolOutcome(
                activity=ToolActivityItem(
                    id=resolved_step_id,
                    tool_name=tool_name,
                    status="failed",
                    requires_approval=True,
                    arguments_summary=safe_args,
                    error=str(exc),
                    duration_ms=max(0, int((time.perf_counter() - started) * 1000)),
                    is_mock=is_mock,
                    provider=meta.provider,
                )
            )
        return RecruitmentToolOutcome(
            activity=ToolActivityItem(
                id=resolved_step_id,
                tool_name=tool_name,
                status="awaiting_approval",
                requires_approval=True,
                arguments_summary=safe_args,
                result_summary={
                    "approval_request_id": str(checkpoint.id),
                    "is_mock": is_mock,
                    "provider": meta.provider,
                    "message": "Human approval required before executing this action.",
                },
                duration_ms=max(0, int((time.perf_counter() - started) * 1000)),
                approval_request_id=checkpoint.id,
                is_mock=is_mock,
                provider=meta.provider,
            ),
            output={"approval_request_id": str(checkpoint.id), "is_mock": is_mock, "provider": meta.provider},
            approval_request=checkpoint,
        )

    tool_input: dict[str, Any] = {
        **parsed_args.model_dump(mode="json"),
        "organization_id": str(current_user.organization_id),
        "actor_id": str(current_user.user_id),
        "actor_role": current_user.role or "",
        "approval_request_id": str(approval_request_id) if approval_request_id else None,
    }

    status_label: ToolStepStatus = "completed"
    error_msg: str | None = None
    retries = 0
    raw_output: dict[str, Any] = {}
    cards: list[CandidateCardItem] = []
    sources: list[AssistantCitation] = []

    try:
        exec_res = await asyncio.wait_for(
            registry.invoke(
                tool_name=tool_name,
                tool_input=tool_input,
                actor_role=current_user.role or "",
                approved=approved,
                approval_request_id=approval_request_id,
            ),
            timeout=outer_timeout,
        )
        status_label = exec_res.status  # type: ignore[assignment]
        error_msg = exec_res.error
        raw_output = dict(exec_res.output or {})
        retries = int(raw_output.pop("_retries", 0))
        cards = raw_output.pop("_candidate_cards", []) or []
        sources = raw_output.pop("_sources", []) or []
    except (asyncio.TimeoutError, TimeoutError):
        status_label = "timed_out"
        error_msg = f"Tool execution timed out after {timeout_seconds:.1f}s"
    except ToolTimeoutError as exc:
        status_label = "timed_out"
        retries = exc.retries
        error_msg = str(exc)
    except ToolPermissionError as exc:
        status_label = "blocked"
        error_msg = str(exc)
    except _ToolFailedError as exc:
        status_label = "failed"
        retries = exc.retries
        error_msg = str(exc)
    except ToolExecutionError as exc:
        status_label = "failed"
        error_msg = str(exc)

    duration_ms = max(0, int((time.perf_counter() - started) * 1000))
    logger.info(
        "Recruitment tool completed tool=%s status=%s duration_ms=%d retries=%d is_mock=%s args=%s",
        tool_name,
        status_label,
        duration_ms,
        retries,
        bool(raw_output.get("is_mock", is_mock)),
        safe_args,
    )
    return RecruitmentToolOutcome(
        activity=ToolActivityItem(
            id=resolved_step_id,
            tool_name=tool_name,
            status=status_label,
            requires_approval=meta.requires_approval,
            arguments_summary=safe_args,
            result_summary=_summarize_result(tool_name, raw_output) if status_label == "completed" else None,
            error=error_msg,
            duration_ms=duration_ms,
            approval_request_id=approval_request_id,
            retries=retries,
            is_mock=bool(raw_output.get("is_mock", is_mock)),
            provider=raw_output.get("provider") or meta.provider,
        ),
        output=raw_output,
        candidate_cards=cards,
        sources=sources,
    )


async def execute_approved_agent_tool(
    *,
    supabase: SupabaseClient,
    action_type: str,
    tool_input: dict[str, Any],
    actor_role: str,
    organization_id: UUID,
    actor_id: UUID | None = None,
    approval_request_id: UUID | None = None,
    settings: Settings | None = None,
    calendar_adapter: CalendarAdapter | None = None,
    email_adapter: EmailAdapter | None = None,
    timeout_seconds: float = 10.0,
) -> ToolExecutionResult:
    """Execute an approved agent-originated tool action through ControlledToolRegistry."""
    if action_type not in _APPROVAL_GATED_TOOLS:
        return ToolExecutionResult(
            tool_name=action_type,
            status="failed",
            requires_approval=True,
            approval_request_id=approval_request_id,
            error=f"Unsupported approved agent tool: {action_type}",
        )

    registry, _ = build_recruitment_tool_registry(
        supabase=supabase,
        settings=settings,
        calendar_adapter=calendar_adapter,
        email_adapter=email_adapter,
        timeout_seconds=timeout_seconds,
        max_retries=1,
    )
    payload = {
        **tool_input,
        "organization_id": str(organization_id),
        "actor_role": actor_role,
    }
    if actor_id is not None:
        payload["actor_id"] = str(actor_id)
    if approval_request_id is not None:
        payload["approval_request_id"] = str(approval_request_id)
    # Strip metadata keys that approval creation stores in approval_requests.payload.
    payload.pop("is_mock_provider", None)
    payload.pop("provider", None)

    try:
        result = await registry.invoke(
            tool_name=action_type,
            tool_input=payload,
            actor_role=actor_role,
            approved=True,
            approval_request_id=approval_request_id,
        )
        cleaned = dict(result.output or {})
        cleaned.pop("_retries", None)
        cleaned.pop("_candidate_cards", None)
        cleaned.pop("_sources", None)
        return result.model_copy(update={"output": cleaned})
    except ToolPermissionError as exc:
        return ToolExecutionResult(
            tool_name=action_type,
            status="blocked",
            requires_approval=True,
            approval_request_id=approval_request_id,
            error=str(exc),
        )
    except ToolExecutionError as exc:
        return ToolExecutionResult(
            tool_name=action_type,
            status="failed",
            requires_approval=True,
            approval_request_id=approval_request_id,
            error=str(exc),
        )
