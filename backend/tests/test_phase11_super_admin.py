"""Phase 11 TDD security & integration tests for the platform Super Admin API (/api/v1/admin/*)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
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
from tests.conftest import make_test_settings, mint_jwt


class AdminSupabaseStore:
    """In-memory PostgREST mock covering Phase 11 super admin tables and domain tables."""

    def __init__(self) -> None:
        self.organizations: list[dict[str, Any]] = []
        self.profiles: list[dict[str, Any]] = []
        self.organization_members: list[dict[str, Any]] = []
        self.candidates: list[dict[str, Any]] = []
        self.resumes: list[dict[str, Any]] = []
        self.jobs: list[dict[str, Any]] = []
        self.interview_events: list[dict[str, Any]] = []
        self.approval_requests: list[dict[str, Any]] = []
        self.evaluation_runs: list[dict[str, Any]] = []
        self.agent_runs: list[dict[str, Any]] = []
        self.agent_tool_logs: list[dict[str, Any]] = []
        self.audit_logs: list[dict[str, Any]] = []
        self.platform_audit_logs: list[dict[str, Any]] = []
        self.platform_settings: list[dict[str, Any]] = [
            {
                "id": "default",
                "platform_name": "HirePilot AI",
                "branding_subtitle": "Talent Operations",
                "maintenance_mode": False,
                "feature_flags": {
                    "rag_assistant": True,
                    "ai_matching": True,
                    "interview_scheduling": True,
                    "evaluations": True,
                },
                "updated_by": None,
                "updated_at": "2026-12-25T10:00:00+00:00",
            }
        ]
        self._seq = 0

    def _next_iso(self) -> str:
        self._seq += 1
        base = datetime(2026, 12, 25, 10, 0, 0, tzinfo=timezone.utc) + timedelta(seconds=self._seq)
        return base.isoformat()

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
                elif expr.startswith("in.(") and expr.endswith(")"):
                    allowed = set(expr[4:-1].split(","))
                    if str(row.get(key)) not in allowed:
                        return False
        return True

    def handler(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if not path.startswith("/rest/v1/"):
            return httpx.Response(404, json={"message": "Not found"})
        table = path.removeprefix("/rest/v1/")
        if not hasattr(self, table):
            return httpx.Response(404, json={"message": f"Unknown table {table}"})
        rows = self._table(table)
        query = parse_qs(request.url.query.decode())

        if request.method == "GET":
            select_raw = query.get("select", ["*"])[0]
            matched = [dict(r) for r in rows if self._matches(r, query)]
            order = query.get("order", [None])[0]
            if order:
                col, _, direction = order.partition(".")
                matched.sort(key=lambda r: str(r.get(col) or ""), reverse=(direction == "desc"))
            offset = int(query.get("offset", ["0"])[0])
            limit = int(query.get("limit", ["1000"])[0])
            sliced = matched[offset : offset + limit]
            if select_raw and select_raw != "*":
                cols = [c.strip() for c in select_raw.split(",") if c.strip()]
                sliced = [{k: v for k, v in r.items() if k in cols} for r in sliced]
            headers = {"content-range": f"0-{max(len(sliced)-1,0)}/{len(matched)}"}
            return httpx.Response(200, json=sliced, headers=headers)

        if request.method == "POST":
            body = json.loads(request.content.decode() or "{}")
            items = body if isinstance(body, list) else [body]
            inserted: list[dict[str, Any]] = []
            for item in items:
                row = dict(item)
                row.setdefault("id", str(uuid4()))
                now = self._next_iso()
                row.setdefault("created_at", now)
                row.setdefault("updated_at", now)
                rows.append(row)
                inserted.append(dict(row))
            return httpx.Response(201, json=inserted)

        if request.method == "PATCH":
            payload = json.loads(request.content.decode() or "{}")
            updated: list[dict[str, Any]] = []
            for row in rows:
                if self._matches(row, query):
                    row.update(payload)
                    row["updated_at"] = self._next_iso()
                    updated.append(dict(row))
            return httpx.Response(200, json=updated)

        return httpx.Response(405, json={"message": "Method not allowed"})


def _seed() -> tuple[AdminSupabaseStore, dict[str, str]]:
    store = AdminSupabaseStore()
    org_a = str(uuid4())
    org_b = str(uuid4())
    sa_id = str(uuid4())
    owner_id = str(uuid4())
    admin_id = str(uuid4())
    recruiter_id = str(uuid4())
    viewer_id = str(uuid4())
    suspended_id = str(uuid4())

    store.organizations.extend(
        [
            {"id": org_a, "name": "Acme Hiring", "slug": "acme-hiring", "status": "active", "created_at": "2026-12-20T09:00:00+00:00"},
            {"id": org_b, "name": "Beta Corp", "slug": "beta-corp", "status": "suspended", "created_at": "2026-12-21T09:00:00+00:00"},
        ]
    )
    store.profiles.extend(
        [
            {"id": sa_id, "email": "super@hirepilot.ai", "full_name": "Platform SA", "is_super_admin": True, "account_status": "active", "onboarding_completed": True, "created_at": "2026-12-19T09:00:00+00:00"},
            {"id": owner_id, "email": "owner@acme.io", "full_name": "Org Owner", "is_super_admin": False, "account_status": "active", "onboarding_completed": True, "created_at": "2026-12-20T09:00:00+00:00"},
            {"id": admin_id, "email": "admin@acme.io", "full_name": "Org Admin", "is_super_admin": False, "account_status": "active", "onboarding_completed": True, "created_at": "2026-12-20T09:30:00+00:00"},
            {"id": recruiter_id, "email": "recruiter@acme.io", "full_name": "Recruiter", "is_super_admin": False, "account_status": "active", "onboarding_completed": True, "created_at": "2026-12-21T09:00:00+00:00"},
            {"id": viewer_id, "email": "viewer@acme.io", "full_name": "Viewer", "is_super_admin": False, "account_status": "active", "onboarding_completed": True, "created_at": "2026-12-21T10:00:00+00:00"},
            {"id": suspended_id, "email": "suspended@acme.io", "full_name": "Suspended", "is_super_admin": False, "account_status": "suspended", "onboarding_completed": True, "created_at": "2026-12-21T11:00:00+00:00"},
        ]
    )
    for uid, role in [
        (owner_id, "owner"),
        (admin_id, "admin"),
        (recruiter_id, "recruiter"),
        (viewer_id, "viewer"),
        (suspended_id, "recruiter"),
    ]:
        store.organization_members.append(
            {"id": str(uuid4()), "organization_id": org_a, "user_id": uid, "role": role, "status": "active", "created_at": "2026-12-20T10:00:00+00:00"}
        )

    store.candidates.append(
        {
            "id": str(uuid4()),
            "organization_id": org_a,
            "full_name": "Alice Secret",
            "email": "alice-private@example.com",
            "phone": "+1-555-0100",
            "current_title": "Senior Engineer",
            "pipeline_stage": "matched",
            "raw_text": "PRIVATE RESUME DUMP MUST NEVER LEAK",
            "created_at": "2026-12-22T09:00:00+00:00",
        }
    )
    store.resumes.append(
        {
            "id": str(uuid4()),
            "organization_id": org_a,
            "storage_path": "org/secret/alice.pdf",
            "raw_text": "PRIVATE RESUME TEXT",
            "created_at": "2026-12-22T09:00:00+00:00",
        }
    )
    store.jobs.append(
        {"id": str(uuid4()), "organization_id": org_a, "title": "Staff Python Engineer", "status": "open", "department": "Eng", "created_at": "2026-12-22T09:00:00+00:00"}
    )
    store.approval_requests.append(
        {"id": str(uuid4()), "organization_id": org_a, "status": "pending", "created_at": "2026-12-22T10:00:00+00:00"}
    )
    store.evaluation_runs.append(
        {"id": str(uuid4()), "organization_id": org_a, "pass_rate": 96.5, "created_at": "2026-12-22T11:00:00+00:00"}
    )
    run_id = str(uuid4())
    store.agent_runs.append(
        {
            "id": run_id,
            "organization_id": org_a,
            "user_id": recruiter_id,
            "workflow_name": "langgraph_agent:candidate_search",
            "status": "completed",
            "latency_ms": 140,
            "token_usage": {},
            "estimated_cost_usd": None,
            "error_message": "Bearer secret-jwt-token",
            "created_at": "2026-12-22T12:00:00+00:00",
        }
    )
    store.agent_tool_logs.append(
        {
            "id": str(uuid4()),
            "organization_id": org_a,
            "agent_run_id": run_id,
            "tool_name": "send_email",
            "status": "failed",
            "requires_approval": True,
            "duration_ms": 20,
            "tool_input": {"body": "Confidential email body", "api_key": "AIzaKey999"},
            "tool_output": {"error": "mock failure"},
            "created_at": "2026-12-22T12:00:01+00:00",
        }
    )

    return store, {
        "org_a": org_a,
        "org_b": org_b,
        "sa_id": sa_id,
        "owner_id": owner_id,
        "admin_id": admin_id,
        "recruiter_id": recruiter_id,
        "viewer_id": viewer_id,
        "suspended_id": suspended_id,
    }


def _client(store: AdminSupabaseStore, *, settings: Any = None) -> TestClient:
    resolved_settings = settings or make_test_settings()
    app = create_app()
    supabase = SupabaseClient(
        settings=resolved_settings,
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(store.handler)),
    )
    app.dependency_overrides[get_settings] = lambda: resolved_settings
    app.dependency_overrides[get_supabase_client] = lambda: supabase
    return TestClient(app)


def _headers(uid: str, email: str, org_id: str | None = None) -> dict[str, str]:
    h = {"Authorization": f"Bearer {mint_jwt(sub=uid, email=email)}"}
    if org_id:
        h["X-Organization-Id"] = org_id
    return h


@pytest.mark.parametrize(
    ("role_key", "email"),
    [
        ("owner_id", "owner@acme.io"),
        ("admin_id", "admin@acme.io"),
        ("recruiter_id", "recruiter@acme.io"),
        ("viewer_id", "viewer@acme.io"),
    ],
)
def test_non_super_admins_blocked_from_all_admin_endpoints(role_key: str, email: str) -> None:
    store, ids = _seed()
    client = _client(store)
    h = _headers(ids[role_key], email, ids["org_a"])

    for method, path in [
        ("GET", "/api/v1/admin/overview"),
        ("GET", "/api/v1/admin/users"),
        ("GET", f"/api/v1/admin/users/{ids['recruiter_id']}"),
        ("GET", "/api/v1/admin/organizations"),
        ("GET", f"/api/v1/admin/organizations/{ids['org_a']}"),
        ("GET", "/api/v1/admin/ai-monitoring"),
        ("GET", "/api/v1/admin/agent-logs"),
        ("GET", "/api/v1/admin/audit-logs"),
        ("GET", "/api/v1/admin/settings"),
    ]:
        resp = client.request(method, path, headers=h)
        assert resp.status_code == 403, f"{email} got {resp.status_code} on {path}"

    # Unauthenticated gets 401
    assert client.get("/api/v1/admin/overview").status_code == 401


def test_suspended_user_blocked_on_workspace_routes() -> None:
    store, ids = _seed()
    client = _client(store)
    h = _headers(ids["suspended_id"], "suspended@acme.io", ids["org_a"])
    resp = client.get("/api/v1/dashboard/overview", headers=h)
    assert resp.status_code == 403
    assert "suspended" in resp.text.lower()


def test_super_admin_overview_metrics_org_privacy_ai_monitoring_and_mutations() -> None:
    store, ids = _seed()
    client = _client(store)
    # Super admin has NO recruiter org membership and still accesses /api/v1/admin/*
    sa_h = _headers(ids["sa_id"], "super@hirepilot.ai")

    # 1. Overview real counts (zero fake numbers)
    ov = client.get("/api/v1/admin/overview", headers=sa_h)
    assert ov.status_code == 200
    body = ov.json()
    assert body["total_users"] == 6
    assert body["total_organizations"] == 2
    assert body["active_organizations"] == 1
    assert body["total_candidates"] == 1
    assert body["total_resumes"] == 1
    assert body["total_jobs"] == 1
    assert body["pending_approvals"] == 1
    assert body["avg_eval_pass_rate"] == 96.5

    # 2. Self-suspend blocked with 409
    self_susp = client.patch(
        f"/api/v1/admin/users/{ids['sa_id']}/status",
        headers=sa_h,
        json={"status": "suspended", "reason": "test"},
    )
    assert self_susp.status_code == 409

    # 3. Suspend another user + audit logged
    susp = client.patch(
        f"/api/v1/admin/users/{ids['recruiter_id']}/status",
        headers=sa_h,
        json={"status": "suspended", "reason": "Policy review"},
    )
    assert susp.status_code == 200
    assert susp.json()["account_status"] == "suspended"

    # 4. Promoting to super_admin via org role endpoint blocked (422)
    esc = client.patch(
        f"/api/v1/admin/users/{ids['viewer_id']}/role",
        headers=sa_h,
        json={"organization_id": ids["org_a"], "role": "super_admin"},
    )
    assert esc.status_code == 422

    # 5. Valid org role change + audit logged
    role_up = client.patch(
        f"/api/v1/admin/users/{ids['viewer_id']}/role",
        headers=sa_h,
        json={"organization_id": ids["org_a"], "role": "recruiter"},
    )
    assert role_up.status_code == 200

    # 6. Org detail omits candidate raw_text, email, phone, and resume storage path
    org_detail = client.get(f"/api/v1/admin/organizations/{ids['org_a']}", headers=sa_h)
    assert org_detail.status_code == 200
    raw_org = org_detail.text
    assert "PRIVATE RESUME DUMP" not in raw_org
    assert "alice-private@example.com" not in raw_org
    assert "+1-555-0100" not in raw_org
    assert "org/secret/alice.pdf" not in raw_org
    assert org_detail.json()["candidates"][0]["full_name"] == "Alice Secret"

    # 7. Suspend org + audit logged
    org_susp = client.patch(
        f"/api/v1/admin/organizations/{ids['org_b']}/status",
        headers=sa_h,
        json={"status": "active", "reason": "Restored"},
    )
    assert org_susp.status_code == 200
    assert org_susp.json()["status"] == "active"

    # 8. AI monitoring reports honest null telemetry when absent + redacted agent logs
    mon = client.get("/api/v1/admin/ai-monitoring", headers=sa_h).json()
    assert mon["total_runs"] == 1
    assert mon["telemetry_available"] is False
    assert mon["total_input_tokens"] is None
    assert mon["total_estimated_cost_usd"] is None
    assert mon["top_tools"][0]["tool_name"] == "send_email"

    logs = client.get("/api/v1/admin/agent-logs", headers=sa_h)
    assert logs.status_code == 200
    logs_raw = logs.text
    assert "secret-jwt-token" not in logs_raw
    assert "Confidential email body" not in logs_raw
    assert "AIzaKey999" not in logs_raw

    # 9. Settings never expose secrets and reject unknown keys
    settings_resp = client.get("/api/v1/admin/settings", headers=sa_h)
    assert settings_resp.status_code == 200
    s_text = settings_resp.text.lower()
    assert "api_key" not in s_text
    assert "jwt_secret" not in s_text
    assert "service_role" not in s_text

    assert (
        client.patch(
            "/api/v1/admin/settings",
            headers=sa_h,
            json={"gemini_api_key": "steal"},
        ).status_code
        == 422
    )
    upd = client.patch(
        "/api/v1/admin/settings",
        headers=sa_h,
        json={"maintenance_mode": True, "feature_flags": {"evaluations": False}},
    )
    assert upd.status_code == 200
    assert upd.json()["maintenance_mode"] is True
    assert upd.json()["feature_flags"]["evaluations"] is False

    # 10. All 4 sensitive mutations wrote platform_audit_logs
    audit_actions = [a["action"] for a in store.platform_audit_logs]
    assert "admin.user_status_changed" in audit_actions
    assert "admin.user_role_changed" in audit_actions
    assert "admin.org_status_changed" in audit_actions
    assert "admin.settings_updated" in audit_actions

    audit_resp = client.get("/api/v1/admin/audit-logs?scope=platform", headers=sa_h)
    assert audit_resp.status_code == 200
    assert audit_resp.json()["total"] >= 4


def test_agent_summaries_and_errors_redact_emails_and_secrets() -> None:
    store, ids = _seed()
    store.agent_runs.append(
        {
            "id": str(uuid4()),
            "organization_id": ids["org_a"],
            "user_id": ids["recruiter_id"],
            "workflow_name": "resume_match",
            "status": "failed",
            "input_summary": "Match alice.private@example.com using Bearer tok-secret-123",
            "output_summary": "Failed for bob@corp.io with key AIzaSySecretKey",
            "latency_ms": 90,
            "token_usage": {},
            "estimated_cost_usd": None,
            "error_message": "Timeout emailing carol@corp.io",
            "created_at": "2026-12-23T12:00:00+00:00",
        }
    )
    client = _client(store)
    sa_h = _headers(ids["sa_id"], "super@hirepilot.ai")

    for path in ("/api/v1/admin/agent-logs", "/api/v1/admin/ai-monitoring"):
        raw = client.get(path, headers=sa_h).text
        assert "alice.private@example.com" not in raw
        assert "tok-secret-123" not in raw
        assert "bob@corp.io" not in raw
        assert "AIzaSySecretKey" not in raw
        assert "carol@corp.io" not in raw


def test_audit_reason_redacts_secrets() -> None:
    store, ids = _seed()
    client = _client(store)
    sa_h = _headers(ids["sa_id"], "super@hirepilot.ai")
    resp = client.patch(
        f"/api/v1/admin/users/{ids['recruiter_id']}/status",
        headers=sa_h,
        json={"status": "suspended", "reason": "Leaked Bearer super-secret-jwt for alice@example.com"},
    )
    assert resp.status_code == 200
    audit_raw = client.get("/api/v1/admin/audit-logs?scope=platform", headers=sa_h).text
    assert "super-secret-jwt" not in audit_raw
    assert "alice@example.com" not in audit_raw


def test_overview_eval_none_and_uses_exact_counts() -> None:
    store, ids = _seed()
    store.evaluation_runs.clear()
    client = _client(store)
    sa_h = _headers(ids["sa_id"], "super@hirepilot.ai")

    ov = client.get("/api/v1/admin/overview", headers=sa_h)
    assert ov.status_code == 200
    assert ov.json()["avg_eval_pass_rate"] is None

    # Verify profiles/orgs totals come from Content-Range count header, not 1000-row slice cap.
    base_handler = store.handler

    def counting_handler(request: httpx.Request) -> httpx.Response:
        resp = base_handler(request)
        if (
            request.method == "GET"
            and request.headers.get("prefer") == "count=exact"
            and request.url.path == "/rest/v1/profiles"
        ):
            return httpx.Response(200, json=resp.json(), headers={"content-range": "0-0/1234"})
        if (
            request.method == "GET"
            and request.headers.get("prefer") == "count=exact"
            and request.url.path == "/rest/v1/organizations"
        ):
            return httpx.Response(200, json=resp.json(), headers={"content-range": "0-0/1050"})
        return resp

    settings = make_test_settings()
    app = create_app()
    supabase = SupabaseClient(
        settings=settings,
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(counting_handler)),
    )
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_supabase_client] = lambda: supabase
    ov2 = TestClient(app).get("/api/v1/admin/overview", headers=sa_h)
    assert ov2.status_code == 200
    assert ov2.json()["total_users"] == 1234
    assert ov2.json()["total_organizations"] == 1050


def test_profile_settings_cannot_escalate_and_pagination_capped() -> None:
    store, ids = _seed()
    client = _client(store)
    rec_h = _headers(ids["recruiter_id"], "recruiter@acme.io", ids["org_a"])
    prof_resp = client.patch(
        "/api/v1/settings/profile",
        headers=rec_h,
        json={"full_name": "Updated Name", "is_super_admin": True, "account_status": "suspended"},
    )
    assert prof_resp.status_code == 200
    rec_row = next(p for p in store.profiles if p["id"] == ids["recruiter_id"])
    assert rec_row["is_super_admin"] is False
    assert rec_row["account_status"] == "active"

    sa_h = _headers(ids["sa_id"], "super@hirepilot.ai")
    for path in (
        "/api/v1/admin/users?page_size=101",
        "/api/v1/admin/organizations?page_size=101",
        "/api/v1/admin/agent-logs?page_size=101",
        "/api/v1/admin/audit-logs?page_size=101",
    ):
        assert client.get(path, headers=sa_h).status_code == 422


def test_role_change_last_owner_trigger_returns_409() -> None:
    store, ids = _seed()
    base_handler = store.handler

    def trigger_handler(request: httpx.Request) -> httpx.Response:
        if request.method == "PATCH" and request.url.path == "/rest/v1/organization_members":
            return httpx.Response(
                400,
                json={"message": "Cannot demote or suspend the last active owner of organization"},
            )
        return base_handler(request)

    settings = make_test_settings()
    app = create_app()
    supabase = SupabaseClient(
        settings=settings,
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(trigger_handler)),
    )
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_supabase_client] = lambda: supabase
    sa_h = _headers(ids["sa_id"], "super@hirepilot.ai")
    resp = TestClient(app).patch(
        f"/api/v1/admin/users/{ids['owner_id']}/role",
        headers=sa_h,
        json={"organization_id": ids["org_a"], "role": "admin"},
    )
    assert resp.status_code == 409


def test_migration_009_protects_insert_and_org_status_and_audit_rls() -> None:
    from pathlib import Path

    sql_path = Path(__file__).resolve().parents[2] / "supabase" / "migrations" / "009_phase11_super_admin.sql"
    sql = sql_path.read_text(encoding="utf-8").lower()
    assert "before insert or update on public.profiles" in sql
    assert "new.is_super_admin is true" in sql
    assert "new.account_status is distinct from 'active'" in sql
    assert "protect_organization_status" in sql
    assert "before update on public.organizations" in sql
    assert "for insert" not in sql
    assert "for update" not in sql
    assert "for delete" not in sql


@pytest.mark.parametrize(
    ("role_key", "email"),
    [
        ("owner_id", "owner@acme.io"),
        ("admin_id", "admin@acme.io"),
        ("recruiter_id", "recruiter@acme.io"),
        ("viewer_id", "viewer@acme.io"),
    ],
)
def test_non_super_admins_blocked_from_all_admin_mutations(role_key: str, email: str) -> None:
    store, ids = _seed()
    client = _client(store)
    h = _headers(ids[role_key], email, ids["org_a"])

    mutations = [
        ("PATCH", f"/api/v1/admin/users/{ids['viewer_id']}/status", {"status": "suspended", "reason": "attempt"}),
        (
            "PATCH",
            f"/api/v1/admin/users/{ids['viewer_id']}/role",
            {"organization_id": ids["org_a"], "role": "admin"},
        ),
        ("PATCH", f"/api/v1/admin/organizations/{ids['org_a']}/status", {"status": "suspended"}),
        ("PATCH", "/api/v1/admin/settings", {"maintenance_mode": True}),
    ]
    for method, path, body in mutations:
        resp = client.request(method, path, headers=h, json=body)
        assert resp.status_code == 403, f"{email} got {resp.status_code} on {method} {path}"

    assert all(p["account_status"] == "active" for p in store.profiles if p["id"] == ids["viewer_id"])
    assert len(store.platform_audit_logs) == 0


def test_forged_jwt_super_admin_claim_and_suspended_super_admin_blocked() -> None:
    store, ids = _seed()
    client = _client(store)

    forged_token = mint_jwt(
        sub=ids["recruiter_id"],
        email="recruiter@acme.io",
        extra_claims={"is_super_admin": True, "role": "super_admin"},
    )
    resp = client.get(
        "/api/v1/admin/overview",
        headers={"Authorization": f"Bearer {forged_token}"},
    )
    assert resp.status_code == 403

    suspended_sa_id = str(uuid4())
    store.profiles.append(
        {
            "id": suspended_sa_id,
            "email": "suspended-sa@hirepilot.ai",
            "full_name": "Suspended SA",
            "is_super_admin": True,
            "account_status": "suspended",
            "created_at": "2026-12-01T00:00:00+00:00",
        }
    )
    resp2 = client.get(
        "/api/v1/admin/overview",
        headers=_headers(suspended_sa_id, "suspended-sa@hirepilot.ai"),
    )
    assert resp2.status_code == 403
    assert "suspended" in resp2.text.lower()


def test_settings_rejects_unknown_feature_flag_keys_and_uses_injected_settings() -> None:
    store, ids = _seed()
    settings = make_test_settings(
        GOOGLE_CALENDAR_ACCESS_TOKEN="ya29.injected-token",
        GOOGLE_CALENDAR_ID="primary",
        RESEND_API_KEY="",
        EMAIL_FROM="",
    )
    client = _client(store, settings=settings)
    sa_h = _headers(ids["sa_id"], "super@hirepilot.ai")

    bad_flag = client.patch(
        "/api/v1/admin/settings",
        headers=sa_h,
        json={"feature_flags": {"unknown_evil_flag": True}},
    )
    assert bad_flag.status_code == 422

    got = client.get("/api/v1/admin/settings", headers=sa_h)
    assert got.status_code == 200
    assert got.json()["integrations"]["google_calendar"] is True
    assert got.json()["integrations"]["resend"] is False


def test_overview_and_ai_monitoring_use_exact_counts_beyond_slice_limits() -> None:
    store, ids = _seed()
    sa_h = _headers(ids["sa_id"], "super@hirepilot.ai")

    def _override_handler(request: httpx.Request) -> httpx.Response:
        resp = store.handler(request)
        if request.headers.get("prefer") == "count=exact":
            if request.url.path == "/rest/v1/organizations":
                if request.url.params.get("status") == "eq.active":
                    return httpx.Response(200, json=resp.json(), headers={"content-range": "0-0/1450"})
                return httpx.Response(200, json=resp.json(), headers={"content-range": "0-0/1500"})
            if request.url.path == "/rest/v1/agent_runs":
                st = request.url.params.get("status")
                if st == "eq.completed":
                    return httpx.Response(200, json=resp.json(), headers={"content-range": "0-0/790"})
                if st == "eq.failed":
                    return httpx.Response(200, json=resp.json(), headers={"content-range": "0-0/22"})
                return httpx.Response(200, json=resp.json(), headers={"content-range": "0-0/812"})
        return resp

    settings = make_test_settings()
    app = create_app()
    supabase = SupabaseClient(
        settings=settings,
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(_override_handler)),
    )
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_supabase_client] = lambda: supabase
    client = TestClient(app)

    ov = client.get("/api/v1/admin/overview", headers=sa_h)
    assert ov.status_code == 200
    assert ov.json()["total_organizations"] == 1500
    assert ov.json()["active_organizations"] == 1450

    ai = client.get("/api/v1/admin/ai-monitoring", headers=sa_h)
    assert ai.status_code == 200
    body = ai.json()
    assert body["total_runs"] == 812
    assert body["completed_runs"] == 790
    assert body["failed_runs"] == 22


def test_ai_monitoring_reports_null_telemetry_when_absent() -> None:
    store, ids = _seed()
    store.agent_runs = [
        {
            "id": str(uuid4()),
            "organization_id": ids["org_a"],
            "user_id": ids["recruiter_id"],
            "workflow_name": "candidate_search",
            "status": "completed",
            "latency_ms": 120,
            "token_usage": {},
            "estimated_cost_usd": None,
            "error_message": None,
            "created_at": "2026-12-20T00:00:00+00:00",
        }
    ]
    client = _client(store)
    sa_h = _headers(ids["sa_id"], "super@hirepilot.ai")
    res = client.get("/api/v1/admin/ai-monitoring", headers=sa_h)
    assert res.status_code == 200
    body = res.json()
    assert body["telemetry_available"] is False
    assert body["total_input_tokens"] is None
    assert body["total_output_tokens"] is None
    assert body["total_estimated_cost_usd"] is None
