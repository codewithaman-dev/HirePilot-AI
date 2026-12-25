"""Phase 4 integration and unit tests for Jobs API, Matching API, RBAC, isolation, and CSV export."""

from __future__ import annotations

import csv
import io
import json
from datetime import datetime, timezone
from typing import Any
from urllib.parse import parse_qs
from uuid import uuid4

import httpx
import pytest

from app.schemas.jobs import AnalyzedJobRequirements
from tests.conftest import (
    build_test_client,
    make_test_settings,
    mint_jwt,
)


class Phase4SupabaseStore:
    """In-memory PostgREST mock supporting jobs, candidates, resumes, candidate_job_matches, and upsert."""

    def __init__(self) -> None:
        self.organizations: list[dict[str, Any]] = []
        self.profiles: list[dict[str, Any]] = []
        self.organization_members: list[dict[str, Any]] = []
        self.jobs: list[dict[str, Any]] = []
        self.candidates: list[dict[str, Any]] = []
        self.resumes: list[dict[str, Any]] = []
        self.candidate_job_matches: list[dict[str, Any]] = []
        self.audit_logs: list[dict[str, Any]] = []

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
                elif expr.startswith("ilike."):
                    if str(row.get(key) or "").lower() != expr[6:].lower():
                        return False
                elif expr.startswith("in.(") and expr.endswith(")"):
                    allowed = set(expr[4:-1].split(","))
                    if str(row.get(key)) not in allowed:
                        return False
        return True

    def add_org_user(
        self,
        *,
        org_id: str,
        user_id: str,
        role: str,
        email: str,
        full_name: str = "Test User",
    ) -> None:
        now_iso = datetime.now(timezone.utc).isoformat()
        if not any(str(o["id"]) == org_id for o in self.organizations):
            self.organizations.append({"id": org_id, "name": f"Org {org_id[:6]}", "slug": org_id[:8]})
        self.profiles.append(
            {
                "id": user_id,
                "email": email,
                "full_name": full_name,
                "onboarding_completed": True,
                "default_organization_id": org_id,
            }
        )
        self.organization_members.append(
            {
                "id": str(uuid4()),
                "organization_id": org_id,
                "user_id": user_id,
                "role": role,
                "status": "active",
                "created_at": now_iso,
            }
        )

    def handler(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        query = parse_qs(request.url.query.decode("utf-8"))
        method = request.method.upper()

        if not path.startswith("/rest/v1/"):
            return httpx.Response(404, json={"message": f"Unhandled path {method} {path}"})

        table = path[len("/rest/v1/") :]
        rows = self._table(table)
        now_iso = datetime.now(timezone.utc).isoformat()

        if method == "GET":
            matched = [dict(r) for r in rows if self._matches_filters(r, query)]
            order = (query.get("order") or [None])[0]
            if order:
                col, _, direction = order.partition(".")
                matched.sort(key=lambda r: str(r.get(col) or ""), reverse=(direction == "desc"))
            offset = int((query.get("offset") or ["0"])[0])
            limit = int((query.get("limit") or ["1000"])[0])
            sliced = matched[offset : offset + limit]
            prefer = request.headers.get("Prefer", "")
            headers: dict[str, str] = {}
            if "count=exact" in prefer:
                total = len(matched)
                headers["Content-Range"] = f"0-0/{total}" if total > 0 else "*/0"
            return httpx.Response(200, json=sliced, headers=headers)

        if method == "POST":
            payload = json.loads(request.content.decode("utf-8"))
            items = payload if isinstance(payload, list) else [payload]
            prefer = request.headers.get("Prefer", "")
            on_conflict_raw = (query.get("on_conflict") or [None])[0]
            is_upsert = "resolution=merge-duplicates" in prefer and on_conflict_raw
            conflict_cols = [c.strip() for c in on_conflict_raw.split(",")] if on_conflict_raw else []

            affected: list[dict[str, Any]] = []
            for item in items:
                if is_upsert:
                    existing = None
                    for row in rows:
                        if all(str(row.get(col)) == str(item.get(col)) for col in conflict_cols):
                            existing = row
                            break
                    if existing is not None:
                        existing.update(dict(item))
                        existing["updated_at"] = now_iso
                        affected.append(dict(existing))
                        continue

                row = dict(item)
                row.setdefault("id", str(uuid4()))
                row.setdefault("created_at", now_iso)
                row.setdefault("updated_at", now_iso)
                rows.append(row)
                affected.append(dict(row))

            return httpx.Response(201, json=affected)

        if method == "PATCH":
            updates = json.loads(request.content.decode("utf-8"))
            updated: list[dict[str, Any]] = []
            for row in rows:
                if self._matches_filters(row, query):
                    row.update(updates)
                    row["updated_at"] = now_iso
                    updated.append(dict(row))
            return httpx.Response(200, json=updated)

        if method == "DELETE":
            deleted: list[dict[str, Any]] = []
            remaining: list[dict[str, Any]] = []
            for row in rows:
                if self._matches_filters(row, query):
                    deleted.append(dict(row))
                else:
                    remaining.append(row)
            setattr(self, table, remaining)
            return httpx.Response(200, json=deleted)

        return httpx.Response(404, json={"message": f"Unhandled method {method}"})


def _setup_two_orgs() -> tuple[Phase4SupabaseStore, dict[str, dict[str, str]]]:
    store = Phase4SupabaseStore()
    org_a = str(uuid4())
    org_b = str(uuid4())
    users: dict[str, dict[str, str]] = {}

    for key, org_id, role in [
        ("owner_a", org_a, "owner"),
        ("admin_a", org_a, "admin"),
        ("recruiter_a", org_a, "recruiter"),
        ("hm_a", org_a, "hiring_manager"),
        ("viewer_a", org_a, "viewer"),
        ("owner_b", org_b, "owner"),
    ]:
        uid = str(uuid4())
        email = f"{key}@example.com"
        store.add_org_user(org_id=org_id, user_id=uid, role=role, email=email, full_name=key.title())
        users[key] = {
            "org_id": org_id,
            "user_id": uid,
            "role": role,
            "token": mint_jwt(sub=uid, email=email, full_name=key.title()),
        }
    return store, users


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _seed_job(
    store: Phase4SupabaseStore,
    org_id: str,
    *,
    title: str = "Senior Backend Engineer",
    department: str = "Engineering",
    employment_type: str = "full_time",
    status: str = "open",
    minimum_experience: float | None = 5.0,
    required_skills: list[str] | None = None,
    preferred_skills: list[str] | None = None,
    education_requirements: list[str] | None = None,
    created_at: str = "2026-12-01T10:00:00+00:00",
) -> str:
    job_id = str(uuid4())
    store.jobs.append(
        {
            "id": job_id,
            "organization_id": org_id,
            "title": title,
            "department": department,
            "location": "Remote",
            "employment_type": employment_type,
            "description_text": f"{title} building scalable APIs with Python, FastAPI, PostgreSQL.",
            "status": status,
            "required_skills": required_skills if required_skills is not None else ["Python", "FastAPI", "PostgreSQL"],
            "preferred_skills": preferred_skills if preferred_skills is not None else ["Kubernetes", "Redis"],
            "minimum_experience": minimum_experience,
            "education_requirements": education_requirements if education_requirements is not None else ["B.S. in Computer Science"],
            "responsibilities": ["Design backend APIs", "Maintain PostgreSQL schemas"],
            "scoring_weights": {},
            "requirements_json": {},
            "rubric_json": {},
            "created_at": created_at,
            "updated_at": created_at,
        }
    )
    return job_id


def _seed_candidate(
    store: Phase4SupabaseStore,
    org_id: str,
    *,
    full_name: str,
    current_title: str = "Backend Engineer",
    years_experience: float | None = 6.0,
    skills: list[str] | None = None,
    resume_text: str | None = None,
    pipeline_stage: str = "parsed",
    education: list[dict[str, Any]] | None = None,
    work_history: list[dict[str, Any]] | None = None,
    projects: list[dict[str, Any]] | None = None,
    summary: str | None = None,
) -> str:
    cand_id = str(uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()
    store.candidates.append(
        {
            "id": cand_id,
            "organization_id": org_id,
            "full_name": full_name,
            "email": f"{full_name.lower().replace(' ', '.')}@example.com",
            "location": "Austin, TX",
            "current_title": current_title,
            "years_experience": years_experience,
            "skills": skills if skills is not None else ["Python", "FastAPI", "Postgres"],
            "education": (
                education
                if education is not None
                else [{"degree": "B.S.", "field_of_study": "Computer Science", "institution": "UT Austin"}]
            ),
            "work_history": (
                work_history
                if work_history is not None
                else [{"title": current_title, "company": "Acme", "highlights": ["Built Python FastAPI microservices"]}]
            ),
            "projects": (
                projects
                if projects is not None
                else [{"name": "API Gateway", "description": "Built FastAPI service on Postgres"}]
            ),
            "certifications": [],
            "summary": summary if summary is not None else f"{current_title} experienced in Python and PostgreSQL.",
            "pipeline_stage": pipeline_stage,
            "created_at": now_iso,
            "updated_at": now_iso,
        }
    )
    if resume_text is not None:
        store.resumes.append(
            {
                "id": str(uuid4()),
                "organization_id": org_id,
                "candidate_id": cand_id,
                "file_name": f"{full_name}.pdf",
                "parse_status": "parsed",
                "raw_text": resume_text,
                "created_at": now_iso,
                "updated_at": now_iso,
            }
        )
    return cand_id


def test_jobs_auth_and_rbac_enforcement() -> None:
    store, users = _setup_two_orgs()
    client = build_test_client(make_test_settings(), transport_handler=store.handler)
    job_id = _seed_job(store, users["owner_a"]["org_id"])

    # Unauthenticated -> 401
    assert client.get("/api/v1/jobs").status_code == 401
    assert client.post("/api/v1/jobs", json={"title": "Eng", "description_text": "Desc"}).status_code == 401
    assert client.post("/api/v1/jobs/analyze", json={"description_text": "Desc"}).status_code == 401

    # Viewer and Hiring Manager can read jobs, cannot write/archive/delete
    for role_key in ("viewer_a", "hm_a"):
        headers = _auth_header(users[role_key]["token"])
        assert client.get("/api/v1/jobs", headers=headers).status_code == 200
        assert client.get(f"/api/v1/jobs/{job_id}", headers=headers).status_code == 200
        assert (
            client.post(
                "/api/v1/jobs",
                headers=headers,
                json={"title": "Eng", "description_text": "Python engineer"},
            ).status_code
            == 403
        )
        assert client.patch(f"/api/v1/jobs/{job_id}", headers=headers, json={"title": "Updated"}).status_code == 403
        assert client.post(f"/api/v1/jobs/{job_id}/archive", headers=headers).status_code == 403
        assert client.delete(f"/api/v1/jobs/{job_id}", headers=headers).status_code == 403

    # Recruiter can create/update/archive jobs, but CANNOT delete (jobs:delete is owner/admin only)
    rec_headers = _auth_header(users["recruiter_a"]["token"])
    create_resp = client.post(
        "/api/v1/jobs",
        headers=rec_headers,
        json={"title": "Data Engineer", "description_text": "Build ETL pipelines", "status": "active"},
    )
    assert create_resp.status_code == 201
    created_job_id = create_resp.json()["id"]
    assert create_resp.json()["status"] == "open"
    assert client.delete(f"/api/v1/jobs/{created_job_id}", headers=rec_headers).status_code == 403

    # Admin and Owner can delete
    admin_headers = _auth_header(users["admin_a"]["token"])
    del_resp = client.delete(f"/api/v1/jobs/{created_job_id}", headers=admin_headers)
    assert del_resp.status_code == 200
    assert del_resp.json()["deleted"] is True


def test_jobs_crud_filtering_sorting_archive_and_audit_logs() -> None:
    store, users = _setup_two_orgs()
    client = build_test_client(make_test_settings(), transport_handler=store.handler)
    rec_headers = _auth_header(users["recruiter_a"]["token"])
    owner_headers = _auth_header(users["owner_a"]["token"])

    j1 = _seed_job(
        store,
        users["owner_a"]["org_id"],
        title="Alpha Backend Engineer",
        department="Engineering",
        employment_type="full_time",
        status="open",
        minimum_experience=3.0,
        created_at="2026-12-01T10:00:00+00:00",
    )
    j2 = _seed_job(
        store,
        users["owner_a"]["org_id"],
        title="Zeta Product Designer",
        department="Design",
        employment_type="contract",
        status="draft",
        minimum_experience=7.0,
        created_at="2026-12-02T10:00:00+00:00",
    )
    # Seed one match on j1 to verify match_count
    cand_id = _seed_candidate(store, users["owner_a"]["org_id"], full_name="Alice Dev")
    store.candidate_job_matches.append(
        {
            "id": str(uuid4()),
            "organization_id": users["owner_a"]["org_id"],
            "job_id": j1,
            "candidate_id": cand_id,
            "overall_score": 88.0,
            "matched_at": datetime.now(timezone.utc).isoformat(),
        }
    )

    # Filter status='active' -> normalized to 'open'
    list_active = client.get("/api/v1/jobs?status=active", headers=rec_headers)
    assert list_active.status_code == 200
    assert list_active.json()["total"] == 1
    assert list_active.json()["items"][0]["id"] == j1
    assert list_active.json()["items"][0]["match_count"] == 1

    # Filter by department, employment_type, search, and sort_by
    list_design = client.get(
        "/api/v1/jobs?department=design&employment_type=contract&search=Zeta",
        headers=rec_headers,
    )
    assert list_design.status_code == 200
    assert [item["id"] for item in list_design.json()["items"]] == [j2]

    sort_exp = client.get(
        "/api/v1/jobs?sort_by=minimum_experience&sort_order=desc",
        headers=rec_headers,
    )
    assert sort_exp.status_code == 200
    assert [item["id"] for item in sort_exp.json()["items"]] == [j2, j1]

    sort_title = client.get(
        "/api/v1/jobs?sort_by=title&sort_order=asc",
        headers=rec_headers,
    )
    assert [item["id"] for item in sort_title.json()["items"]] == [j1, j2]

    # Detail
    detail = client.get(f"/api/v1/jobs/{j1}", headers=rec_headers)
    assert detail.status_code == 200
    assert detail.json()["match_count"] == 1

    # Patch + Archive + Delete audit trail
    patch_resp = client.patch(
        f"/api/v1/jobs/{j1}",
        headers=rec_headers,
        json={"title": "Staff Backend Engineer", "scoring_weights": {"required_skills": 0.5, "relevant_experience": 0.5, "project_evidence": 0, "education": 0, "preferred_skills": 0, "semantic_similarity": 0}},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["title"] == "Staff Backend Engineer"

    archive_resp = client.post(f"/api/v1/jobs/{j1}/archive", headers=rec_headers)
    assert archive_resp.status_code == 200
    assert archive_resp.json()["status"] == "archived"

    del_resp = client.delete(f"/api/v1/jobs/{j2}", headers=owner_headers)
    assert del_resp.status_code == 200

    audit_actions = [log["action"] for log in store.audit_logs]
    assert "job.updated" in audit_actions
    assert "job.archived" in audit_actions
    assert "job.deleted" in audit_actions


def test_jobs_analyze_endpoint_and_audit(monkeypatch: pytest.MonkeyPatch) -> None:
    store, users = _setup_two_orgs()
    client = build_test_client(make_test_settings(), transport_handler=store.handler)

    async def fake_parse_jd(description_text: str, *, title: str | None = None, settings: Any = None, client: Any = None) -> AnalyzedJobRequirements:
        return AnalyzedJobRequirements(
            title=title or "Principal Engineer",
            department="Engineering",
            location="Remote",
            employment_type="full_time",
            required_skills=["Python", "FastAPI", "PostgreSQL"],
            preferred_skills=["Kubernetes"],
            minimum_experience=6.0,
            education_requirements=["B.S. in Computer Science"],
            responsibilities=["Architect APIs"],
            summary_notes=["Analyzed cleanly"],
            model_version="gemini-2.5-flash",
        )

    monkeypatch.setattr("app.services.job_service.parse_job_description_with_gemini", fake_parse_jd)

    resp = client.post(
        "/api/v1/jobs/analyze",
        headers=_auth_header(users["recruiter_a"]["token"]),
        json={"description_text": "Looking for Principal Engineer with Python, FastAPI, PostgreSQL.", "title": "Principal Engineer"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["required_skills"] == ["Python", "FastAPI", "PostgreSQL"]
    assert body["preferred_skills"] == ["Kubernetes"]
    assert body["minimum_experience"] == 6.0
    assert any(log["action"] == "job.analyzed" for log in store.audit_logs)


def test_cross_organization_isolation_403_for_jobs_and_matching() -> None:
    store, users = _setup_two_orgs()
    client = build_test_client(make_test_settings(), transport_handler=store.handler)

    job_a = _seed_job(store, users["owner_a"]["org_id"])
    cand_a = _seed_candidate(store, users["owner_a"]["org_id"], full_name="Org A Candidate")
    match_a = str(uuid4())
    store.candidate_job_matches.append(
        {
            "id": match_a,
            "organization_id": users["owner_a"]["org_id"],
            "job_id": job_a,
            "candidate_id": cand_a,
            "overall_score": 82.5,
            "matched_at": datetime.now(timezone.utc).isoformat(),
        }
    )

    org_b_headers = _auth_header(users["owner_b"]["token"])
    assert client.get(f"/api/v1/jobs/{job_a}", headers=org_b_headers).status_code == 403
    assert client.patch(f"/api/v1/jobs/{job_a}", headers=org_b_headers, json={"title": "Hijack"}).status_code == 403
    assert client.post(f"/api/v1/jobs/{job_a}/archive", headers=org_b_headers).status_code == 403
    assert client.delete(f"/api/v1/jobs/{job_a}", headers=org_b_headers).status_code == 403

    assert client.post(f"/api/v1/matching/jobs/{job_a}/run", headers=org_b_headers).status_code == 403
    assert client.get(f"/api/v1/matching/jobs/{job_a}", headers=org_b_headers).status_code == 403
    assert client.get(f"/api/v1/matching/jobs/{job_a}/export", headers=org_b_headers).status_code == 403
    assert client.get(f"/api/v1/matching/{match_a}", headers=org_b_headers).status_code == 403


def test_matching_run_refresh_upsert_filtering_detail_and_csv_injection_defense() -> None:
    store, users = _setup_two_orgs()
    client = build_test_client(make_test_settings(), transport_handler=store.handler)
    org_id = users["owner_a"]["org_id"]
    rec_headers = _auth_header(users["recruiter_a"]["token"])
    viewer_headers = _auth_header(users["viewer_a"]["token"])

    job_id = _seed_job(
        store,
        org_id,
        title="Senior Python Backend Engineer",
        required_skills=["Python", "FastAPI", "PostgreSQL"],
        preferred_skills=["Kubernetes"],
        minimum_experience=5.0,
    )

    # Include formula-injection characters in candidate fields to verify CSV export defense
    strong_cand = _seed_candidate(
        store,
        org_id,
        full_name="=CMD('calc') Alice",
        current_title="+Senior Python Engineer",
        years_experience=7.0,
        skills=["Python", "FastAPI", "Postgres", "Kubernetes"],
        resume_text="Senior Python Engineer building FastAPI microservices backed by PostgreSQL and Kubernetes.",
    )
    weak_cand = _seed_candidate(
        store,
        org_id,
        full_name="@SUM(1+1) Bob",
        current_title="-Junior Analyst",
        years_experience=1.0,
        skills=["Excel"],
        education=[],
        work_history=[{"title": "Junior Analyst", "company": "RetailCo", "highlights": ["Spreadsheets"]}],
        projects=[],
        summary="Junior data analyst using spreadsheets.",
        resume_text="Junior data analyst using spreadsheets.",
    )

    # Viewer cannot run matching
    assert client.post(f"/api/v1/matching/jobs/{job_id}/run", headers=viewer_headers).status_code == 403

    # Run matching
    run_resp = client.post(f"/api/v1/matching/jobs/{job_id}/run", headers=rec_headers)
    assert run_resp.status_code == 200
    run_data = run_resp.json()
    assert run_data["matched_count"] == 2
    assert run_data["scoring_version"] == "v1.0"
    assert run_data["matches"][0]["candidate_id"] == strong_cand
    assert run_data["matches"][0]["overall_score"] > run_data["matches"][1]["overall_score"]
    assert len(store.candidate_job_matches) == 2

    # Refresh with custom weights updates existing rows in place (no duplicates!)
    refresh_resp = client.post(
        f"/api/v1/matching/jobs/{job_id}/run",
        headers=rec_headers,
        json={
            "weights": {
                "required_skills": 0.6,
                "relevant_experience": 0.2,
                "project_evidence": 0.1,
                "education": 0.05,
                "preferred_skills": 0.05,
                "semantic_similarity": 0.0,
            }
        },
    )
    assert refresh_resp.status_code == 200
    assert len(store.candidate_job_matches) == 2

    # Filter persisted matches by min_score, skill, search
    list_min = client.get(f"/api/v1/matching/jobs/{job_id}?min_score=60", headers=viewer_headers)
    assert list_min.status_code == 200
    assert list_min.json()["total"] == 1
    assert list_min.json()["matches"][0]["candidate_id"] == strong_cand

    list_skill = client.get(f"/api/v1/matching/jobs/{job_id}?skill=Kubernetes", headers=viewer_headers)
    assert list_skill.status_code == 200
    assert list_skill.json()["total"] == 1

    list_search = client.get(f"/api/v1/matching/jobs/{job_id}?search=Bob", headers=viewer_headers)
    assert list_search.status_code == 200
    assert list_search.json()["total"] == 1
    assert list_search.json()["matches"][0]["candidate_id"] == weak_cand

    # Single match detail
    match_id = run_data["matches"][0]["id"]
    detail_resp = client.get(f"/api/v1/matching/{match_id}", headers=viewer_headers)
    assert detail_resp.status_code == 200
    assert detail_resp.json()["id"] == match_id
    assert len(detail_resp.json()["rubric_breakdown"]) == 6

    # CSV Export with formula injection defense
    csv_resp = client.get(f"/api/v1/matching/jobs/{job_id}/export?format=csv", headers=viewer_headers)
    assert csv_resp.status_code == 200
    assert "attachment" in csv_resp.headers.get("Content-Disposition", "")
    parsed_rows = list(csv.DictReader(io.StringIO(csv_resp.text)))
    assert len(parsed_rows) == 2
    names = [r["candidate_name"] for r in parsed_rows]
    titles = [r["candidate_title"] for r in parsed_rows]
    assert "'=CMD('calc') Alice" in names
    assert "'@SUM(1+1) Bob" in names
    assert "'+Senior Python Engineer" in titles
    assert "'-Junior Analyst" in titles

    # JSON Export
    json_resp = client.get(f"/api/v1/matching/jobs/{job_id}/export?format=json", headers=viewer_headers)
    assert json_resp.status_code == 200
    assert "attachment" in json_resp.headers.get("Content-Disposition", "")
    exported = json_resp.json()
    assert exported["total"] == 2
    assert len(exported["matches"]) == 2
    assert any(log["action"] == "matching.run" for log in store.audit_logs)


def test_matching_refresh_false_hiring_manager_rbac_and_edge_cases(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.services.job_analyzer_service import JobAnalysisError
    from app.services.matching_service import sanitize_csv_cell

    store, users = _setup_two_orgs()
    client = build_test_client(make_test_settings(), transport_handler=store.handler)
    org_id = users["owner_a"]["org_id"]
    hm_headers = _auth_header(users["hm_a"]["token"])
    rec_headers = _auth_header(users["recruiter_a"]["token"])

    # sanitize_csv_cell handles \t, \r, and leading spaces before =
    assert sanitize_csv_cell("\tcmd") == "'\tcmd"
    assert sanitize_csv_cell("\rcmd") == "'\rcmd"
    assert sanitize_csv_cell("  =1+1") == "'  =1+1"

    # 404 on missing job / match
    missing_id = str(uuid4())
    assert client.get(f"/api/v1/jobs/{missing_id}", headers=rec_headers).status_code == 404
    assert client.get(f"/api/v1/matching/{missing_id}", headers=rec_headers).status_code == 404

    # Analyze error mappings
    async def fail_timeout(*args: Any, **kwargs: Any) -> Any:
        raise JobAnalysisError("gemini_timeout", "Timed out")

    monkeypatch.setattr("app.services.job_service.parse_job_description_with_gemini", fail_timeout)
    assert (
        client.post(
            "/api/v1/jobs/analyze",
            headers=rec_headers,
            json={"description_text": "Senior engineer role"},
        ).status_code
        == 504
    )

    # Create job and verify PATCH validation + skill separation
    job_id = _seed_job(store, org_id, required_skills=["Python"], preferred_skills=["Docker", "Redis"])
    assert (
        client.patch(f"/api/v1/jobs/{job_id}", headers=rec_headers, json={"unknown_field": 1}).status_code
        == 422
    )
    assert (
        client.patch(f"/api/v1/jobs/{job_id}", headers=rec_headers, json={"title": None}).status_code
        == 422
    )
    patch_skills = client.patch(
        f"/api/v1/jobs/{job_id}",
        headers=rec_headers,
        json={"required_skills": ["Python", "Docker"]},
    )
    assert patch_skills.status_code == 200
    assert patch_skills.json()["preferred_skills"] == ["Redis"]

    # Hiring manager has candidates:write -> can run matching
    c1 = _seed_candidate(store, org_id, full_name="Cand One", skills=["Python", "Docker"])
    first_run = client.post(f"/api/v1/matching/jobs/{job_id}/run", headers=hm_headers)
    assert first_run.status_code == 200
    first_matched_at = first_run.json()["matches"][0]["matched_at"]

    # Add second candidate, run with refresh=False -> keeps c1 existing matched_at, scores c2
    c2 = _seed_candidate(store, org_id, full_name="Cand Two", skills=["Python"])
    second_run = client.post(
        f"/api/v1/matching/jobs/{job_id}/run",
        headers=hm_headers,
        json={"refresh": False},
    )
    assert second_run.status_code == 200
    assert second_run.json()["matched_count"] == 2
    by_cand = {m["candidate_id"]: m for m in second_run.json()["matches"]}
    assert by_cand[c1]["matched_at"] == first_matched_at
    assert c2 in by_cand
