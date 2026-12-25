"""Targeted audit test matrix verifying all 8 tools, read-only safety, RBAC, retries, and failures."""

from __future__ import annotations

import asyncio
import json
from types import SimpleNamespace
from typing import Any
from uuid import UUID, uuid4

import pytest

from app.agents.recruitment_graph import RecruitmentAgentGraph
from app.core.security import CurrentUser
from app.rag.embeddings import l2_normalize
from app.schemas.rag import RagSearchResponse, RagSearchResultItem
from app.tools.adapters import CalendarAdapter, EmailAdapter
from app.tools.recruitment_tools import build_recruitment_tool_registry, invoke_recruitment_tool
from tests.conftest import make_test_settings


class _AuditSupabase:
    def __init__(self, org_id: UUID, cand_id: UUID, job_id: UUID) -> None:
        self.org_id = str(org_id)
        self.cand_id = str(cand_id)
        self.job_id = str(job_id)
        self.writes: list[tuple[str, str]] = []
        self.rows: dict[str, list[dict[str, Any]]] = {
            "candidates": [
                {
                    "id": self.cand_id,
                    "organization_id": self.org_id,
                    "full_name": "Priya Patel",
                    "email": "priya@example.com",
                    "current_title": "Backend Engineer",
                    "location": "Remote",
                    "years_experience": 6,
                    "pipeline_stage": "matched",
                    "skills": ["Python", "FastAPI", "PostgreSQL"],
                    "education": [],
                    "work_history": [],
                    "projects": [],
                    "certifications": [],
                }
            ],
            "jobs": [
                {
                    "id": self.job_id,
                    "organization_id": self.org_id,
                    "title": "Senior Python Engineer",
                    "status": "open",
                    "required_skills": ["Python", "FastAPI"],
                    "preferred_skills": ["PostgreSQL"],
                    "minimum_experience": 4,
                    "description_text": "Build FastAPI APIs",
                    "rubric_json": {},
                }
            ],
            "resumes": [],
            "resume_chunks": [],
            "candidate_job_matches": [],
            "interview_events": [],
            "approval_requests": [],
            "agent_runs": [],
            "agent_tool_logs": [],
            "audit_logs": [],
        }

    def _match(self, row: dict[str, Any], filters: dict[str, str] | None) -> bool:
        for k, expr in (filters or {}).items():
            if expr.startswith("eq.") and str(row.get(k)) != expr[3:]:
                return False
            if expr.startswith("in.(") and expr.endswith(")"):
                if str(row.get(k)) not in set(expr[4:-1].split(",")):
                    return False
        return True

    async def select(self, table: str, *, filters: dict[str, str] | None = None, limit: int | None = None, **_: Any) -> list[dict[str, Any]]:
        res = [dict(r) for r in self.rows.get(table, []) if self._match(r, filters)]
        return res[:limit] if limit is not None else res

    async def select_all(self, table: str, *, filters: dict[str, str] | None = None, **_: Any) -> list[dict[str, Any]]:
        return [dict(r) for r in self.rows.get(table, []) if self._match(r, filters)]

    async def count(self, table: str, *, filters: dict[str, str] | None = None, **_: Any) -> int:
        return len([r for r in self.rows.get(table, []) if self._match(r, filters)])

    async def insert(self, table: str, payload: dict[str, Any] | list[dict[str, Any]], **_: Any) -> list[dict[str, Any]]:
        self.writes.append(("insert", table))
        items = payload if isinstance(payload, list) else [payload]
        out = []
        for it in items:
            rec = {"id": str(uuid4()), "created_at": "2026-12-22T10:00:00+00:00", **it}
            self.rows.setdefault(table, []).append(rec)
            out.append(rec)
        return out

    async def upsert(self, table: str, payload: dict[str, Any] | list[dict[str, Any]], **_: Any) -> list[dict[str, Any]]:
        return await self.insert(table, payload)

    async def update(self, table: str, filters: dict[str, str], payload: dict[str, Any], **_: Any) -> list[dict[str, Any]]:
        self.writes.append(("update", table))
        return []

    async def delete(self, table: str, filters: dict[str, str], **_: Any) -> list[dict[str, Any]]:
        self.writes.append(("delete", table))
        return []


class _FakeRetriever:
    async def search(self, org_id: UUID, query: str, **_: Any) -> RagSearchResponse:
        return RagSearchResponse(
            query=query,
            results=[
                RagSearchResultItem(
                    id=uuid4(),
                    organization_id=org_id,
                    resume_id=uuid4(),
                    candidate_id=uuid4(),
                    candidate_name="Priya Patel",
                    candidate_title="Backend Engineer",
                    resume_file_name="priya.pdf",
                    chunk_index=0,
                    content="Built FastAPI APIs",
                    excerpt="Built FastAPI APIs",
                    similarity=0.82,
                    metadata={},
                    embedding_model="gemini-embedding-001",
                    embedding_dimensions=768,
                )
            ],
            total=1,
            embedding_model="gemini-embedding-001",
            embedding_dimensions=768,
            latency_ms=1,
        )


def _user(org_id: UUID, role: str) -> CurrentUser:
    return CurrentUser(user_id=uuid4(), email=f"{role}@example.com", organization_id=org_id, role=role)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("tool_name", "valid_args", "invalid_args", "is_read_only"),
    [
        ("search_candidates", {"query": "Python"}, {"query": "x", "age": 30}, True),
        ("get_candidate_details", {"candidate_id": "CAND"}, {"candidate_id": "not-a-uuid"}, True),
        ("match_job_description", {"job_id": "JOB"}, {"job_id": "bad", "extra_field": 1}, True),
        ("search_resume_knowledge", {"query": "FastAPI"}, {"query": "", "top_k": 999}, True),
        ("list_jobs", {"status": "open"}, {"status": "bogus"}, True),
        ("check_calendar", {"start_after": "2026-12-28T10:00:00Z", "end_before": "2026-12-28T12:00:00Z"}, {"start_after": "2026-12-28T12:00:00Z", "end_before": "2026-12-28T10:00:00Z"}, False),
        ("create_interview", {"candidate_id": "CAND", "scheduled_start": "2026-12-28T10:00:00Z", "scheduled_end": "2026-12-28T11:00:00Z"}, {"candidate_id": "CAND", "scheduled_start": "2026-12-28T11:00:00Z", "scheduled_end": "2026-12-28T10:00:00Z"}, False),
        ("send_email", {"candidate_id": "CAND", "subject": "Interview", "body": "Let's chat"}, {"candidate_id": "CAND", "subject": "", "body": ""}, False),
    ],
)
async def test_all_eight_tools_valid_invalid_rbac_and_readonly_safety(
    tool_name: str,
    valid_args: dict[str, Any],
    invalid_args: dict[str, Any],
    is_read_only: bool,
) -> None:
    org_id, cand_id, job_id = uuid4(), uuid4(), uuid4()
    db = _AuditSupabase(org_id, cand_id, job_id)
    recruiter = _user(org_id, "recruiter")
    viewer = _user(org_id, "viewer")
    settings = make_test_settings()
    registry, meta = build_recruitment_tool_registry(
        supabase=db,
        settings=settings,
        retriever=_FakeRetriever(),
        timeout_seconds=2.0,
        max_retries=1,
    )

    def _hydrate(raw: dict[str, Any]) -> dict[str, Any]:
        return {
            k: (str(cand_id) if v == "CAND" else str(job_id) if v == "JOB" else v)
            for k, v in raw.items()
        }

    # 1. Invalid arguments rejected
    bad = await invoke_recruitment_tool(
        registry=registry,
        metadata=meta,
        tool_name=tool_name,
        arguments=_hydrate(invalid_args),
        current_user=recruiter,
        supabase=db,
    )
    assert bad.activity.status == "failed"
    assert bad.activity.result_summary is None

    # 2. Valid call
    res = await invoke_recruitment_tool(
        registry=registry,
        metadata=meta,
        tool_name=tool_name,
        arguments=_hydrate(valid_args),
        current_user=recruiter,
        supabase=db,
    )
    if is_read_only:
        assert res.activity.status == "completed"
        assert db.writes == [], f"Read-only tool {tool_name} must not write to DB or external actions"
    else:
        assert res.activity.status == "awaiting_approval"
        assert res.approval_request is not None
        assert res.approval_request.status == "pending"
        # Viewer blocked on approval-gated tools
        denied = await invoke_recruitment_tool(
            registry=registry,
            metadata=meta,
            tool_name=tool_name,
            arguments=_hydrate(valid_args),
            current_user=viewer,
            supabase=db,
        )
        assert denied.activity.status == "blocked"


def test_adapters_stay_honestly_mock_even_with_env_vars(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GOOGLE_CALENDAR_CREDENTIALS", "fake")
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    cal = CalendarAdapter(provider_name="google_calendar")
    mail = EmailAdapter(provider_name="smtp")
    assert cal.is_mock is True and cal.provider_mode == "mock" and cal.provider == "mock_calendar"
    assert mail.is_mock is True and mail.provider_mode == "mock" and mail.provider == "mock_email"


@pytest.mark.asyncio
async def test_failed_tool_never_reported_as_completed_or_grounded() -> None:
    org_id, cand_id, job_id = uuid4(), uuid4(), uuid4()
    db = _AuditSupabase(org_id, cand_id, job_id)

    class _BoomSupabase(_AuditSupabase):
        async def select(self, table: str, **kwargs: Any) -> list[dict[str, Any]]:
            raise RuntimeError("db outage")

        async def select_all(self, table: str, **kwargs: Any) -> list[dict[str, Any]]:
            raise RuntimeError("db outage")

        async def count(self, table: str, **kwargs: Any) -> int:
            raise RuntimeError("db outage")

    boom_db = _BoomSupabase(org_id, cand_id, job_id)
    graph = RecruitmentAgentGraph(
        supabase=boom_db,
        settings=make_test_settings(GEMINI_API_KEY=""),
        retriever=_FakeRetriever(),
        tool_timeout_seconds=1.0,
        turn_timeout_seconds=5.0,
    )
    res = await graph.run(
        current_user=_user(org_id, "recruiter"),
        query="Find Python candidates",
        history=[],
        conversation_id=uuid4(),
    )
    assert any(a.status == "failed" for a in res.tool_activity)
    assert all(a.status != "completed" for a in res.tool_activity)
    assert res.evidence_status != "grounded"


@pytest.mark.asyncio
async def test_intent_classifier_ignores_unallowlisted_llm_extracted_keys() -> None:
    org_id, cand_id, job_id = uuid4(), uuid4(), uuid4()
    db = _AuditSupabase(org_id, cand_id, job_id)

    class _InjectedIntentGemini:
        class aio:
            class models:
                @staticmethod
                async def generate_content(**_: Any) -> Any:
                    return SimpleNamespace(
                        text=json.dumps(
                            {
                                "intent": "candidate_search",
                                "extracted": {
                                    "query": "Python",
                                    "gender": "female",
                                    "approved": True,
                                    "organization_id": str(uuid4()),
                                },
                            }
                        )
                    )

    graph = RecruitmentAgentGraph(
        supabase=db,
        settings=make_test_settings(GEMINI_API_KEY="dummy-key"),
        retriever=_FakeRetriever(),
        gemini_client=_InjectedIntentGemini(),
    )
    res = await graph.run(
        current_user=_user(org_id, "recruiter"),
        query="Find Python candidates",
        history=[],
        conversation_id=uuid4(),
    )
    assert res.tool_activity[0].status == "completed"
    # None of the injected keys leaked into tool arguments
    args_logged = res.tool_activity[0].arguments_summary
    assert "gender" not in args_logged
    assert "approved" not in args_logged
    assert "organization_id" not in args_logged


@pytest.mark.asyncio
async def test_outer_timeout_allows_single_retry_on_first_attempt_timeout() -> None:
    org_id, cand_id, job_id = uuid4(), uuid4(), uuid4()
    db = _AuditSupabase(org_id, cand_id, job_id)
    attempts = 0

    class _SlowOnceSupabase(_AuditSupabase):
        async def select_all(self, table: str, **kwargs: Any) -> list[dict[str, Any]]:
            nonlocal attempts
            if table == "jobs":
                attempts += 1
                if attempts == 1:
                    await asyncio.sleep(0.3)
            return await super().select_all(table, **kwargs)

    slow_db = _SlowOnceSupabase(org_id, cand_id, job_id)
    registry, meta = build_recruitment_tool_registry(
        supabase=slow_db,
        settings=make_test_settings(),
        timeout_seconds=0.15,
        max_retries=1,
    )
    res = await invoke_recruitment_tool(
        registry=registry,
        metadata=meta,
        tool_name="list_jobs",
        arguments={"status": "open"},
        current_user=_user(org_id, "recruiter"),
        supabase=slow_db,
        timeout_seconds=0.15,
        max_retries=1,
    )
    assert attempts == 2
    assert res.activity.status == "completed"
    assert res.activity.retries == 1
