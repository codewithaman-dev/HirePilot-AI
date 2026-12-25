"""Phase 2 tests for RBAC permissions, onboarding metadata, settings/team APIs, and dashboard analytics."""

from __future__ import annotations

import json
import re
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import parse_qs
from uuid import uuid4

import httpx
import pytest
from fastapi import HTTPException

from app.core.permissions import (
    Permission,
    get_role_permissions,
    has_permission,
    require_permission,
)
from app.core.security import CurrentUser
from app.models.entities import MemberRole
from tests.conftest import (
    TEST_SERVICE_ROLE_KEY,
    build_test_client,
    make_test_settings,
    mint_jwt,
)


class Phase2SupabaseStore:
    """In-memory mock of Supabase PostgREST & RPC endpoints supporting GET, POST, PATCH, DELETE."""

    def __init__(self) -> None:
        self.organizations: list[dict[str, Any]] = []
        self.profiles: list[dict[str, Any]] = []
        self.organization_members: list[dict[str, Any]] = []
        self.candidates: list[dict[str, Any]] = []
        self.resumes: list[dict[str, Any]] = []
        self.jobs: list[dict[str, Any]] = []
        self.candidate_job_matches: list[dict[str, Any]] = []
        self.approval_requests: list[dict[str, Any]] = []
        self.interview_events: list[dict[str, Any]] = []
        self.agent_runs: list[dict[str, Any]] = []
        self.audit_logs: list[dict[str, Any]] = []
        self.seen_requests: list[tuple[str, str, dict[str, list[str]], str]] = []

    def _table(self, name: str) -> list[dict[str, Any]]:
        return getattr(self, name)

    @staticmethod
    def _matches_filters(row: dict[str, Any], query: dict[str, list[str]]) -> bool:
        for key, values in query.items():
            if key in {"select", "order", "limit", "offset", "on_conflict"}:
                continue
            for expr in values:
                if expr.startswith("eq."):
                    if str(row.get(key)) != expr[3:]:
                        return False
                elif expr.startswith("gte."):
                    actual = row.get(key)
                    if actual is None or str(actual) < expr[4:]:
                        return False
                elif expr.startswith("in.(") and expr.endswith(")"):
                    allowed = set(expr[4:-1].split(","))
                    if str(row.get(key)) not in allowed:
                        return False
        return True

    def _handle_bootstrap_rpc(self, params: dict[str, Any]) -> dict[str, Any]:
        user_id = str(params["p_user_id"])
        email = str(params.get("p_email") or "")
        full_name = params.get("p_full_name")
        org_name = str(params["p_organization_name"])
        raw_slug = params.get("p_slug")
        org_type = params.get("p_organization_type")
        team_size = params.get("p_team_size")
        role_in_org = params.get("p_role_in_organization")
        now_iso = datetime.now(timezone.utc).isoformat()

        existing_member = next(
            (
                m
                for m in self.organization_members
                if str(m.get("user_id")) == user_id and m.get("status") == "active"
            ),
            None,
        )
        if existing_member is not None:
            org = next(
                o for o in self.organizations if str(o["id"]) == str(existing_member["organization_id"])
            )
            profile = next((p for p in self.profiles if str(p["id"]) == user_id), {})
            return {
                "organization": org,
                "role": existing_member["role"],
                "role_in_organization": profile.get("role_in_organization"),
                "onboarding_completed": True,
                "already_existed": True,
            }

        base_slug = (
            re.sub(r"[^a-z0-9]+", "-", (raw_slug or org_name).lower()).strip("-")[:60]
            or "organization"
        )
        org_id = str(uuid4())
        org = {
            "id": org_id,
            "name": org_name,
            "slug": base_slug,
            "organization_type": org_type,
            "team_size": team_size,
            "created_at": now_iso,
        }
        self.organizations.append(org)

        profile_payload = {
            "id": user_id,
            "email": email,
            "full_name": full_name,
            "role_in_organization": role_in_org,
            "onboarding_completed": True,
            "onboarding_completed_at": now_iso,
            "default_organization_id": org_id,
            "created_at": now_iso,
            "updated_at": now_iso,
        }
        existing_profile = next((p for p in self.profiles if str(p["id"]) == user_id), None)
        if existing_profile is not None:
            existing_profile.update(profile_payload)
        else:
            self.profiles.append(profile_payload)

        self.organization_members.append(
            {
                "id": str(uuid4()),
                "organization_id": org_id,
                "user_id": user_id,
                "role": "owner",
                "status": "active",
                "created_at": now_iso,
                "updated_at": now_iso,
            }
        )
        self.audit_logs.append(
            {
                "id": str(uuid4()),
                "organization_id": org_id,
                "actor_id": user_id,
                "actor_type": "user",
                "action": "organization.bootstrapped",
                "entity_type": "organization",
                "entity_id": org_id,
                "details": {
                    "organization_name": org_name,
                    "slug": base_slug,
                    "role": "owner",
                    "organization_type": org_type,
                    "team_size": team_size,
                },
                "created_at": now_iso,
            }
        )
        return {
            "organization": org,
            "role": "owner",
            "role_in_organization": role_in_org,
            "onboarding_completed": True,
            "already_existed": False,
        }

    def handle(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        query = parse_qs(request.url.query.decode("utf-8"))
        auth_header = request.headers.get("Authorization", "")
        self.seen_requests.append((request.method, path, query, auth_header))

        if path == "/rest/v1/rpc/bootstrap_organization_for_user" and request.method == "POST":
            params = json.loads(request.content.decode("utf-8"))
            return httpx.Response(200, json=self._handle_bootstrap_rpc(params))

        if not path.startswith("/rest/v1/"):
            return httpx.Response(404, json={"message": "Not found"})

        table_name = path.removeprefix("/rest/v1/")
        rows = self._table(table_name)
        now_iso = datetime.now(timezone.utc).isoformat()

        if request.method == "GET":
            matched = [row for row in rows if self._matches_filters(row, query)]
            total = len(matched)

            order = query.get("order", [None])[0]
            if order:
                col, _, direction = order.partition(".")
                matched.sort(key=lambda r: str(r.get(col) or ""), reverse=(direction == "desc"))

            offset = int(query.get("offset", ["0"])[0])
            limit_vals = query.get("limit")
            if limit_vals:
                limit = int(limit_vals[0])
                sliced = matched[offset : offset + limit]
            else:
                sliced = matched[offset:]

            headers: dict[str, str] = {}
            if "count=exact" in request.headers.get("Prefer", ""):
                headers["Content-Range"] = f"0-0/{total}"
                return httpx.Response(200, json=sliced[:1], headers=headers)
            return httpx.Response(200, json=sliced, headers=headers)

        if request.method == "POST":
            body = json.loads(request.content.decode("utf-8"))
            items = body if isinstance(body, list) else [body]
            inserted: list[dict[str, Any]] = []
            for item in items:
                record = dict(item)
                record.setdefault("id", str(uuid4()))
                record.setdefault("created_at", now_iso)
                rows.append(record)
                inserted.append(record)
            return httpx.Response(201, json=inserted)

        if request.method == "PATCH":
            updates = json.loads(request.content.decode("utf-8"))
            updated_rows: list[dict[str, Any]] = []
            for row in rows:
                if self._matches_filters(row, query):
                    row.update(updates)
                    row["updated_at"] = now_iso
                    updated_rows.append(dict(row))
            return httpx.Response(200, json=updated_rows)

        if request.method == "DELETE":
            deleted_rows: list[dict[str, Any]] = []
            remaining: list[dict[str, Any]] = []
            for row in rows:
                if self._matches_filters(row, query):
                    deleted_rows.append(dict(row))
                else:
                    remaining.append(row)
            rows[:] = remaining
            return httpx.Response(200, json=deleted_rows)

        return httpx.Response(405, json={"message": "Method not allowed"})


def _seed_org_and_users(store: Phase2SupabaseStore) -> dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    org_a = str(uuid4())
    org_b = str(uuid4())
    owner_id = str(uuid4())
    admin_id = str(uuid4())
    recruiter_id = str(uuid4())
    hm_id = str(uuid4())
    viewer_id = str(uuid4())
    invited_id = str(uuid4())
    suspended_id = str(uuid4())
    other_org_user_id = str(uuid4())

    store.organizations.extend(
        [
            {
                "id": org_a,
                "name": "Alpha Recruiting",
                "slug": "alpha-recruiting",
                "organization_type": "Startup",
                "team_size": "11-50",
                "created_at": now,
            },
            {
                "id": org_b,
                "name": "Beta Talent",
                "slug": "beta-talent",
                "organization_type": "Enterprise",
                "team_size": "201-1000",
                "created_at": now,
            },
        ]
    )

    store.profiles.extend(
        [
            {
                "id": owner_id,
                "email": "owner@alpha.ai",
                "full_name": "Olivia Owner",
                "role_in_organization": "Founder / Executive",
                "onboarding_completed": True,
                "default_organization_id": org_a,
            },
            {
                "id": admin_id,
                "email": "admin@alpha.ai",
                "full_name": "Adam Admin",
                "role_in_organization": "Head of Talent",
                "onboarding_completed": True,
                "default_organization_id": org_a,
            },
            {
                "id": recruiter_id,
                "email": "recruiter@alpha.ai",
                "full_name": "Riley Recruiter",
                "role_in_organization": "Lead Recruiter",
                "onboarding_completed": True,
                "default_organization_id": org_a,
            },
            {
                "id": hm_id,
                "email": "hm@alpha.ai",
                "full_name": "Hannah Manager",
                "role_in_organization": "Hiring Manager",
                "onboarding_completed": True,
                "default_organization_id": org_a,
            },
            {
                "id": viewer_id,
                "email": "viewer@alpha.ai",
                "full_name": "Victor Viewer",
                "role_in_organization": "Observer",
                "onboarding_completed": True,
                "default_organization_id": org_a,
            },
            {
                "id": invited_id,
                "email": "invited@alpha.ai",
                "full_name": "Ivy Invited",
                "role_in_organization": "Recruiter",
                "onboarding_completed": False,
                "default_organization_id": org_a,
            },
            {
                "id": suspended_id,
                "email": "suspended@alpha.ai",
                "full_name": "Sam Suspended",
                "role_in_organization": "Former Recruiter",
                "onboarding_completed": True,
                "default_organization_id": org_a,
            },
            {
                "id": other_org_user_id,
                "email": "owner@beta.ai",
                "full_name": "Beth Beta",
                "role_in_organization": "Founder",
                "onboarding_completed": True,
                "default_organization_id": org_b,
            },
        ]
    )

    owner_member_id = str(uuid4())
    admin_member_id = str(uuid4())
    recruiter_member_id = str(uuid4())
    hm_member_id = str(uuid4())
    viewer_member_id = str(uuid4())
    invited_member_id = str(uuid4())
    suspended_member_id = str(uuid4())
    other_org_member_id = str(uuid4())

    store.organization_members.extend(
        [
            {
                "id": owner_member_id,
                "organization_id": org_a,
                "user_id": owner_id,
                "role": "owner",
                "status": "active",
                "created_at": now,
            },
            {
                "id": admin_member_id,
                "organization_id": org_a,
                "user_id": admin_id,
                "role": "admin",
                "status": "active",
                "created_at": now,
            },
            {
                "id": recruiter_member_id,
                "organization_id": org_a,
                "user_id": recruiter_id,
                "role": "recruiter",
                "status": "active",
                "created_at": now,
            },
            {
                "id": hm_member_id,
                "organization_id": org_a,
                "user_id": hm_id,
                "role": "hiring_manager",
                "status": "active",
                "created_at": now,
            },
            {
                "id": viewer_member_id,
                "organization_id": org_a,
                "user_id": viewer_id,
                "role": "viewer",
                "status": "active",
                "created_at": now,
            },
            {
                "id": invited_member_id,
                "organization_id": org_a,
                "user_id": invited_id,
                "role": "recruiter",
                "status": "invited",
                "created_at": now,
            },
            {
                "id": suspended_member_id,
                "organization_id": org_a,
                "user_id": suspended_id,
                "role": "viewer",
                "status": "suspended",
                "created_at": now,
            },
            {
                "id": other_org_member_id,
                "organization_id": org_b,
                "user_id": other_org_user_id,
                "role": "owner",
                "status": "active",
                "created_at": now,
            },
        ]
    )

    return {
        "org_a": org_a,
        "org_b": org_b,
        "users": {
            "owner": owner_id,
            "admin": admin_id,
            "recruiter": recruiter_id,
            "hiring_manager": hm_id,
            "viewer": viewer_id,
            "other_org": other_org_user_id,
        },
        "members": {
            "owner": owner_member_id,
            "admin": admin_member_id,
            "recruiter": recruiter_member_id,
            "hiring_manager": hm_member_id,
            "viewer": viewer_member_id,
            "invited": invited_member_id,
            "suspended": suspended_member_id,
            "other_org": other_org_member_id,
        },
    }


def test_permission_matrix_and_role_capabilities() -> None:
    assert MemberRole.OWNER.value == "owner"

    owner_perms = get_role_permissions("owner")
    admin_perms = get_role_permissions("admin")
    recruiter_perms = get_role_permissions("recruiter")
    viewer_perms = get_role_permissions("viewer")

    assert "billing" in owner_perms["settings"]
    assert "manage_owners" in owner_perms["team"]
    assert "write" in admin_perms["settings"]
    assert "manage_owners" not in admin_perms["team"]
    assert recruiter_perms["settings"] == ["read"]
    assert "write" in recruiter_perms["candidates"]
    assert viewer_perms == {
        "candidates": ["read"],
        "jobs": ["read"],
        "settings": ["read"],
        "approvals": ["read"],
        "evaluations": ["read"],
        "team": ["read"],
    }
    assert get_role_permissions("unknown_role") == {}
    assert has_permission("owner", "settings", "billing") is True
    assert has_permission("admin", "settings", "billing") is False
    assert has_permission("viewer", "candidates", "write") is False


@pytest.mark.asyncio
async def test_require_permission_dependency_enforces_roles() -> None:
    settings_write_dep = require_permission(Permission.SETTINGS_WRITE)
    owner = CurrentUser(user_id=uuid4(), organization_id=uuid4(), role="owner")
    admin = CurrentUser(user_id=uuid4(), organization_id=uuid4(), role="admin")
    recruiter = CurrentUser(user_id=uuid4(), organization_id=uuid4(), role="recruiter")
    viewer = CurrentUser(user_id=uuid4(), organization_id=uuid4(), role="viewer")

    assert await settings_write_dep(current_user=owner) == owner
    assert await settings_write_dep(current_user=admin) == admin

    for restricted in (recruiter, viewer):
        with pytest.raises(HTTPException) as exc_info:
            await settings_write_dep(current_user=restricted)
        assert exc_info.value.status_code == 403


def test_unauthorized_401_on_all_protected_endpoints() -> None:
    store = Phase2SupabaseStore()
    client = build_test_client(make_test_settings(), transport_handler=store.handle)
    member_id = str(uuid4())

    protected_calls = [
        ("GET", "/api/v1/auth/me", None),
        ("POST", "/api/v1/auth/bootstrap-organization", {"organization_name": "Test Org"}),
        ("POST", "/api/v1/auth/bootstrap-tenant", {"organization_name": "Test Org"}),
        ("GET", "/api/v1/dashboard/overview", None),
        ("GET", "/api/v1/audit-logs", None),
        ("PATCH", "/api/v1/settings/profile", {"full_name": "Test"}),
        ("PATCH", "/api/v1/settings/organization", {"name": "New Org"}),
        ("GET", "/api/v1/settings/team", None),
        ("PATCH", f"/api/v1/settings/team/{member_id}", {"role": "viewer"}),
        ("DELETE", f"/api/v1/settings/team/{member_id}", None),
    ]

    for method, url, payload in protected_calls:
        resp = client.request(method, url, json=payload)
        assert resp.status_code == 401, f"{method} {url} returned {resp.status_code}"


def test_onboarding_metadata_persistence_idempotency_and_auth_me() -> None:
    store = Phase2SupabaseStore()
    client = build_test_client(make_test_settings(), transport_handler=store.handle)

    user_id = str(uuid4())
    token = mint_jwt(sub=user_id, email="founder@nova.ai", full_name="Nora Founder")
    headers = {"Authorization": f"Bearer {token}"}

    payload = {
        "organization_name": "Nova Talent",
        "full_name": "Nora Founder",
        "slug": "nova-talent",
        "organization_type": "Startup",
        "team_size": "11-50",
        "role_in_organization": "Founder / Executive",
    }
    resp1 = client.post("/api/v1/auth/bootstrap-organization", json=payload, headers=headers)
    assert resp1.status_code == 200
    body1 = resp1.json()
    assert body1["already_existed"] is False
    assert body1["role"] == "owner"
    assert body1["onboarding_completed"] is True
    assert body1["role_in_organization"] == "Founder / Executive"
    assert body1["organization"]["organization_type"] == "Startup"
    assert body1["organization"]["team_size"] == "11-50"

    assert any(
        path == "/rest/v1/rpc/bootstrap_organization_for_user"
        and auth == f"Bearer {TEST_SERVICE_ROLE_KEY}"
        for _, path, _, auth in store.seen_requests
    )

    resp2 = client.post("/api/v1/auth/bootstrap-organization", json=payload, headers=headers)
    assert resp2.status_code == 200
    body2 = resp2.json()
    assert body2["already_existed"] is True
    assert body2["onboarding_completed"] is True
    assert body2["organization"]["id"] == body1["organization"]["id"]

    me_resp = client.get("/api/v1/auth/me", headers=headers)
    assert me_resp.status_code == 200
    me = me_resp.json()
    assert me["role"] == "owner"
    assert me["role_in_organization"] == "Founder / Executive"
    assert me["onboarding_completed"] is True
    assert me["organization"]["organization_type"] == "Startup"
    assert me["organization"]["team_size"] == "11-50"
    assert me["permissions"]["settings"] == [
        "read",
        "write",
        "billing",
        "transfer_ownership",
    ]
    assert "manage_owners" in me["permissions"]["team"]


def test_settings_profile_and_organization_permissions_and_audit_logs() -> None:
    store = Phase2SupabaseStore()
    ctx = _seed_org_and_users(store)
    client = build_test_client(make_test_settings(), transport_handler=store.handle)

    # Viewer can update their own profile
    viewer_token = mint_jwt(sub=ctx["users"]["viewer"], email="viewer@alpha.ai")
    prof_resp = client.patch(
        "/api/v1/settings/profile",
        json={"full_name": "Victor Updated", "role_in_organization": "Senior Observer"},
        headers={"Authorization": f"Bearer {viewer_token}"},
    )
    assert prof_resp.status_code == 200
    assert prof_resp.json()["full_name"] == "Victor Updated"
    assert prof_resp.json()["role_in_organization"] == "Senior Observer"
    assert any(log["action"] == "profile.updated" for log in store.audit_logs)

    # Recruiter, Hiring Manager, and Viewer are forbidden (403) from updating organization settings
    for role_key in ("recruiter", "hiring_manager", "viewer"):
        tok = mint_jwt(sub=ctx["users"][role_key])
        forbidden_resp = client.patch(
            "/api/v1/settings/organization",
            json={"name": "Hijacked Org"},
            headers={"Authorization": f"Bearer {tok}"},
        )
        assert forbidden_resp.status_code == 403

    # Admin and Owner can update organization settings and audit logs are recorded
    admin_tok = mint_jwt(sub=ctx["users"]["admin"])
    org_resp = client.patch(
        "/api/v1/settings/organization",
        json={
            "name": "Alpha Recruiting Labs",
            "organization_type": "Mid-Market / Enterprise",
            "team_size": "51-200",
        },
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert org_resp.status_code == 200
    assert org_resp.json()["name"] == "Alpha Recruiting Labs"
    assert org_resp.json()["organization_type"] == "Mid-Market / Enterprise"
    assert org_resp.json()["team_size"] == "51-200"
    assert any(log["action"] == "organization.updated" for log in store.audit_logs)

    owner_tok = mint_jwt(sub=ctx["users"]["owner"])
    owner_org_resp = client.patch(
        "/api/v1/settings/organization",
        json={"team_size": "201-1000"},
        headers={"Authorization": f"Bearer {owner_tok}"},
    )
    assert owner_org_resp.status_code == 200
    assert owner_org_resp.json()["team_size"] == "201-1000"


def test_settings_team_scoping_rbac_cross_org_and_last_owner_protection() -> None:
    store = Phase2SupabaseStore()
    ctx = _seed_org_and_users(store)
    client = build_test_client(make_test_settings(), transport_handler=store.handle)

    owner_headers = {"Authorization": f"Bearer {mint_jwt(sub=ctx['users']['owner'])}"}
    admin_headers = {"Authorization": f"Bearer {mint_jwt(sub=ctx['users']['admin'])}"}
    recruiter_headers = {"Authorization": f"Bearer {mint_jwt(sub=ctx['users']['recruiter'])}"}
    viewer_headers = {"Authorization": f"Bearer {mint_jwt(sub=ctx['users']['viewer'])}"}

    # GET /settings/team returns active + invited members of org_a only (excludes suspended & org_b)
    team_resp = client.get("/api/v1/settings/team", headers=viewer_headers)
    assert team_resp.status_code == 200
    team_body = team_resp.json()
    assert team_body["organization_id"] == ctx["org_a"]
    member_ids = {m["id"] for m in team_body["members"]}
    assert ctx["members"]["owner"] in member_ids
    assert ctx["members"]["invited"] in member_ids
    assert ctx["members"]["suspended"] not in member_ids
    assert ctx["members"]["other_org"] not in member_ids
    owner_entry = next(m for m in team_body["members"] if m["id"] == ctx["members"]["owner"])
    assert owner_entry["email"] == "owner@alpha.ai"
    assert owner_entry["full_name"] == "Olivia Owner"
    assert owner_entry["role_in_organization"] == "Founder / Executive"

    # Recruiter and viewer blocked from PATCH/DELETE team members
    for restricted in (recruiter_headers, viewer_headers):
        assert (
            client.patch(
                f"/api/v1/settings/team/{ctx['members']['viewer']}",
                json={"role": "recruiter"},
                headers=restricted,
            ).status_code
            == 403
        )
        assert (
            client.delete(
                f"/api/v1/settings/team/{ctx['members']['viewer']}",
                headers=restricted,
            ).status_code
            == 403
        )

    # Cross-org member mutation returns 403
    assert (
        client.patch(
            f"/api/v1/settings/team/{ctx['members']['other_org']}",
            json={"role": "viewer"},
            headers=owner_headers,
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/api/v1/settings/team/{ctx['members']['other_org']}",
            headers=owner_headers,
        ).status_code
        == 403
    )

    # Admin cannot promote a member to owner or modify/delete an existing owner
    assert (
        client.patch(
            f"/api/v1/settings/team/{ctx['members']['recruiter']}",
            json={"role": "owner"},
            headers=admin_headers,
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/settings/team/{ctx['members']['owner']}",
            json={"role": "admin"},
            headers=admin_headers,
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/api/v1/settings/team/{ctx['members']['owner']}",
            headers=admin_headers,
        ).status_code
        == 403
    )

    # Owner cannot demote, suspend, or delete the last active owner
    assert (
        client.patch(
            f"/api/v1/settings/team/{ctx['members']['owner']}",
            json={"role": "admin"},
            headers=owner_headers,
        ).status_code
        == 400
    )
    assert (
        client.patch(
            f"/api/v1/settings/team/{ctx['members']['owner']}",
            json={"status": "suspended"},
            headers=owner_headers,
        ).status_code
        == 400
    )
    assert (
        client.delete(
            f"/api/v1/settings/team/{ctx['members']['owner']}",
            headers=owner_headers,
        ).status_code
        == 400
    )

    # Owner promotes admin -> owner (now 2 active owners), then can demote original owner
    promote_resp = client.patch(
        f"/api/v1/settings/team/{ctx['members']['admin']}",
        json={"role": "owner"},
        headers=owner_headers,
    )
    assert promote_resp.status_code == 200
    assert promote_resp.json()["role"] == "owner"

    demote_resp = client.patch(
        f"/api/v1/settings/team/{ctx['members']['owner']}",
        json={"role": "admin"},
        headers=owner_headers,
    )
    assert demote_resp.status_code == 200
    assert demote_resp.json()["role"] == "admin"

    # Promoted owner (admin_id) can delete viewer member and write audit log
    promoted_owner_headers = {"Authorization": f"Bearer {mint_jwt(sub=ctx['users']['admin'])}"}
    del_resp = client.delete(
        f"/api/v1/settings/team/{ctx['members']['viewer']}",
        headers=promoted_owner_headers,
    )
    assert del_resp.status_code == 200
    assert del_resp.json() == {
        "deleted": True,
        "member_id": ctx["members"]["viewer"],
        "organization_id": ctx["org_a"],
    }
    assert any(log["action"] == "team_member.updated" for log in store.audit_logs)
    assert any(log["action"] == "team_member.removed" for log in store.audit_logs)


def test_dashboard_real_analytics_date_range_pipeline_and_match_buckets() -> None:
    store = Phase2SupabaseStore()
    ctx = _seed_org_and_users(store)
    client = build_test_client(make_test_settings(), transport_handler=store.handle)
    headers = {"Authorization": f"Bearer {mint_jwt(sub=ctx['users']['recruiter'])}"}

    now_dt = datetime.now(timezone.utc)
    today_iso = now_dt.isoformat()
    two_days_ago_iso = (now_dt - timedelta(days=2)).isoformat()
    twenty_days_ago_iso = (now_dt - timedelta(days=20)).isoformat()
    sixty_days_ago_iso = (now_dt - timedelta(days=60)).isoformat()

    # Empty state: avg_match_score must be None when 0 matches exist
    empty_resp = client.get("/api/v1/dashboard/overview?date_range=7d", headers=headers)
    assert empty_resp.status_code == 200
    empty_body = empty_resp.json()
    assert empty_body["date_range"] == "7d"
    assert empty_body["counts"]["avg_match_score"] is None
    assert len(empty_body["activity_series"]) == 7

    # Invalid date_range returns 422
    assert client.get("/api/v1/dashboard/overview?date_range=1y", headers=headers).status_code == 422

    # Populate real org_a + org_b records across dates, stages, and score buckets
    job_id = str(uuid4())
    store.jobs.append(
        {"id": job_id, "organization_id": ctx["org_a"], "title": "Staff AI Eng", "status": "open"}
    )
    cand_ids = [str(uuid4()) for _ in range(6)]
    store.candidates.extend(
        [
            {
                "id": cand_ids[0],
                "organization_id": ctx["org_a"],
                "full_name": "Cand One",
                "current_title": "ML Engineer",
                "location": "Remote",
                "pipeline_stage": "new",
                "created_at": today_iso,
            },
            {
                "id": cand_ids[1],
                "organization_id": ctx["org_a"],
                "full_name": "Cand Two",
                "current_title": "Backend Engineer",
                "location": "NYC",
                "pipeline_stage": "parsed",
                "created_at": two_days_ago_iso,
            },
            {
                "id": cand_ids[2],
                "organization_id": ctx["org_a"],
                "full_name": "Cand Three",
                "pipeline_stage": "matched",
                "created_at": two_days_ago_iso,
            },
            {
                "id": cand_ids[3],
                "organization_id": ctx["org_a"],
                "full_name": "Cand Four",
                "pipeline_stage": "interviewing",
                "created_at": twenty_days_ago_iso,
            },
            {
                "id": cand_ids[4],
                "organization_id": ctx["org_a"],
                "full_name": "Cand Five",
                "pipeline_stage": "offer",
                "created_at": sixty_days_ago_iso,
            },
            {
                "id": cand_ids[5],
                "organization_id": ctx["org_a"],
                "full_name": "Cand Six",
                "pipeline_stage": "hired",
                "created_at": sixty_days_ago_iso,
            },
            # Cross-org candidate must never appear
            {
                "id": str(uuid4()),
                "organization_id": ctx["org_b"],
                "full_name": "Beta Candidate",
                "pipeline_stage": "hired",
                "created_at": today_iso,
            },
        ]
    )
    store.resumes.extend(
        [
            {"id": str(uuid4()), "organization_id": ctx["org_a"], "candidate_id": cand_ids[0], "parse_status": "parsed", "created_at": today_iso},
            {"id": str(uuid4()), "organization_id": ctx["org_a"], "candidate_id": cand_ids[1], "parse_status": "parsed", "created_at": two_days_ago_iso},
            {"id": str(uuid4()), "organization_id": ctx["org_a"], "candidate_id": cand_ids[2], "parse_status": "pending", "created_at": twenty_days_ago_iso},
            {"id": str(uuid4()), "organization_id": ctx["org_b"], "parse_status": "parsed", "created_at": today_iso},
        ]
    )
    store.candidate_job_matches.extend(
        [
            {
                "id": str(uuid4()),
                "organization_id": ctx["org_a"],
                "candidate_id": cand_ids[0],
                "job_id": job_id,
                "overall_score": 45.0,
                "model_version": "gemini-2.5",
                "created_at": today_iso,
            },
            {
                "id": str(uuid4()),
                "organization_id": ctx["org_a"],
                "candidate_id": cand_ids[1],
                "job_id": job_id,
                "overall_score": 65.0,
                "model_version": "gemini-2.5",
                "created_at": two_days_ago_iso,
            },
            {
                "id": str(uuid4()),
                "organization_id": ctx["org_a"],
                "candidate_id": cand_ids[2],
                "job_id": job_id,
                "overall_score": 80.0,
                "model_version": "gemini-2.5",
                "created_at": twenty_days_ago_iso,
            },
            {
                "id": str(uuid4()),
                "organization_id": ctx["org_a"],
                "candidate_id": cand_ids[3],
                "job_id": job_id,
                "overall_score": 90.0,
                "model_version": "gemini-2.5",
                "created_at": sixty_days_ago_iso,
            },
            {
                "id": str(uuid4()),
                "organization_id": ctx["org_b"],
                "candidate_id": str(uuid4()),
                "job_id": str(uuid4()),
                "overall_score": 99.0,
                "created_at": today_iso,
            },
        ]
    )
    store.agent_runs.extend(
        [
            {
                "id": str(uuid4()),
                "organization_id": ctx["org_a"],
                "workflow_name": "resume_ingestion",
                "status": "completed",
                "created_at": today_iso,
            },
            {
                "id": str(uuid4()),
                "organization_id": ctx["org_a"],
                "workflow_name": "job_matching",
                "status": "completed",
                "created_at": twenty_days_ago_iso,
            },
        ]
    )

    resp_7d = client.get("/api/v1/dashboard/overview?date_range=7d", headers=headers)
    assert resp_7d.status_code == 200
    body_7d = resp_7d.json()

    assert body_7d["counts"] == {
        "candidates": 3,
        "resumes": 2,
        "candidates_processed": 2,
        "active_jobs": 1,
        "avg_match_score": 55.0,
        "pending_approvals": 0,
        "upcoming_interviews": 0,
    }
    assert body_7d["pipeline_breakdown"] == [
        {"stage": "new", "count": 1},
        {"stage": "parsed", "count": 1},
        {"stage": "matched", "count": 1},
        {"stage": "interviewing", "count": 0},
        {"stage": "offer", "count": 0},
        {"stage": "hired", "count": 0},
        {"stage": "rejected", "count": 0},
    ]
    assert body_7d["match_distribution"] == [
        {"bucket": "0-49", "count": 1},
        {"bucket": "50-69", "count": 1},
        {"bucket": "70-84", "count": 0},
        {"bucket": "85-100", "count": 0},
    ]
    assert len(body_7d["recent_candidates"]) == 3
    assert body_7d["recent_candidates"][0]["full_name"] == "Cand One"
    assert len(body_7d["recent_job_matches"]) == 2
    assert body_7d["recent_job_matches"][0]["overall_score"] == 45.0

    # 7d window captures 3 candidates (today + 2d ago), 2 matches, 1 agent run
    assert len(body_7d["activity_series"]) == 7
    assert sum(p["candidates"] for p in body_7d["activity_series"]) == 3
    assert sum(p["matches"] for p in body_7d["activity_series"]) == 2
    assert sum(p["agent_runs"] for p in body_7d["activity_series"]) == 1

    # 30d window captures 4 candidates, 3 matches, 2 agent runs
    resp_30d = client.get("/api/v1/dashboard/overview?date_range=30d", headers=headers)
    assert resp_30d.status_code == 200
    body_30d = resp_30d.json()
    assert len(body_30d["activity_series"]) == 30
    assert sum(p["candidates"] for p in body_30d["activity_series"]) == 4
    assert sum(p["matches"] for p in body_30d["activity_series"]) == 3
    assert sum(p["agent_runs"] for p in body_30d["activity_series"]) == 2

    # all window captures all 6 candidates, 4 matches across all 4 buckets, 2 agent runs
    resp_all = client.get("/api/v1/dashboard/overview?date_range=all", headers=headers)
    assert resp_all.status_code == 200
    body_all = resp_all.json()
    assert body_all["counts"] == {
        "candidates": 6,
        "resumes": 3,
        "candidates_processed": 2,
        "active_jobs": 1,
        "avg_match_score": 70.0,
        "pending_approvals": 0,
        "upcoming_interviews": 0,
    }
    assert body_all["pipeline_breakdown"] == [
        {"stage": "new", "count": 1},
        {"stage": "parsed", "count": 1},
        {"stage": "matched", "count": 1},
        {"stage": "interviewing", "count": 1},
        {"stage": "offer", "count": 1},
        {"stage": "hired", "count": 1},
        {"stage": "rejected", "count": 0},
    ]
    assert body_all["match_distribution"] == [
        {"bucket": "0-49", "count": 1},
        {"bucket": "50-69", "count": 1},
        {"bucket": "70-84", "count": 1},
        {"bucket": "85-100", "count": 1},
    ]
    assert len(body_all["recent_candidates"]) == 5
    assert len(body_all["recent_job_matches"]) == 4
    assert len(body_all["activity_series"]) >= 61
    assert sum(p["candidates"] for p in body_all["activity_series"]) == 6
    assert sum(p["matches"] for p in body_all["activity_series"]) == 4
    assert sum(p["agent_runs"] for p in body_all["activity_series"]) == 2
