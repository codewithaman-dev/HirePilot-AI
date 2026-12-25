"""Phase 9 end-to-end integration tests covering workflows A-G, security headers, rate limiting, RBAC, and tenant isolation."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from uuid import UUID, uuid4

from fastapi.testclient import TestClient
import pytest

from app.core.config import get_settings
from app.core.rate_limit import SlidingWindowRateLimiter
from app.core.security import CurrentUser, get_current_user
from app.core.supabase import get_supabase_client
from app.main import create_app
from app.models.entities import TableName
from app.schemas.rag import GroundedAnswerResult, RagSearchResponse, RagSearchResultItem, AssistantCitation
from tests.conftest import make_test_settings


ORG_A = UUID("11111111-1111-1111-1111-111111111111")
ORG_B = UUID("22222222-2222-2222-2222-222222222222")
USER_ADMIN = UUID("33333333-3333-3333-3333-333333333333")
USER_VIEWER = UUID("44444444-4444-4444-4444-444444444444")
CAND_A1 = UUID("aaaa1111-1111-1111-1111-111111111111")
CAND_B1 = UUID("bbbb1111-1111-1111-1111-111111111111")
RESUME_A1 = UUID("eeee1111-1111-1111-1111-111111111111")
CHUNK_A1 = UUID("ffff1111-1111-1111-1111-111111111111")
CONV_A1 = UUID("99991111-1111-1111-1111-111111111111")


class E2EInMemorySupabase:
    """In-memory Supabase fake supporting workflows A-G with strict eq/in filtering."""

    def __init__(self) -> None:
        now = datetime.now(timezone.utc).isoformat()
        self.tables: dict[str, list[dict[str, Any]]] = {
            TableName.ORGANIZATIONS.value: [
                {"id": str(ORG_A), "name": "Acme Recruiting", "slug": "acme-recruiting", "created_at": now, "updated_at": now},
                {"id": str(ORG_B), "name": "Other Corp", "slug": "other-corp", "created_at": now, "updated_at": now},
            ],
            TableName.PROFILES.value: [
                {"id": str(USER_ADMIN), "email": "admin@acme.test", "full_name": "Alex Admin", "onboarding_completed": True, "default_organization_id": str(ORG_A), "created_at": now, "updated_at": now},
                {"id": str(USER_VIEWER), "email": "viewer@acme.test", "full_name": "Val Viewer", "onboarding_completed": True, "default_organization_id": str(ORG_A), "created_at": now, "updated_at": now},
            ],
            TableName.ORGANIZATION_MEMBERS.value: [
                {"id": str(uuid4()), "organization_id": str(ORG_A), "user_id": str(USER_ADMIN), "role": "admin", "status": "active", "created_at": now},
                {"id": str(uuid4()), "organization_id": str(ORG_A), "user_id": str(USER_VIEWER), "role": "viewer", "status": "active", "created_at": now},
            ],
            TableName.CANDIDATES.value: [
                {
                    "id": str(CAND_A1),
                    "organization_id": str(ORG_A),
                    "full_name": "Alice Rivera",
                    "email": "alice@example.com",
                    "location": "Austin, TX",
                    "current_title": "Senior Python Engineer",
                    "years_experience": 7.0,
                    "skills": ["Python", "FastAPI", "PostgreSQL", "Docker"],
                    "summary": "Distributed Python backend engineer.",
                    "work_history": [],
                    "education": [],
                    "pipeline_stage": "parsed",
                    "created_at": now,
                    "updated_at": now,
                },
                {
                    "id": str(CAND_B1),
                    "organization_id": str(ORG_B),
                    "full_name": "Bob OtherOrg",
                    "email": "bob@other.test",
                    "current_title": "Go Engineer",
                    "years_experience": 5.0,
                    "skills": ["Go"],
                    "summary": "Cross-org secret candidate.",
                    "work_history": [],
                    "education": [],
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
                    "file_size_bytes": 12000,
                    "storage_bucket": "resumes",
                    "storage_path": f"{ORG_A}/alice.pdf",
                    "parse_status": "parsed",
                    "rag_status": "indexed",
                    "rag_chunk_count": 1,
                    "raw_text": "Alice Rivera Senior Python Engineer FastAPI PostgreSQL Docker 7 years",
                    "extracted_json": {},
                    "prompt_injection_flags": [],
                    "confidence_score": 0.95,
                    "created_at": now,
                    "updated_at": now,
                }
            ],
            TableName.RESUME_CHUNKS.value: [
                {
                    "id": str(CHUNK_A1),
                    "organization_id": str(ORG_A),
                    "resume_id": str(RESUME_A1),
                    "candidate_id": str(CAND_A1),
                    "chunk_index": 0,
                    "content": "Built FastAPI and PostgreSQL microservices handling 40k RPM.",
                    "metadata": {"candidate_name": "Alice Rivera", "file_name": "alice_rivera.pdf"},
                    "embedding_model": "gemini-embedding-001",
                    "embedding_dimensions": 768,
                    "created_at": now,
                }
            ],
            TableName.JOBS.value: [],
            TableName.CANDIDATE_JOB_MATCHES.value: [],
            TableName.INTERVIEW_EVENTS.value: [],
            TableName.APPROVAL_REQUESTS.value: [],
            TableName.AGENT_RUNS.value: [],
            TableName.AGENT_TOOL_LOGS.value: [],
            TableName.EVALUATION_RUNS.value: [],
            TableName.EVALUATION_CASES.value: [],
            TableName.AUDIT_LOGS.value: [],
            "assistant_conversations": [
                {
                    "id": str(CONV_A1),
                    "organization_id": str(ORG_A),
                    "user_id": str(USER_ADMIN),
                    "title": "E2E Recruiting Session",
                    "context_candidate_id": str(CAND_A1),
                    "context_job_id": None,
                    "created_at": now,
                    "updated_at": now,
                }
            ],
            "assistant_messages": [],
        }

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
            elif expr.startswith("neq."):
                if str(val) == expr[4:]:
                    return False
        return True

    async def check_health(self) -> dict[str, Any]:
        return {"configured": True, "reachable": True, "status": "ready"}

    async def check_database_health(self) -> dict[str, Any]:
        return {
            "status": "connected",
            "configured": True,
            "reachable": True,
            "latency_ms": 1,
            "detail": "ok",
        }

    async def select(self, table: str, *, select: str = "*", filters: dict[str, str] | None = None, order: str | None = None, limit: int | None = None, offset: int | None = None, use_service_role: bool = True, **_: Any) -> list[dict[str, Any]]:
        del select, use_service_role
        rows = [dict(r) for r in self.tables.get(table, []) if self._matches(r, filters)]
        if order:
            field = order.split(".")[0]
            reverse = order.endswith(".desc")
            rows.sort(key=lambda r: str(r.get(field) or ""), reverse=reverse)
        if offset:
            rows = rows[offset:]
        if limit is not None:
            rows = rows[:limit]
        return rows

    async def select_all(self, table: str, *, select: str = "*", filters: dict[str, str] | None = None, order: str | None = None, page_size: int = 500, use_service_role: bool = True, **_: Any) -> list[dict[str, Any]]:
        del page_size
        return await self.select(table, select=select, filters=filters, order=order, use_service_role=use_service_role)

    async def count(self, table: str, *, filters: dict[str, str] | None = None, use_service_role: bool = True, **_: Any) -> int:
        return len(await self.select(table, filters=filters, use_service_role=use_service_role))

    async def insert(self, table: str, payload: dict[str, Any] | list[dict[str, Any]], *, returning: bool = True, use_service_role: bool = True, **_: Any) -> list[dict[str, Any]]:
        del use_service_role
        now = datetime.now(timezone.utc).isoformat()
        items = payload if isinstance(payload, list) else [payload]
        out: list[dict[str, Any]] = []
        for item in items:
            row = dict(item)
            row.setdefault("id", str(uuid4()))
            row.setdefault("created_at", now)
            row.setdefault("updated_at", now)
            self.tables.setdefault(table, []).append(row)
            out.append(dict(row))
        return out if returning else []

    async def upsert(self, table: str, payload: dict[str, Any] | list[dict[str, Any]], *, on_conflict: str, returning: bool = True, use_service_role: bool = True, **_: Any) -> list[dict[str, Any]]:
        del on_conflict
        return await self.insert(table, payload, returning=returning, use_service_role=use_service_role)

    async def update(self, table: str, filters: dict[str, str], payload: dict[str, Any], *, returning: bool = True, use_service_role: bool = True, **_: Any) -> list[dict[str, Any]]:
        del use_service_role
        now = datetime.now(timezone.utc).isoformat()
        out: list[dict[str, Any]] = []
        for row in self.tables.get(table, []):
            if self._matches(row, filters):
                row.update(payload)
                row["updated_at"] = now
                out.append(dict(row))
        return out if returning else []

    async def delete(self, table: str, filters: dict[str, str], *, use_service_role: bool = True, **_: Any) -> list[dict[str, Any]]:
        del use_service_role
        kept, removed = [], []
        for row in self.tables.get(table, []):
            if self._matches(row, filters):
                removed.append(dict(row))
            else:
                kept.append(row)
        self.tables[table] = kept
        return removed

    async def rpc(self, fn_name: str, params: dict[str, Any], *, use_service_role: bool = True) -> Any:
        del use_service_role
        if fn_name == "match_resume_chunks":
            org_id = str(params.get("p_organization_id"))
            return [
                {
                    **chunk,
                    "similarity": 0.91,
                    "candidate_name": "Alice Rivera",
                    "candidate_title": "Senior Python Engineer",
                    "resume_file_name": "alice_rivera.pdf",
                }
                for chunk in self.tables[TableName.RESUME_CHUNKS.value]
                if str(chunk["organization_id"]) == org_id
            ]
        return []


def _make_e2e_app(sb: E2EInMemorySupabase, role: str = "admin", org_id: UUID = ORG_A, user_id: UUID = USER_ADMIN, env: str = "test", rate_limit_enabled: bool | None = None):
    settings = make_test_settings(ENVIRONMENT=env)
    app = create_app(settings=settings, rate_limit_enabled=rate_limit_enabled)
    actor = CurrentUser(
        user_id=user_id,
        email=f"{role}@acme.test",
        full_name=f"Test {role.title()}",
        role=role,
        organization_id=org_id,
        organization_name="Acme Recruiting" if org_id == ORG_A else "Other Corp",
        onboarding_completed=True,
    )
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_supabase_client] = lambda: sb
    app.dependency_overrides[get_current_user] = lambda: actor
    return app


def test_security_headers_and_hsts_in_production() -> None:
    sb = E2EInMemorySupabase()
    dev_client = TestClient(_make_e2e_app(sb, env="test"))
    res = dev_client.get("/health")
    assert res.status_code == 200
    assert res.headers["x-content-type-options"] == "nosniff"
    assert res.headers["x-frame-options"] == "DENY"
    assert res.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert "camera=()" in res.headers["permissions-policy"]
    assert "strict-transport-security" not in res.headers

    prod_client = TestClient(_make_e2e_app(sb, env="production", rate_limit_enabled=False))
    prod_res = prod_client.get("/health")
    assert prod_res.status_code == 200
    assert "max-age=31536000" in prod_res.headers["strict-transport-security"]


def test_rate_limiter_enforces_429_and_retry_after() -> None:
    # Unit check on bounded sliding window
    now = [100.0]
    limiter = SlidingWindowRateLimiter(window_seconds=60.0, max_keys=2, clock=lambda: now[0])
    assert limiter.check("1.1.1.1", "expensive", 2) == (True, 0)
    assert limiter.check("1.1.1.1", "expensive", 2) == (True, 0)
    allowed, retry_after = limiter.check("1.1.1.1", "expensive", 2)
    assert allowed is False
    assert retry_after >= 1
    now[0] += 61.0
    assert limiter.check("1.1.1.1", "expensive", 2) == (True, 0)

    # Middleware integration check: health skipped, expensive API returns 429 + Retry-After
    sb = E2EInMemorySupabase()
    app = _make_e2e_app(sb, env="test", rate_limit_enabled=True)
    client = TestClient(app)
    for _ in range(30):
        r = client.get("/api/v1/rag/status")
        assert r.status_code != 429
    blocked = client.get("/api/v1/rag/status")
    assert blocked.status_code == 429
    assert int(blocked.headers["retry-after"]) >= 1
    assert blocked.json()["error"]["code"] == "rate_limit_exceeded"
    assert client.get("/health").status_code == 200


def test_phase9_workflows_a_through_g_and_isolation(monkeypatch: pytest.MonkeyPatch) -> None:
    sb = E2EInMemorySupabase()
    admin_client = TestClient(_make_e2e_app(sb, role="admin", org_id=ORG_A, user_id=USER_ADMIN))
    viewer_client = TestClient(_make_e2e_app(sb, role="viewer", org_id=ORG_A, user_id=USER_VIEWER))

    # Workflow A: Auth /me -> Dashboard overview
    me = admin_client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["organization"]["id"] == str(ORG_A)
    dash = admin_client.get("/api/v1/dashboard/overview")
    assert dash.status_code == 200
    assert dash.json()["counts"]["candidates"] >= 1

    # Workflow B: Resumes list -> Candidate profile (+ cross-org isolation)
    resumes = admin_client.get("/api/v1/resumes")
    assert resumes.status_code == 200
    assert any(r["id"] == str(RESUME_A1) for r in resumes.json()["items"])
    cand = admin_client.get(f"/api/v1/candidates/{CAND_A1}")
    assert cand.status_code == 200
    assert cand.json()["full_name"] == "Alice Rivera"
    assert admin_client.get(f"/api/v1/candidates/{CAND_B1}").status_code in (403, 404)

    # Workflow C: Create job -> list/detail -> run matching -> list matches
    job_res = admin_client.post(
        "/api/v1/jobs",
        json={
            "title": "Senior Python Engineer",
            "description_text": "Build resilient FastAPI and PostgreSQL microservices with Docker.",
            "status": "open",
            "required_skills": ["Python", "FastAPI", "PostgreSQL"],
            "preferred_skills": ["Docker"],
            "minimum_experience": 5,
        },
    )
    assert job_res.status_code == 201
    job_id = job_res.json()["id"]
    assert admin_client.get(f"/api/v1/jobs/{job_id}").status_code == 200
    match_run = admin_client.post(f"/api/v1/matching/jobs/{job_id}/run", json={"refresh": True})
    assert match_run.status_code == 200
    assert match_run.json()["matches"][0]["candidate_id"] == str(CAND_A1)
    assert admin_client.get(f"/api/v1/matching/jobs/{job_id}").status_code == 200

    # Workflow D: RAG status -> search -> grounded assistant response with citations
    import app.rag.retriever as rag_retriever_mod
    import app.rag.grounded_qa as grounded_qa_mod

    async def fake_search(self, organization_id, query, **kwargs):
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
                    content="Built FastAPI and PostgreSQL microservices handling 40k RPM.",
                    excerpt="Built FastAPI and PostgreSQL microservices handling 40k RPM.",
                    similarity=0.91,
                    metadata={},
                    embedding_model="gemini-embedding-001",
                    embedding_dimensions=768,
                )
            ],
            total=1,
            embedding_model="gemini-embedding-001",
            embedding_dimensions=768,
            latency_ms=4,
        )

    async def fake_answer(self, question, chunks, **kwargs):
        return GroundedAnswerResult(
            answer="Alice Rivera built FastAPI and PostgreSQL microservices [1].",
            evidence_status="grounded",
            citations=[
                AssistantCitation(
                    citation_index=1,
                    chunk_id=CHUNK_A1,
                    resume_id=RESUME_A1,
                    candidate_id=CAND_A1,
                    candidate_name="Alice Rivera",
                    candidate_title="Senior Python Engineer",
                    resume_file_name="alice_rivera.pdf",
                    chunk_index=0,
                    similarity=0.91,
                    excerpt="Built FastAPI and PostgreSQL microservices handling 40k RPM.",
                    embedding_model="gemini-embedding-001",
                )
            ],
            explicit_evidence=["FastAPI and PostgreSQL microservices [1]"],
            interpretation="Strong backend fit.",
            insufficient_evidence=False,
            model_version="gemini-3.5-flash-lite",
            embedding_model="gemini-embedding-001",
            retrieved_chunks_count=1,
        )

    monkeypatch.setattr(rag_retriever_mod.PgVectorResumeRetriever, "search", fake_search)
    monkeypatch.setattr(grounded_qa_mod.GroundedResumeAssistant, "answer_query", fake_answer)

    rag_status = admin_client.get("/api/v1/rag/status")
    assert rag_status.status_code == 200
    rag_search = admin_client.post("/api/v1/rag/search", json={"query": "FastAPI microservices"})
    assert rag_search.status_code == 200
    assert rag_search.json()["total"] == 1
    msg_res = admin_client.post(
        f"/api/v1/assistant/conversations/{CONV_A1}/messages",
        json={"content": "Summarize Alice's FastAPI experience"},
    )
    assert msg_res.status_code == 200
    assert len(msg_res.json()["sources"]) == 1

    # Workflow E: LangGraph /api/v1/agent/conversations/{id}/run -> tool execution + logs
    agent_res = admin_client.post(
        f"/api/v1/agent/conversations/{CONV_A1}/run",
        json={"content": "Find Python engineers with FastAPI experience"},
    )
    assert agent_res.status_code == 200
    body = agent_res.json()
    assert body["intent"] == "candidate_search"
    assert any(t["tool_name"] == "search_candidates" and t["status"] == "completed" for t in body["tool_activity"])
    assert len(sb.tables[TableName.AGENT_RUNS.value]) >= 1
    assert len(sb.tables[TableName.AGENT_TOOL_LOGS.value]) >= 1

    # Workflow F: Approval request (create_interview) -> approve -> interview created (demo) -> replay 409
    create_appr = admin_client.post(
        "/api/v1/approvals",
        json={
            "action_type": "create_interview",
            "target_entity_type": "candidate",
            "target_entity_id": str(CAND_A1),
            "job_id": job_id,
            "payload": {
                "candidate_id": str(CAND_A1),
                "job_id": job_id,
                "scheduled_start": "2026-12-26T15:00:00Z",
                "scheduled_end": "2026-12-26T16:00:00Z",
                "interview_type": "video",
            },
            "rationale": "Proceed to technical screen",
        },
    )
    assert create_appr.status_code == 201
    appr_id = create_appr.json()["id"]
    assert create_appr.json()["status"] == "pending"

    # Viewer RBAC denied (403) on mutations
    assert viewer_client.post(f"/api/v1/approvals/{appr_id}/decision", json={"decision": "approved"}).status_code == 403
    assert viewer_client.post("/api/v1/jobs", json={"title": "Blocked Job", "description_text": "No perm"}).status_code == 403
    assert viewer_client.post("/api/v1/evaluations/runs", json={"suite_name": "phase8_full_suite"}).status_code == 403

    approved = admin_client.post(f"/api/v1/approvals/{appr_id}/decision", json={"decision": "approved"})
    assert approved.status_code == 200
    assert approved.json()["status"] == "executed"
    assert len(sb.tables[TableName.INTERVIEW_EVENTS.value]) == 1
    assert sb.tables[TableName.INTERVIEW_EVENTS.value][0]["is_demo_event"] is True

    replay = admin_client.post(f"/api/v1/approvals/{appr_id}/decision", json={"decision": "approved"})
    assert replay.status_code == 409

    # Workflow G: Evaluations run (phase8_full_suite) -> summary -> observability
    eval_run = admin_client.post("/api/v1/evaluations/runs", json={"suite_name": "phase8_full_suite"})
    assert eval_run.status_code == 201
    assert eval_run.json()["run"]["total_cases"] == 54
    assert eval_run.json()["run"]["telemetry_available"] is False

    summary = admin_client.get("/api/v1/evaluations/summary")
    assert summary.status_code == 200
    assert summary.json()["total_runs"] == 1
    assert len(summary.json()["category_metrics"]) == 9

    obs = admin_client.get("/api/v1/evaluations/observability")
    assert obs.status_code == 200
    assert obs.json()["total"] >= 1
