"""Phase 6 TDD & integration tests: controlled tools, approvals, interviews, and evaluations."""

from __future__ import annotations

import json
from typing import Any
from urllib.parse import parse_qs
from uuid import uuid4

from fastapi.testclient import TestClient
import httpx
import pytest

from app.core.config import get_settings
from app.core.supabase import SupabaseClient, get_supabase_client
from app.main import create_app
from app.tools.registry import build_default_tool_registry
from tests.conftest import make_test_settings, mint_jwt


class Phase6SupabaseStore:
    """In-memory PostgREST mock for approvals, interviews, evaluations, agent logs, and audit logs."""

    def __init__(self) -> None:
        self.organizations: list[dict[str, Any]] = []
        self.profiles: list[dict[str, Any]] = []
        self.organization_members: list[dict[str, Any]] = []
        self.candidates: list[dict[str, Any]] = []
        self.jobs: list[dict[str, Any]] = []
        self.approval_requests: list[dict[str, Any]] = []
        self.interview_events: list[dict[str, Any]] = []
        self.agent_runs: list[dict[str, Any]] = []
        self.agent_tool_logs: list[dict[str, Any]] = []
        self.evaluation_runs: list[dict[str, Any]] = []
        self.evaluation_cases: list[dict[str, Any]] = []
        self.audit_logs: list[dict[str, Any]] = []
        self._seq = 0

    def _next_iso(self) -> str:
        self._seq += 1
        return f"2026-12-22T10:{self._seq // 60:02d}:{self._seq % 60:02d}+00:00"

    def _table(self, name: str) -> list[dict[str, Any]]:
        return getattr(self, name)

    @staticmethod
    def _matches(row: dict[str, Any], query: dict[str, list[str]]) -> bool:
        for key, values in query.items():
            if key in {"select", "order", "limit", "offset", "on_conflict"}:
                continue
            for expr in values:
                if expr.startswith("eq."):
                    if str(row.get(key)) != expr[3:]:
                        return False
                elif expr.startswith("gte."):
                    if str(row.get(key) or "") < expr[4:]:
                        return False
                elif expr.startswith("lte."):
                    if str(row.get(key) or "") > expr[4:]:
                        return False
                elif expr.startswith("in.(") and expr.endswith(")"):
                    allowed = set(expr[4:-1].split(","))
                    if str(row.get(key)) not in allowed:
                        return False
        return True

    def add_org_user(self, *, org_id: str, user_id: str, role: str, name: str = "User") -> None:
        if not any(o["id"] == org_id for o in self.organizations):
            self.organizations.append({"id": org_id, "name": "Org", "slug": f"org-{org_id[:6]}"})
        self.profiles.append({"id": user_id, "email": f"{role}@example.com", "full_name": name, "onboarding_completed": True})
        self.organization_members.append(
            {
                "id": str(uuid4()),
                "organization_id": org_id,
                "user_id": user_id,
                "role": role,
                "status": "active",
            }
        )

    def handler(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if not path.startswith("/rest/v1/"):
            return httpx.Response(404, json={"message": "Not found"})
        table = path.removeprefix("/rest/v1/")
        if not hasattr(self, table):
            return httpx.Response(404, json={"message": f"Unknown table {table}"})

        rows = self._table(table)
        query = parse_qs(request.url.query.decode())
        method = request.method.upper()

        if method == "GET":
            matched = [r for r in rows if self._matches(r, query)]
            order = query.get("order", [None])[0]
            if order:
                col, _, direction = order.partition(".")
                matched.sort(key=lambda r: str(r.get(col) or ""), reverse=(direction == "desc"))
            total = len(matched)
            offset = int(query.get("offset", ["0"])[0])
            limit_raw = query.get("limit", [None])[0]
            sliced = matched[offset:] if limit_raw is None else matched[offset : offset + int(limit_raw)]
            end = offset + len(sliced) - 1 if sliced else 0
            headers = {"content-range": f"{offset}-{end}/{total}" if sliced else f"*/{total}"}
            return httpx.Response(200, json=sliced, headers=headers)

        if method == "POST":
            body = json.loads(request.content.decode()) if request.content else {}
            items = body if isinstance(body, list) else [body]
            created: list[dict[str, Any]] = []
            for item in items:
                now = self._next_iso()
                record = dict(item)
                record.setdefault("id", str(uuid4()))
                record.setdefault("created_at", now)
                if table not in {"audit_logs", "agent_tool_logs", "evaluation_runs", "evaluation_cases"}:
                    record.setdefault("updated_at", now)
                if table == "approval_requests":
                    record.setdefault("status", "pending")
                    record.setdefault("payload", {})
                if table == "interview_events":
                    record.setdefault("status", "scheduled")
                    record.setdefault("interview_type", "video")
                rows.append(record)
                created.append(record)
            return httpx.Response(201, json=created)

        if method == "PATCH":
            body = json.loads(request.content.decode()) if request.content else {}
            updated: list[dict[str, Any]] = []
            for row in rows:
                if self._matches(row, query):
                    row.update(body)
                    row["updated_at"] = self._next_iso()
                    updated.append(dict(row))
            return httpx.Response(200, json=updated)

        if method == "DELETE":
            kept: list[dict[str, Any]] = []
            deleted: list[dict[str, Any]] = []
            for row in rows:
                if self._matches(row, query):
                    deleted.append(dict(row))
                else:
                    kept.append(row)
            setattr(self, table, kept)
            return httpx.Response(200, json=deleted)

        return httpx.Response(405, json={"message": "Method not allowed"})


def _make_client(store: Phase6SupabaseStore) -> TestClient:
    settings = make_test_settings()
    app = create_app(settings=settings)
    app.dependency_overrides[get_settings] = lambda: settings
    mock_http = httpx.AsyncClient(transport=httpx.MockTransport(store.handler))
    app.dependency_overrides[get_supabase_client] = lambda: SupabaseClient(
        settings=settings,
        http_client=mock_http,
    )
    return TestClient(app)


def _auth(user_id: str, org_id: str, role: str) -> dict[str, str]:
    token = mint_jwt(sub=user_id, email=f"{role}@example.com")
    return {"Authorization": f"Bearer {token}", "X-Organization-Id": org_id}


def _seed_org_fixture() -> tuple[Phase6SupabaseStore, dict[str, str]]:
    store = Phase6SupabaseStore()
    org_a = str(uuid4())
    org_b = str(uuid4())
    ids = {
        "org_a": org_a,
        "org_b": org_b,
        "admin": str(uuid4()),
        "recruiter": str(uuid4()),
        "hm": str(uuid4()),
        "viewer": str(uuid4()),
        "org_b_admin": str(uuid4()),
        "candidate_a": str(uuid4()),
        "candidate_b": str(uuid4()),
        "job_a": str(uuid4()),
    }
    store.add_org_user(org_id=org_a, user_id=ids["admin"], role="admin", name="Admin A")
    store.add_org_user(org_id=org_a, user_id=ids["recruiter"], role="recruiter", name="Recruiter A")
    store.add_org_user(org_id=org_a, user_id=ids["hm"], role="hiring_manager", name="HM A")
    store.add_org_user(org_id=org_a, user_id=ids["viewer"], role="viewer", name="Viewer A")
    store.add_org_user(org_id=org_b, user_id=ids["org_b_admin"], role="admin", name="Admin B")
    store.candidates.append(
        {
            "id": ids["candidate_a"],
            "organization_id": org_a,
            "full_name": "Priya Patel",
            "current_title": "Senior Backend Engineer",
            "pipeline_stage": "matched",
        }
    )
    store.candidates.append(
        {
            "id": ids["candidate_b"],
            "organization_id": org_b,
            "full_name": "Other Tenant Candidate",
            "current_title": "Engineer",
            "pipeline_stage": "new",
        }
    )
    store.jobs.append(
        {
            "id": ids["job_a"],
            "organization_id": org_a,
            "title": "Staff Python Engineer",
            "status": "open",
        }
    )
    return store, ids


@pytest.mark.asyncio
async def test_controlled_tool_registry_enforces_approval_and_role_gates():
    store, ids = _seed_org_fixture()
    supabase = SupabaseClient(
        settings=make_test_settings(),
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(store.handler)),
    )
    registry = build_default_tool_registry(supabase=supabase)

    unapproved = await registry.invoke(
        tool_name="schedule_interview",
        tool_input={
            "organization_id": ids["org_a"],
            "candidate_id": ids["candidate_a"],
            "job_id": ids["job_a"],
            "scheduled_start": "2026-12-28T10:00:00+00:00",
            "scheduled_end": "2026-12-28T11:00:00+00:00",
            "interview_type": "video",
        },
        actor_role="recruiter",
        approved=False,
    )
    assert unapproved.status == "awaiting_approval"
    assert len(store.interview_events) == 0

    blocked = await registry.invoke(
        tool_name="update_candidate_stage",
        tool_input={
            "organization_id": ids["org_a"],
            "candidate_id": ids["candidate_a"],
            "pipeline_stage": "interviewing",
        },
        actor_role="viewer",
        approved=True,
    )
    assert blocked.status == "blocked"


def test_approvals_workflow_executes_schedule_interview_and_blocks_double_decision():
    store, ids = _seed_org_fixture()
    client = _make_client(store)

    # Viewer cannot create approval request
    forbidden = client.post(
        "/api/v1/approvals",
        headers=_auth(ids["viewer"], ids["org_a"], "viewer"),
        json={
            "action_type": "schedule_interview",
            "target_entity_type": "candidate",
            "target_entity_id": ids["candidate_a"],
            "payload": {
                "job_id": ids["job_a"],
                "scheduled_start": "2026-12-28T10:00:00Z",
                "scheduled_end": "2026-12-28T11:00:00Z",
            },
        },
    )
    assert forbidden.status_code == 403

    # Cross-tenant target rejected
    cross_org = client.post(
        "/api/v1/approvals",
        headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"),
        json={
            "action_type": "schedule_interview",
            "target_entity_type": "candidate",
            "target_entity_id": ids["candidate_b"],
            "payload": {
                "scheduled_start": "2026-12-28T10:00:00Z",
                "scheduled_end": "2026-12-28T11:00:00Z",
            },
        },
    )
    assert cross_org.status_code == 404

    # Recruiter creates pending request
    created = client.post(
        "/api/v1/approvals",
        headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"),
        json={
            "action_type": "schedule_interview",
            "target_entity_type": "candidate",
            "target_entity_id": ids["candidate_a"],
            "rationale": "Strong rubric match for Staff Python Engineer",
            "payload": {
                "job_id": ids["job_a"],
                "scheduled_start": "2026-12-28T10:00:00Z",
                "scheduled_end": "2026-12-28T11:00:00Z",
                "interview_type": "video",
                "meeting_link": "https://meet.example.com/interview-1",
                "notes": "Technical deep dive",
            },
        },
    )
    assert created.status_code == 201
    approval_id = created.json()["id"]
    assert created.json()["status"] == "pending"
    assert len(store.interview_events) == 0

    # Protected attributes rejected in payload
    bad_payload = client.post(
        "/api/v1/approvals",
        headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"),
        json={
            "action_type": "draft_outreach",
            "target_entity_type": "candidate",
            "target_entity_id": ids["candidate_a"],
            "payload": {"gender": "female", "message": "Hello"},
        },
    )
    assert bad_payload.status_code == 422

    # Hiring manager approves -> executes tool, creates interview event, logs agent run & audit
    decision = client.post(
        f"/api/v1/approvals/{approval_id}/decision",
        headers=_auth(ids["hm"], ids["org_a"], "hiring_manager"),
        json={"decision": "approved", "review_notes": "Confirmed panel availability"},
    )
    assert decision.status_code == 200
    body = decision.json()
    assert body["status"] == "executed"
    assert body["reviewed_by"] == ids["hm"]
    assert len(store.interview_events) == 1
    assert store.interview_events[0]["approval_request_id"] == approval_id
    assert len(store.agent_runs) == 1
    assert len(store.agent_tool_logs) == 1
    assert any(a["action"] == "approval.approved" for a in store.audit_logs)

    # Double decision blocked
    again = client.post(
        f"/api/v1/approvals/{approval_id}/decision",
        headers=_auth(ids["admin"], ids["org_a"], "admin"),
        json={"decision": "rejected"},
    )
    assert again.status_code == 409


def test_approvals_update_stage_and_reject_flow():
    store, ids = _seed_org_fixture()
    client = _make_client(store)

    stage_req = client.post(
        "/api/v1/approvals",
        headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"),
        json={
            "action_type": "update_candidate_stage",
            "target_entity_type": "candidate",
            "target_entity_id": ids["candidate_a"],
            "payload": {"pipeline_stage": "interviewing"},
        },
    )
    assert stage_req.status_code == 201
    approve = client.post(
        f"/api/v1/approvals/{stage_req.json()['id']}/decision",
        headers=_auth(ids["admin"], ids["org_a"], "admin"),
        json={"decision": "approved"},
    )
    assert approve.status_code == 200
    assert approve.json()["status"] == "executed"
    assert store.candidates[0]["pipeline_stage"] == "interviewing"

    rej_req = client.post(
        "/api/v1/approvals",
        headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"),
        json={
            "action_type": "draft_outreach",
            "target_entity_type": "candidate",
            "target_entity_id": ids["candidate_a"],
            "payload": {"subject": "Intro", "body": "Hi Priya"},
        },
    )
    rej = client.post(
        f"/api/v1/approvals/{rej_req.json()['id']}/decision",
        headers=_auth(ids["hm"], ids["org_a"], "hiring_manager"),
        json={"decision": "rejected", "review_notes": "Hold for now"},
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == "rejected"


def test_interviews_crud_validation_and_rbac():
    store, ids = _seed_org_fixture()
    client = _make_client(store)

    # Invalid time range rejected
    bad_range = client.post(
        "/api/v1/interviews",
        headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"),
        json={
            "candidate_id": ids["candidate_a"],
            "job_id": ids["job_a"],
            "scheduled_start": "2026-12-29T12:00:00Z",
            "scheduled_end": "2026-12-29T11:00:00Z",
        },
    )
    assert bad_range.status_code == 422

    # Valid interview created
    created = client.post(
        "/api/v1/interviews",
        headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"),
        json={
            "candidate_id": ids["candidate_a"],
            "job_id": ids["job_a"],
            "scheduled_start": "2026-12-29T10:00:00Z",
            "scheduled_end": "2026-12-29T11:00:00Z",
            "interview_type": "technical",
            "meeting_link": "https://meet.example.com/tech",
            "notes": "Focus on distributed systems",
        },
    )
    assert created.status_code == 201
    interview_id = created.json()["id"]

    # List returns enriched candidate/job names
    listed = client.get(
        "/api/v1/interviews",
        headers=_auth(ids["viewer"], ids["org_a"], "viewer"),
    )
    assert listed.status_code == 200
    assert listed.json()["total"] == 1
    assert listed.json()["items"][0]["candidate_name"] == "Priya Patel"
    assert listed.json()["items"][0]["job_title"] == "Staff Python Engineer"

    # Org B cannot see Org A interviews
    other_org = client.get(
        "/api/v1/interviews",
        headers=_auth(ids["org_b_admin"], ids["org_b"], "admin"),
    )
    assert other_org.status_code == 200
    assert other_org.json()["total"] == 0

    # Hiring manager can update status, cannot delete
    patched = client.patch(
        f"/api/v1/interviews/{interview_id}",
        headers=_auth(ids["hm"], ids["org_a"], "hiring_manager"),
        json={"status": "completed", "notes": "Strong system design"},
    )
    assert patched.status_code == 200
    assert patched.json()["status"] == "completed"

    hm_delete = client.delete(
        f"/api/v1/interviews/{interview_id}",
        headers=_auth(ids["hm"], ids["org_a"], "hiring_manager"),
    )
    assert hm_delete.status_code == 403

    rec_delete = client.delete(
        f"/api/v1/interviews/{interview_id}",
        headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"),
    )
    assert rec_delete.status_code == 200
    assert len(store.interview_events) == 0


def test_evaluations_suite_run_and_rbac():
    store, ids = _seed_org_fixture()
    client = _make_client(store)

    # Recruiter cannot trigger eval run (owner/admin only per RLS)
    rec_run = client.post(
        "/api/v1/evaluations/runs",
        headers=_auth(ids["recruiter"], ids["org_a"], "recruiter"),
        json={"suite_name": "safety_and_governance_baseline"},
    )
    assert rec_run.status_code == 403

    # Admin triggers built-in deterministic evaluation suite
    run_resp = client.post(
        "/api/v1/evaluations/runs",
        headers=_auth(ids["admin"], ids["org_a"], "admin"),
        json={"suite_name": "safety_and_governance_baseline"},
    )
    assert run_resp.status_code == 201
    detail = run_resp.json()
    run_id = detail["run"]["id"]
    assert detail["run"]["total_cases"] >= 4
    assert detail["run"]["pass_rate"] == 100.0
    assert len(detail["cases"]) == detail["run"]["total_cases"]
    assert all(case["passed"] for case in detail["cases"])

    # Viewer can list and view run details
    listed = client.get(
        "/api/v1/evaluations/runs",
        headers=_auth(ids["viewer"], ids["org_a"], "viewer"),
    )
    assert listed.status_code == 200
    assert listed.json()["total"] == 1

    fetched = client.get(
        f"/api/v1/evaluations/runs/{run_id}",
        headers=_auth(ids["viewer"], ids["org_a"], "viewer"),
    )
    assert fetched.status_code == 200
    assert fetched.json()["run"]["id"] == run_id

    # Cross-org fetch returns 404
    cross_org = client.get(
        f"/api/v1/evaluations/runs/{run_id}",
        headers=_auth(ids["org_b_admin"], ids["org_b"], "admin"),
    )
    assert cross_org.status_code == 404
