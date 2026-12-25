"""TDD unit and integration tests for Phase 6 recruitment agent tools and adapters."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
from pydantic import ValidationError

from app.core.security import CurrentUser
from app.core.supabase import SupabaseRequestError
from app.models.entities import TableName
from app.schemas.agent import (
    TOOL_ARG_SCHEMAS,
    CheckCalendarArgs,
    CreateInterviewArgs,
    GetCandidateDetailsArgs,
    ListJobsArgs,
    MatchJobDescriptionArgs,
    SearchCandidatesArgs,
    SearchResumeKnowledgeArgs,
    SendEmailArgs,
)
from app.schemas.rag import RagSearchResponse, RagSearchResultItem
from app.tools.adapters import CalendarAdapter, EmailAdapter
from app.tools.recruitment_tools import (
    build_recruitment_tool_registry,
    execute_approved_agent_tool,
    invoke_recruitment_tool,
    redact_for_logs,
)


ORG_A = UUID("11111111-1111-1111-1111-111111111111")
ORG_B = UUID("22222222-2222-2222-2222-222222222222")
USER_RECRUITER = UUID("33333333-3333-3333-3333-333333333333")
USER_VIEWER = UUID("44444444-4444-4444-4444-444444444444")
CAND_A1 = UUID("aaaa1111-1111-1111-1111-111111111111")
CAND_A2 = UUID("aaaa2222-2222-2222-2222-222222222222")
CAND_B1 = UUID("bbbb1111-1111-1111-1111-111111111111")
JOB_A1 = UUID("cccc1111-1111-1111-1111-111111111111")
JOB_B1 = UUID("dddd1111-1111-1111-1111-111111111111")
RESUME_A1 = UUID("eeee1111-1111-1111-1111-111111111111")
CHUNK_A1 = UUID("ffff1111-1111-1111-1111-111111111111")


def _make_user(role: str = "recruiter", org_id: UUID = ORG_A, user_id: UUID = USER_RECRUITER) -> CurrentUser:
    return CurrentUser(
        user_id=user_id,
        email=f"{role}@example.com",
        role=role,
        organization_id=org_id,
    )


class FakeSupabase:
    """Minimal in-memory PostgREST fake honoring eq/in filters and tenant isolation."""

    def __init__(self) -> None:
        now = datetime.now(timezone.utc).isoformat()
        self.tables: dict[str, list[dict[str, Any]]] = {
            TableName.CANDIDATES.value: [
                {
                    "id": str(CAND_A1),
                    "organization_id": str(ORG_A),
                    "full_name": "Alice Rivera",
                    "email": "alice@example.com",
                    "phone": "+1-555-0100",
                    "location": "Austin, TX",
                    "current_title": "Senior Python Engineer",
                    "years_experience": 7.5,
                    "skills": ["Python", "FastAPI", "PostgreSQL", "Docker"],
                    "summary": "Backend engineer specializing in distributed Python APIs.",
                    "work_history": [],
                    "education": [],
                    "pipeline_stage": "matched",
                    "created_at": now,
                    "updated_at": now,
                },
                {
                    "id": str(CAND_A2),
                    "organization_id": str(ORG_A),
                    "full_name": "Marcus Chen",
                    "email": "marcus@example.com",
                    "phone": "+1-555-0101",
                    "location": "Remote",
                    "current_title": "Frontend Engineer",
                    "years_experience": 4.0,
                    "skills": ["TypeScript", "React", "Next.js"],
                    "summary": "UI specialist focused on accessible SaaS dashboards.",
                    "work_history": [],
                    "education": [],
                    "pipeline_stage": "new",
                    "created_at": now,
                    "updated_at": now,
                },
                {
                    "id": str(CAND_B1),
                    "organization_id": str(ORG_B),
                    "full_name": "Secret Other Org Candidate",
                    "email": "secret@other.com",
                    "current_title": "Principal Engineer",
                    "years_experience": 12.0,
                    "skills": ["Python", "Rust"],
                    "summary": "Should never leak to Org A.",
                    "pipeline_stage": "new",
                    "created_at": now,
                    "updated_at": now,
                },
            ],
            TableName.RESUMES.value: [
                {
                    "id": str(RESUME_A1),
                    "organization_id": str(ORG_A),
                    "candidate_id": str(CAND_A1),
                    "file_name": "alice_rivera.pdf",
                    "mime_type": "application/pdf",
                    "file_size_bytes": 10240,
                    "storage_bucket": "resumes",
                    "storage_path": f"{ORG_A}/alice.pdf",
                    "parse_status": "parsed",
                    "raw_text": "Alice Rivera Senior Python Engineer FastAPI PostgreSQL 7 years experience",
                    "extracted_json": {},
                    "prompt_injection_flags": [],
                    "confidence_score": 0.94,
                    "created_at": now,
                    "updated_at": now,
                }
            ],
            TableName.JOBS.value: [
                {
                    "id": str(JOB_A1),
                    "organization_id": str(ORG_A),
                    "title": "Staff Python Engineer",
                    "department": "Platform",
                    "location": "Remote",
                    "employment_type": "full-time",
                    "description_text": "Build resilient FastAPI and PostgreSQL microservices.",
                    "status": "open",
                    "required_skills": ["Python", "FastAPI", "PostgreSQL"],
                    "preferred_skills": ["Docker", "Kubernetes"],
                    "minimum_experience": 5.0,
                    "scoring_weights": {},
                    "created_at": now,
                    "updated_at": now,
                },
                {
                    "id": str(JOB_B1),
                    "organization_id": str(ORG_B),
                    "title": "Other Org Job",
                    "department": "Secret",
                    "description_text": "Confidential role in Org B.",
                    "status": "open",
                    "required_skills": ["Go"],
                    "preferred_skills": [],
                    "minimum_experience": 3.0,
                    "scoring_weights": {},
                    "created_at": now,
                    "updated_at": now,
                },
            ],
            TableName.CANDIDATE_JOB_MATCHES.value: [],
            TableName.INTERVIEW_EVENTS.value: [
                {
                    "id": str(uuid4()),
                    "organization_id": str(ORG_A),
                    "candidate_id": str(CAND_A1),
                    "job_id": str(JOB_A1),
                    "scheduled_start": "2026-12-23T14:00:00+00:00",
                    "scheduled_end": "2026-12-23T15:00:00+00:00",
                    "interview_type": "video",
                    "status": "scheduled",
                    "created_at": now,
                }
            ],
            TableName.APPROVAL_REQUESTS.value: [],
            TableName.AUDIT_LOGS.value: [],
        }
        self.fail_next_select: list[Exception] = []
        self.sleep_on_select_seconds: float = 0.0

    def _matches(self, row: dict[str, Any], filters: dict[str, str] | None) -> bool:
        if not filters:
            return True
        for key, expr in filters.items():
            val = row.get(key)
            if expr.startswith("eq."):
                if str(val) != expr[3:]:
                    return False
            elif expr.startswith("in.(") and expr.endswith(")"):
                allowed = {item.strip() for item in expr[4:-1].split(",") if item.strip()}
                if str(val) not in allowed:
                    return False
        return True

    async def select(
        self,
        table: str,
        *,
        select: str = "*",
        filters: dict[str, str] | None = None,
        order: str | None = None,
        limit: int | None = None,
        offset: int | None = None,
        use_service_role: bool = True,
    ) -> list[dict[str, Any]]:
        if self.sleep_on_select_seconds > 0:
            await asyncio.sleep(self.sleep_on_select_seconds)
        if self.fail_next_select:
            exc = self.fail_next_select.pop(0)
            raise exc
        rows = [dict(r) for r in self.tables.get(table, []) if self._matches(r, filters)]
        if offset:
            rows = rows[offset:]
        if limit is not None:
            rows = rows[:limit]
        return rows

    async def select_all(
        self,
        table: str,
        *,
        select: str = "*",
        filters: dict[str, str] | None = None,
        order: str | None = None,
        page_size: int = 500,
        use_service_role: bool = True,
    ) -> list[dict[str, Any]]:
        return await self.select(table, select=select, filters=filters, order=order, use_service_role=use_service_role)

    async def insert(
        self,
        table: str,
        payload: dict[str, Any] | list[dict[str, Any]],
        *,
        returning: bool = True,
        use_service_role: bool = True,
    ) -> list[dict[str, Any]]:
        items = payload if isinstance(payload, list) else [payload]
        inserted: list[dict[str, Any]] = []
        now = datetime.now(timezone.utc).isoformat()
        for item in items:
            row = dict(item)
            row.setdefault("id", str(uuid4()))
            row.setdefault("created_at", now)
            row.setdefault("updated_at", now)
            self.tables.setdefault(table, []).append(row)
            inserted.append(dict(row))
        return inserted if returning else []

    async def upsert(
        self,
        table: str,
        payload: dict[str, Any] | list[dict[str, Any]],
        *,
        on_conflict: str,
        returning: bool = True,
        use_service_role: bool = True,
    ) -> list[dict[str, Any]]:
        return await self.insert(table, payload, returning=returning, use_service_role=use_service_role)

    async def update(
        self,
        table: str,
        filters: dict[str, str],
        payload: dict[str, Any],
        *,
        returning: bool = True,
        use_service_role: bool = True,
    ) -> list[dict[str, Any]]:
        updated: list[dict[str, Any]] = []
        for row in self.tables.get(table, []):
            if self._matches(row, filters):
                row.update(payload)
                updated.append(dict(row))
        return updated if returning else []


class FakeRetriever:
    async def search(
        self,
        organization_id: UUID,
        query: str,
        *,
        top_k: int = 8,
        min_similarity: float = 0.55,
        candidate_id: UUID | None = None,
        resume_id: UUID | None = None,
        skills: list[str] | None = None,
        extra_query_context: str | None = None,
    ) -> RagSearchResponse:
        if organization_id != ORG_A:
            return RagSearchResponse(
                query=query,
                results=[],
                total=0,
                embedding_model="gemini-embedding-001",
                embedding_dimensions=768,
                latency_ms=5,
            )
        return RagSearchResponse(
            query=query,
            results=[
                RagSearchResultItem(
                    id=CHUNK_A1,
                    organization_id=ORG_A,
                    resume_id=RESUME_A1,
                    candidate_id=CAND_A1,
                    candidate_name="Alice Rivera",
                    candidate_title="Senior Python Engineer",
                    resume_file_name="alice_rivera.pdf",
                    chunk_index=0,
                    content="Built FastAPI and PostgreSQL microservices handling 10k RPS.",
                    excerpt="Built FastAPI and PostgreSQL microservices handling 10k RPS.",
                    similarity=0.88,
                    metadata={"section": "experience"},
                    embedding_model="gemini-embedding-001",
                    embedding_dimensions=768,
                )
            ],
            total=1,
            embedding_model="gemini-embedding-001",
            embedding_dimensions=768,
            latency_ms=12,
        )


def test_tool_arg_schemas_reject_protected_attributes_and_invalid_inputs() -> None:
    assert set(TOOL_ARG_SCHEMAS.keys()) == {
        "search_candidates",
        "get_candidate_details",
        "match_job_description",
        "search_resume_knowledge",
        "list_jobs",
        "check_calendar",
        "create_interview",
        "send_email",
    }

    with pytest.raises(ValidationError, match="Protected attributes"):
        SearchCandidatesArgs.model_validate({"query": "python", "gender": "female"})

    with pytest.raises(ValidationError, match="Protected attributes"):
        SendEmailArgs.model_validate(
            {"candidate_id": str(CAND_A1), "subject": "Hi", "body": "Let's chat", "age": 30}
        )

    with pytest.raises(ValidationError, match="end_before must be after start_after"):
        CheckCalendarArgs.model_validate(
            {
                "start_after": "2026-12-23T16:00:00Z",
                "end_before": "2026-12-23T14:00:00Z",
            }
        )

    with pytest.raises(ValidationError, match="scheduled_end must be after scheduled_start"):
        CreateInterviewArgs.model_validate(
            {
                "candidate_id": str(CAND_A1),
                "scheduled_start": "2026-12-23T16:00:00Z",
                "scheduled_end": "2026-12-23T15:00:00Z",
            }
        )

    with pytest.raises(ValidationError, match="http:// or https://"):
        CreateInterviewArgs.model_validate(
            {
                "candidate_id": str(CAND_A1),
                "scheduled_start": "2026-12-23T15:00:00Z",
                "scheduled_end": "2026-12-23T16:00:00Z",
                "meeting_link": "javascript:alert(1)",
            }
        )

    with pytest.raises(ValidationError):
        GetCandidateDetailsArgs.model_validate({"candidate_id": "not-a-uuid"})

    with pytest.raises(ValidationError):
        SearchResumeKnowledgeArgs.model_validate({"query": "   "})

    with pytest.raises(ValidationError):
        ListJobsArgs.model_validate({"limit": 100})

    with pytest.raises(ValidationError):
        MatchJobDescriptionArgs.model_validate({"job_id": str(JOB_A1), "top_k": 0})


def test_adapters_are_honestly_mock_by_default(monkeypatch: pytest.MonkeyPatch) -> None:
    for env_key in (
        "GOOGLE_CALENDAR_CREDENTIALS",
        "CALENDAR_PROVIDER_API_KEY",
        "SMTP_HOST",
        "RESEND_API_KEY",
        "SENDGRID_API_KEY",
    ):
        monkeypatch.delenv(env_key, raising=False)

    cal = CalendarAdapter()
    email = EmailAdapter()
    assert cal.is_mock is True
    assert cal.provider == "mock_calendar"
    assert email.is_mock is True
    assert email.provider == "mock_email"

    start = datetime(2026, 12, 23, 13, 0, tzinfo=timezone.utc)
    end = datetime(2026, 12, 23, 17, 0, tzinfo=timezone.utc)
    avail = asyncio.run(
        cal.check_availability(
            start_after=start,
            end_before=end,
            duration_minutes=45,
            busy_windows=[
                (
                    datetime(2026, 12, 23, 14, 0, tzinfo=timezone.utc),
                    datetime(2026, 12, 23, 15, 0, tzinfo=timezone.utc),
                )
            ],
        )
    )
    assert avail["is_mock"] is True
    assert avail["external_synced"] is False
    assert "mock" in avail["message"].lower()
    assert avail["suggested_slots"]

    event = asyncio.run(
        cal.create_event(
            title="Technical Interview",
            start=start,
            end=start + timedelta(minutes=45),
            attendees=["alice@example.com"],
        )
    )
    assert event["is_mock"] is True
    assert event["external_event_created"] is False
    assert event["invite_sent"] is False

    mail_res = asyncio.run(
        email.send_email(
            to_email="alice@example.com",
            subject="Interview Follow-up",
            body="Thanks for speaking with us.",
            purpose="follow_up",
        )
    )
    assert mail_res["is_mock"] is True
    assert mail_res["delivered"] is False
    assert mail_res["provider"] == "mock_email"
    assert "alice@example.com" not in str(mail_res)


def test_redact_for_logs_masks_secrets_emails_and_bodies() -> None:
    raw = {
        "api_key": "AIzaSecret123",
        "authorization": "Bearer eyJhbGciOi...",
        "to_email": "alice@example.com",
        "body": "Private message content about compensation.",
        "query": "python backend",
        "nested": {"email": "bob@company.org", "phone": "+1-555-9999"},
    }
    redacted = redact_for_logs(raw)
    text = str(redacted)
    assert "AIzaSecret123" not in text
    assert "eyJhbGciOi" not in text
    assert "alice@example.com" not in text
    assert "bob@company.org" not in text
    assert "Private message content" not in text
    assert "+1-555-9999" not in text
    assert redacted["query"] == "python backend"


def test_read_only_tools_and_tenant_isolation() -> None:
    async def _run() -> None:
        sb = FakeSupabase()
        retriever = FakeRetriever()
        user = _make_user("recruiter", ORG_A)
        registry, meta = build_recruitment_tool_registry(supabase=sb, retriever=retriever)  # type: ignore[arg-type]

        assert len(meta) == 8
        assert meta["check_calendar"].requires_approval is True
        assert meta["create_interview"].requires_approval is True
        assert meta["send_email"].requires_approval is True
        assert meta["search_candidates"].requires_approval is False

        # 1. search_candidates
        s_out = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name="search_candidates",
            arguments={"query": "python", "skills": ["Python"], "min_experience": 5},
            current_user=user,
            supabase=sb,  # type: ignore[arg-type]
            retriever=retriever,
        )
        assert s_out.activity.status == "completed"
        assert [c.id for c in s_out.candidate_cards] == [CAND_A1]

        # 2. get_candidate_details (same org succeeds, cross-org rejected)
        d_ok = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name="get_candidate_details",
            arguments={"candidate_id": str(CAND_A1)},
            current_user=user,
            supabase=sb,  # type: ignore[arg-type]
        )
        assert d_ok.activity.status == "completed"
        assert d_ok.output["candidate"]["full_name"] == "Alice Rivera"

        d_cross = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name="get_candidate_details",
            arguments={"candidate_id": str(CAND_B1)},
            current_user=user,
            supabase=sb,  # type: ignore[arg-type]
        )
        assert d_cross.activity.status == "failed"
        err_low = (d_cross.activity.error or "").lower()
        assert any(tok in err_low for tok in ("not found", "cross-organization", "access denied"))

        # 3. match_job_description
        m_ok = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name="match_job_description",
            arguments={"job_id": str(JOB_A1), "top_k": 5},
            current_user=user,
            supabase=sb,  # type: ignore[arg-type]
        )
        assert m_ok.activity.status == "completed"
        assert m_ok.candidate_cards[0].id == CAND_A1
        assert m_ok.candidate_cards[0].match_score is not None

        m_cross = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name="match_job_description",
            arguments={"job_id": str(JOB_B1)},
            current_user=user,
            supabase=sb,  # type: ignore[arg-type]
        )
        assert m_cross.activity.status == "failed"

        # 4. search_resume_knowledge
        k_out = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name="search_resume_knowledge",
            arguments={"query": "FastAPI microservices"},
            current_user=user,
            supabase=sb,  # type: ignore[arg-type]
            retriever=retriever,
        )
        assert k_out.activity.status == "completed"
        assert len(k_out.sources) == 1
        assert k_out.sources[0].candidate_id == CAND_A1

        # 5. list_jobs (never includes Org B job)
        j_out = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name="list_jobs",
            arguments={"status": "open"},
            current_user=user,
            supabase=sb,  # type: ignore[arg-type]
        )
        assert j_out.activity.status == "completed"
        job_ids = [item["id"] for item in j_out.output["jobs"]]
        assert str(JOB_A1) in job_ids
        assert str(JOB_B1) not in job_ids

    asyncio.run(_run())


def test_approval_gated_tools_viewer_denied_and_honest_execution() -> None:
    async def _run() -> None:
        sb = FakeSupabase()
        recruiter = _make_user("recruiter", ORG_A)
        viewer = _make_user("viewer", ORG_A, USER_VIEWER)
        registry, meta = build_recruitment_tool_registry(supabase=sb)  # type: ignore[arg-type]

        # Viewer is blocked on approval-gated tools
        blocked = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name="send_email",
            arguments={
                "candidate_id": str(CAND_A1),
                "subject": "Hello",
                "body": "Checking in",
            },
            current_user=viewer,
            supabase=sb,  # type: ignore[arg-type]
        )
        assert blocked.activity.status == "blocked"
        assert len(sb.tables[TableName.APPROVAL_REQUESTS.value]) == 0

        # Cross-org candidate rejected BEFORE creating an approval row
        cross_cal = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name="check_calendar",
            arguments={
                "candidate_id": str(CAND_B1),
                "start_after": "2026-12-23T13:00:00Z",
                "end_before": "2026-12-23T17:00:00Z",
            },
            current_user=recruiter,
            supabase=sb,  # type: ignore[arg-type]
        )
        assert cross_cal.activity.status == "failed"
        assert len(sb.tables[TableName.APPROVAL_REQUESTS.value]) == 0

        # Unapproved check_calendar, create_interview, send_email create pending approval rows
        cal_gate = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name="check_calendar",
            arguments={
                "candidate_id": str(CAND_A1),
                "start_after": "2026-12-23T13:00:00Z",
                "end_before": "2026-12-23T17:00:00Z",
                "duration_minutes": 45,
            },
            current_user=recruiter,
            supabase=sb,  # type: ignore[arg-type]
        )
        assert cal_gate.activity.status == "awaiting_approval"
        assert cal_gate.approval_request is not None
        assert cal_gate.approval_request.is_mock_provider is True
        assert cal_gate.approval_request.provider == "mock_calendar"

        int_gate = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name="create_interview",
            arguments={
                "candidate_id": str(CAND_A1),
                "job_id": str(JOB_A1),
                "scheduled_start": "2026-12-24T15:00:00Z",
                "scheduled_end": "2026-12-24T16:00:00Z",
                "interview_type": "technical",
            },
            current_user=recruiter,
            supabase=sb,  # type: ignore[arg-type]
        )
        assert int_gate.activity.status == "awaiting_approval"
        assert int_gate.approval_request is not None
        assert int_gate.approval_request.is_mock_provider is True
        assert len(sb.tables[TableName.INTERVIEW_EVENTS.value]) == 1  # not created yet

        mail_gate = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name="send_email",
            arguments={
                "candidate_id": str(CAND_A1),
                "subject": "Next steps",
                "body": "We would love to schedule an interview.",
            },
            current_user=recruiter,
            supabase=sb,  # type: ignore[arg-type]
        )
        assert mail_gate.activity.status == "awaiting_approval"
        assert mail_gate.approval_request is not None
        assert mail_gate.approval_request.is_mock_provider is True
        assert mail_gate.approval_request.provider == "mock_email"
        assert len(sb.tables[TableName.APPROVAL_REQUESTS.value]) == 3

        # Approved execution creates local interview event + mock calendar result
        exec_int = await execute_approved_agent_tool(
            supabase=sb,  # type: ignore[arg-type]
            action_type="create_interview",
            tool_input={
                "candidate_id": str(CAND_A1),
                "job_id": str(JOB_A1),
                "scheduled_start": "2026-12-24T15:00:00Z",
                "scheduled_end": "2026-12-24T16:00:00Z",
                "interview_type": "technical",
            },
            actor_role="recruiter",
            organization_id=ORG_A,
            actor_id=USER_RECRUITER,
            approval_request_id=int_gate.approval_request.id,
        )
        assert exec_int.status == "completed"
        assert exec_int.output["is_mock"] is True
        assert exec_int.output["calendar_event"]["external_event_created"] is False
        assert len(sb.tables[TableName.INTERVIEW_EVENTS.value]) == 2

        # Approved send_email stays honestly mock / undelivered
        exec_mail = await execute_approved_agent_tool(
            supabase=sb,  # type: ignore[arg-type]
            action_type="send_email",
            tool_input={
                "candidate_id": str(CAND_A1),
                "subject": "Next steps",
                "body": "We would love to schedule an interview.",
            },
            actor_role="recruiter",
            organization_id=ORG_A,
            actor_id=USER_RECRUITER,
            approval_request_id=mail_gate.approval_request.id,
        )
        assert exec_mail.status == "completed"
        assert exec_mail.output["is_mock"] is True
        assert exec_mail.output["delivered"] is False
        assert exec_mail.output["provider"] == "mock_email"

        # Approved check_calendar returns local busy slots + mock free slots
        exec_cal = await execute_approved_agent_tool(
            supabase=sb,  # type: ignore[arg-type]
            action_type="check_calendar",
            tool_input={
                "candidate_id": str(CAND_A1),
                "start_after": "2026-12-23T13:00:00Z",
                "end_before": "2026-12-23T17:00:00Z",
                "duration_minutes": 45,
            },
            actor_role="recruiter",
            organization_id=ORG_A,
            actor_id=USER_RECRUITER,
            approval_request_id=cal_gate.approval_request.id,
        )
        assert exec_cal.status == "completed"
        assert exec_cal.output["is_mock"] is True
        assert exec_cal.output["external_synced"] is False

    asyncio.run(_run())


def test_timeout_and_bounded_transient_retry() -> None:
    async def _run() -> None:
        sb = FakeSupabase()
        user = _make_user("recruiter", ORG_A)

        # Transient 503 retries once and succeeds
        sb.fail_next_select = [SupabaseRequestError("upstream busy", status_code=503)]
        registry, meta = build_recruitment_tool_registry(
            supabase=sb,  # type: ignore[arg-type]
            timeout_seconds=1.0,
            max_retries=1,
        )
        retried_ok = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name="list_jobs",
            arguments={},
            current_user=user,
            supabase=sb,  # type: ignore[arg-type]
            timeout_seconds=1.0,
            max_retries=1,
        )
        assert retried_ok.activity.status == "completed"
        assert retried_ok.activity.retries == 1

        # Non-retryable 400 fails immediately with 0 retries
        sb.fail_next_select = [SupabaseRequestError("bad request", status_code=400)]
        non_retry = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name="list_jobs",
            arguments={},
            current_user=user,
            supabase=sb,  # type: ignore[arg-type]
            timeout_seconds=1.0,
            max_retries=1,
        )
        assert non_retry.activity.status == "failed"
        assert non_retry.activity.retries == 0

        # Network error retries at most once
        sb.fail_next_select = [httpx.ConnectError("down"), httpx.ConnectError("still down")]
        exhausted = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name="list_jobs",
            arguments={},
            current_user=user,
            supabase=sb,  # type: ignore[arg-type]
            timeout_seconds=1.0,
            max_retries=1,
        )
        assert exhausted.activity.status == "failed"
        assert exhausted.activity.retries == 1

        # Timeout produces status="timed_out"
        sb.sleep_on_select_seconds = 0.25
        timed_out = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name="list_jobs",
            arguments={},
            current_user=user,
            supabase=sb,  # type: ignore[arg-type]
            timeout_seconds=0.05,
            max_retries=0,
        )
        assert timed_out.activity.status == "timed_out"

    asyncio.run(_run())
