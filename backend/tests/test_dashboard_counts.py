"""TDD tests for lightweight GET /api/v1/dashboard/counts endpoint."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import uuid4

from tests.conftest import (
    TEST_SERVICE_ROLE_KEY,
    build_test_client,
    make_test_settings,
    mint_jwt,
)
from tests.test_auth_and_overview import FakeSupabaseStore


def _seed_two_orgs(store: FakeSupabaseStore) -> dict[str, str]:
    now = datetime.now(timezone.utc)
    org_a = str(uuid4())
    org_b = str(uuid4())
    user_a = str(uuid4())

    store.organizations.extend(
        [
            {"id": org_a, "name": "Org Alpha", "slug": "org-alpha"},
            {"id": org_b, "name": "Org Beta", "slug": "org-beta"},
        ]
    )
    store.profiles.append(
        {
            "id": user_a,
            "email": "recruiter@alpha.test",
            "full_name": "Alpha Recruiter",
            "default_organization_id": org_a,
        }
    )
    store.organization_members.append(
        {
            "id": str(uuid4()),
            "organization_id": org_a,
            "user_id": user_a,
            "role": "recruiter",
            "status": "active",
            "created_at": now.isoformat(),
        }
    )

    # Org A: 2 candidates, 1 open job (+ 1 closed), 2 pending approvals (+ 1 approved),
    # 2 upcoming scheduled/rescheduled interviews (+ 1 past, + 1 cancelled).
    store.candidates.extend(
        [
            {"id": str(uuid4()), "organization_id": org_a, "full_name": "Cand A1"},
            {"id": str(uuid4()), "organization_id": org_a, "full_name": "Cand A2"},
            {"id": str(uuid4()), "organization_id": org_b, "full_name": "Cand B1"},
        ]
    )
    store.jobs.extend(
        [
            {"id": str(uuid4()), "organization_id": org_a, "status": "open"},
            {"id": str(uuid4()), "organization_id": org_a, "status": "closed"},
            {"id": str(uuid4()), "organization_id": org_b, "status": "open"},
        ]
    )
    store.approval_requests.extend(
        [
            {"id": str(uuid4()), "organization_id": org_a, "status": "pending"},
            {"id": str(uuid4()), "organization_id": org_a, "status": "pending"},
            {"id": str(uuid4()), "organization_id": org_a, "status": "approved"},
            {"id": str(uuid4()), "organization_id": org_b, "status": "pending"},
        ]
    )
    store.interview_events.extend(
        [
            {
                "id": str(uuid4()),
                "organization_id": org_a,
                "status": "scheduled",
                "scheduled_start": (now + timedelta(days=1)).isoformat(),
            },
            {
                "id": str(uuid4()),
                "organization_id": org_a,
                "status": "rescheduled",
                "scheduled_start": (now + timedelta(days=2)).isoformat(),
            },
            {
                "id": str(uuid4()),
                "organization_id": org_a,
                "status": "scheduled",
                "scheduled_start": (now - timedelta(days=1)).isoformat(),
            },
            {
                "id": str(uuid4()),
                "organization_id": org_a,
                "status": "cancelled",
                "scheduled_start": (now + timedelta(days=3)).isoformat(),
            },
            {
                "id": str(uuid4()),
                "organization_id": org_b,
                "status": "scheduled",
                "scheduled_start": (now + timedelta(days=1)).isoformat(),
            },
        ]
    )

    return {"org_a": org_a, "org_b": org_b, "user_a": user_a}


def test_dashboard_counts_requires_authentication() -> None:
    store = FakeSupabaseStore()
    settings = make_test_settings()
    with build_test_client(settings=settings, transport_handler=store.handle) as client:
        resp = client.get("/api/v1/dashboard/counts")
    assert resp.status_code == 401


def test_dashboard_counts_returns_minimal_tenant_isolated_counts_with_count_only_queries() -> None:
    store = FakeSupabaseStore()
    ids = _seed_two_orgs(store)
    settings = make_test_settings()
    token = mint_jwt(sub=ids["user_a"], email="recruiter@alpha.test")

    with build_test_client(settings=settings, transport_handler=store.handle) as client:
        resp = client.get(
            "/api/v1/dashboard/counts",
            headers={"Authorization": f"Bearer {token}"},
        )

    assert resp.status_code == 200
    body = resp.json()
    assert set(body.keys()) == {
        "organization_id",
        "pending_approvals",
        "upcoming_interviews",
        "active_jobs",
        "candidates",
    }
    assert body["organization_id"] == ids["org_a"]
    assert body["candidates"] == 2
    assert body["active_jobs"] == 1
    assert body["pending_approvals"] == 2
    assert body["upcoming_interviews"] == 2

    # Ensure domain queries use user JWT (not service_role) and never dump full records.
    domain_tables = {
        "/rest/v1/candidates",
        "/rest/v1/jobs",
        "/rest/v1/approval_requests",
        "/rest/v1/interview_events",
    }
    domain_reqs = [req for req in store.seen_requests if req[1] in domain_tables]
    assert len(domain_reqs) == 4
    for method, path, query, auth_header in domain_reqs:
        assert method == "GET"
        assert auth_header == f"Bearer {token}", f"{path} should use user token, not {auth_header}"
        assert TEST_SERVICE_ROLE_KEY not in auth_header
        assert query.get("select") == ["id"], f"{path} must only select id for count query"
        assert query.get("organization_id") == [f"eq.{ids['org_a']}"]


def test_dashboard_counts_denies_cross_organization_header() -> None:
    store = FakeSupabaseStore()
    ids = _seed_two_orgs(store)
    settings = make_test_settings()
    token = mint_jwt(sub=ids["user_a"], email="recruiter@alpha.test")

    with build_test_client(settings=settings, transport_handler=store.handle) as client:
        resp = client.get(
            "/api/v1/dashboard/counts",
            headers={
                "Authorization": f"Bearer {token}",
                "X-Organization-Id": ids["org_b"],
            },
        )
    assert resp.status_code == 403
