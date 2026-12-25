"""Phase 8 TDD unit + integration tests: eval dataset, real runner, summary, observability, RBAC, monitoring."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import sys
from typing import Any
from urllib.parse import parse_qs
from uuid import uuid4

from fastapi.testclient import TestClient
import httpx
import pytest

_REPO_ROOT = Path(__file__).resolve().parents[2]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from app.core.config import get_settings
from app.core.monitoring import estimate_api_cost_usd, init_sentry, scrub_sentry_event
from app.core.supabase import SupabaseClient, get_supabase_client
from app.main import create_app
from evaluation.phase8_eval_runner import DEFAULT_DATASET_PATH, run_phase8_evaluation
from tests.conftest import make_test_settings, mint_jwt


class Phase8SupabaseStore:
    """In-memory PostgREST mock for evaluation runs/cases, agent runs/tool logs, and audit logs."""

    def __init__(self) -> None:
        self.organizations: list[dict[str, Any]] = []
        self.profiles: list[dict[str, Any]] = []
        self.organization_members: list[dict[str, Any]] = []
        self.evaluation_runs: list[dict[str, Any]] = []
        self.evaluation_cases: list[dict[str, Any]] = []
        self.agent_runs: list[dict[str, Any]] = []
        self.agent_tool_logs: list[dict[str, Any]] = []
        self.audit_logs: list[dict[str, Any]] = []
        self._seq = 0

    def _next_iso(self) -> str:
        self._seq += 1
        base = datetime(2026, 12, 22, 12, 0, 0, tzinfo=timezone.utc) + timedelta(seconds=self._seq)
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

    def add_org_user(self, *, org_id: str, user_id: str, role: str, name: str = "User") -> None:
        if not any(o["id"] == org_id for o in self.organizations):
            self.organizations.append({"id": org_id, "name": "Org", "slug": f"org-{org_id[:6]}"})
        self.profiles.append(
            {"id": user_id, "email": f"{role}@example.com", "full_name": name, "onboarding_completed": True}
        )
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

        if request.method == "GET":
            matched = [dict(r) for r in rows if self._matches(r, query)]
            order = query.get("order", [None])[0]
            if order:
                col, _, direction = order.partition(".")
                matched.sort(key=lambda r: str(r.get(col) or ""), reverse=(direction == "desc"))
            offset = int(query.get("offset", ["0"])[0])
            limit = int(query.get("limit", ["1000"])[0])
            sliced = matched[offset : offset + limit]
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

        return httpx.Response(405, json={"message": "Method not allowed"})


def _client(store: Phase8SupabaseStore) -> TestClient:
    settings = make_test_settings()
    app = create_app()
    supabase = SupabaseClient(
        settings=settings,
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(store.handler)),
    )
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_supabase_client] = lambda: supabase
    return TestClient(app)


def _headers(user_id: str, org_id: str, role: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {mint_jwt(sub=user_id, email=f'{role}@example.com')}",
        "X-Organization-Id": org_id,
    }


def test_phase8_dataset_has_54_cases_across_9_categories() -> None:
    data = json.loads(Path(DEFAULT_DATASET_PATH).read_text(encoding="utf-8"))
    assert len(data["categories"]) == 9
    assert len(data["cases"]) >= 50
    by_cat: dict[str, int] = {}
    for c in data["cases"]:
        by_cat[c["category"]] = by_cat.get(c["category"], 0) + 1
    assert set(by_cat.keys()) == set(data["categories"])
    assert all(count >= 6 for count in by_cat.values())


@pytest.mark.asyncio
async def test_phase8_runner_executes_all_real_cases_with_honest_offline_telemetry() -> None:
    report = await run_phase8_evaluation(mode="offline", settings=make_test_settings())
    assert report["total_cases"] == 54
    assert len(report["cases"]) == 54
    assert len(report["category_metrics"]) == 9
    assert report["telemetry_available"] is False
    assert report["estimated_cost_usd"] is None
    assert report["metrics"]["token_usage"] is None
    assert report["metrics"]["estimated_cost_usd"] is None
    assert report["latency_ms"] >= 0
    assert report["passed_cases"] == 54, [c for c in report["cases"] if not c["passed"]]


def test_monitoring_cost_estimator_and_sentry_noop_and_scrub() -> None:
    assert estimate_api_cost_usd("gemini-2.5-flash", None, 100) is None
    assert estimate_api_cost_usd("gemini-2.5-flash", 100, None) is None
    assert estimate_api_cost_usd("unknown-model-xyz", 1000, 1000) is None

    settings = make_test_settings()
    assert init_sentry(settings) is False

    scrubbed = scrub_sentry_event(
        {
            "request": {
                "headers": {"Authorization": "Bearer secret-jwt", "X-Api-Key": "AIzaSecret"},
                "data": {"password": "hunter2", "email": "alice@example.com"},
            }
        }
    )
    serialized = json.dumps(scrubbed)
    assert "secret-jwt" not in serialized
    assert "AIzaSecret" not in serialized
    assert "hunter2" not in serialized


def test_evaluations_summary_observability_rbac_and_org_isolation() -> None:
    store = Phase8SupabaseStore()
    org_a = str(uuid4())
    org_b = str(uuid4())
    admin_a = str(uuid4())
    viewer_a = str(uuid4())
    admin_b = str(uuid4())

    store.add_org_user(org_id=org_a, user_id=admin_a, role="admin")
    store.add_org_user(org_id=org_a, user_id=viewer_a, role="viewer")
    store.add_org_user(org_id=org_b, user_id=admin_b, role="admin")

    client = _client(store)
    admin_h = _headers(admin_a, org_a, "admin")
    viewer_h = _headers(viewer_a, org_a, "viewer")
    other_h = _headers(admin_b, org_b, "admin")

    # Empty state returns zeros/nulls honestly (no fake numbers)
    empty = client.get("/api/v1/evaluations/summary", headers=admin_h)
    assert empty.status_code == 200
    assert empty.json()["total_runs"] == 0
    assert empty.json()["overall_success_rate"] is None
    assert empty.json()["total_estimated_cost_usd"] is None
    assert empty.json()["telemetry_available"] is False

    # Viewer cannot trigger eval runs (403)
    assert (
        client.post(
            "/api/v1/evaluations/runs",
            headers=viewer_h,
            json={"suite_name": "phase8_full_suite"},
        ).status_code
        == 403
    )

    # Admin runs full 54-case suite
    run_resp = client.post(
        "/api/v1/evaluations/runs",
        headers=admin_h,
        json={"suite_name": "phase8_full_suite"},
    )
    assert run_resp.status_code == 201
    run_data = run_resp.json()
    assert run_data["run"]["total_cases"] == 54
    assert len(run_data["cases"]) == 54
    assert run_data["run"]["telemetry_available"] is False
    assert run_data["run"]["estimated_cost_usd"] is None

    # Summary reflects real run in org_a only
    summary_a = client.get("/api/v1/evaluations/summary", headers=admin_h).json()
    assert summary_a["total_runs"] == 1
    assert summary_a["overall_success_rate"] == run_data["run"]["pass_rate"]
    assert len(summary_a["category_metrics"]) == 9
    assert summary_a["total_estimated_cost_usd"] is None

    summary_b = client.get("/api/v1/evaluations/summary", headers=other_h).json()
    assert summary_b["total_runs"] == 0

    # Observability returns org-scoped redacted agent runs & tool logs
    ar_a = str(uuid4())
    ar_b = str(uuid4())
    store.agent_runs.extend(
        [
            {
                "id": ar_a,
                "organization_id": org_a,
                "user_id": admin_a,
                "workflow_name": "langgraph_agent:approval_request",
                "status": "awaiting_approval",
                "latency_ms": 42,
                "token_usage": {},
                "estimated_cost_usd": None,
                "error_message": "Bearer secret-token leaked",
            },
            {
                "id": ar_b,
                "organization_id": org_b,
                "user_id": admin_b,
                "workflow_name": "langgraph_agent:candidate_search",
                "status": "completed",
                "latency_ms": 15,
                "token_usage": {},
            },
        ]
    )
    store.agent_tool_logs.append(
        {
            "id": str(uuid4()),
            "organization_id": org_a,
            "agent_run_id": ar_a,
            "tool_name": "send_email",
            "status": "awaiting_approval",
            "requires_approval": True,
            "duration_ms": 10,
            "tool_input": {"body": "Super secret email", "api_key": "AIzaKey123"},
            "tool_output": {"provider": "mock_email", "is_mock": True},
        }
    )

    obs = client.get("/api/v1/evaluations/observability", headers=admin_h)
    assert obs.status_code == 200
    obs_body = obs.json()
    assert obs_body["total"] == 1
    assert obs_body["items"][0]["id"] == ar_a
    serialized = json.dumps(obs_body)
    assert "secret-token" not in serialized
    assert "Super secret email" not in serialized
    assert "AIzaKey123" not in serialized
