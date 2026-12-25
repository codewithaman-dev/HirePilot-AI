"""TDD tests for POST /api/v1/contact persistent submission endpoint."""

from __future__ import annotations

import json
from typing import Any
from uuid import uuid4

import httpx

from tests.conftest import (
    TEST_SERVICE_ROLE_KEY,
    build_test_client,
    make_test_settings,
)


def test_contact_validation_rejects_invalid_payloads() -> None:
    settings = make_test_settings()
    with build_test_client(settings=settings, transport_handler=lambda _: httpx.Response(500)) as client:
        r_short_name = client.post(
            "/api/v1/contact",
            json={
                "name": "A",
                "email": "alex@example.com",
                "message": "Interested in a security architecture review.",
            },
        )
        r_bad_email = client.post(
            "/api/v1/contact",
            json={
                "name": "Alex Rivera",
                "email": "not-an-email",
                "message": "Interested in a security architecture review.",
            },
        )
        r_short_msg = client.post(
            "/api/v1/contact",
            json={
                "name": "Alex Rivera",
                "email": "alex@example.com",
                "message": "Too short",
            },
        )

    assert r_short_name.status_code == 422
    assert r_bad_email.status_code == 422
    assert r_short_msg.status_code == 422


def test_contact_honeypot_returns_202_without_inserting() -> None:
    called = False

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal called
        called = True
        return httpx.Response(500)

    settings = make_test_settings()
    with build_test_client(settings=settings, transport_handler=handler) as client:
        resp = client.post(
            "/api/v1/contact",
            json={
                "name": "Spam Bot",
                "email": "bot@spam.example",
                "company": "Bot Co",
                "message": "Buy links now from this automated submission.",
                "website": "https://spam.example",
            },
        )

    assert resp.status_code == 202
    assert resp.json()["status"] == "accepted"
    assert called is False


def test_contact_persists_valid_submission_via_service_role() -> None:
    captured: dict[str, Any] = {}
    submission_id = str(uuid4())

    def handler(request: httpx.Request) -> httpx.Response:
        captured["method"] = request.method
        captured["path"] = request.url.path
        captured["auth"] = request.headers.get("Authorization", "")
        captured["body"] = json.loads(request.content.decode("utf-8"))
        return httpx.Response(
            201,
            json=[
                {
                    "id": submission_id,
                    "created_at": "2026-12-26T00:00:00+00:00",
                }
            ],
        )

    settings = make_test_settings()
    with build_test_client(settings=settings, transport_handler=handler) as client:
        resp = client.post(
            "/api/v1/contact",
            json={
                "name": "  Jordan Lee  ",
                "email": "jordan@company.example",
                "company": "  Northstar Hiring  ",
                "message": "  We would like to review RLS isolation and deployment options.  ",
                "website": "",
            },
        )

    assert resp.status_code == 201
    body = resp.json()
    assert body["status"] == "received"
    assert body["id"] == submission_id

    assert captured["method"] == "POST"
    assert captured["path"] == "/rest/v1/contact_submissions"
    assert TEST_SERVICE_ROLE_KEY in captured["auth"]
    assert captured["body"] == {
        "name": "Jordan Lee",
        "email": "jordan@company.example",
        "company": "Northstar Hiring",
        "message": "We would like to review RLS isolation and deployment options.",
    }


def test_contact_returns_503_when_supabase_unconfigured() -> None:
    settings = make_test_settings(SUPABASE_URL="", SUPABASE_SERVICE_ROLE_KEY="")
    with build_test_client(settings=settings) as client:
        resp = client.post(
            "/api/v1/contact",
            json={
                "name": "Jordan Lee",
                "email": "jordan@company.example",
                "message": "Checking behavior when Supabase credentials are missing.",
            },
        )

    assert resp.status_code == 503
    assert "not configured" in resp.text.lower() or "unavailable" in resp.text.lower()


def test_contact_returns_503_when_table_missing_or_db_fails() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            404,
            json={"code": "42P01", "message": 'relation "public.contact_submissions" does not exist'},
        )

    settings = make_test_settings()
    with build_test_client(settings=settings, transport_handler=handler) as client:
        resp = client.post(
            "/api/v1/contact",
            json={
                "name": "Jordan Lee",
                "email": "jordan@company.example",
                "message": "Checking behavior when migration 011 has not been applied.",
            },
        )

    assert resp.status_code == 503
    assert "011" in resp.text or "unavailable" in resp.text.lower()
