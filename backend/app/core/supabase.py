"""Async Supabase REST, RPC, Storage, and Health client."""

from __future__ import annotations

from collections.abc import Sequence
import logging
import time
from typing import Any
from urllib.parse import quote

import httpx
from fastapi import Depends, Request

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)


class SupabaseError(Exception):
    """Base error for Supabase operations."""


class SupabaseConfigError(SupabaseError):
    """Raised when required Supabase configuration is missing."""


class SupabaseRequestError(SupabaseError):
    """Raised when a Supabase REST/Storage/Auth request fails."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


def _parse_content_range_total(header_value: str | None) -> int | None:
    """Extract total count from a PostgREST Content-Range header (e.g. '0-0/42' or '*/0')."""
    if not header_value or "/" not in header_value:
        return None
    total_part = header_value.rsplit("/", maxsplit=1)[-1].strip()
    if total_part == "*" or not total_part.isdigit():
        return None
    return int(total_part)


class SupabaseClient:
    """Thin async HTTP wrapper over Supabase PostgREST, Storage, and Auth endpoints."""

    def __init__(
        self,
        settings: Settings,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self.settings = settings
        self._external_client = http_client

    @property
    def base_url(self) -> str:
        return self.settings.supabase_url.strip().rstrip("/")

    def _resolve_api_key(self, use_service_role: bool) -> str:
        if not self.base_url:
            raise SupabaseConfigError("SUPABASE_URL is not configured")

        if use_service_role:
            key = self.settings.supabase_service_role_key.strip()
            if not key:
                raise SupabaseConfigError("SUPABASE_SERVICE_ROLE_KEY is not configured")
            return key

        key = self.settings.supabase_anon_key.strip() or self.settings.supabase_service_role_key.strip()
        if not key:
            raise SupabaseConfigError("SUPABASE_ANON_KEY is not configured")
        return key

    def _build_headers(
        self,
        *,
        use_service_role: bool = True,
        access_token: str | None = None,
        extra: dict[str, str] | None = None,
    ) -> dict[str, str]:
        api_key = self._resolve_api_key(use_service_role=use_service_role)
        bearer = access_token.strip() if access_token else api_key
        headers = {
            "apikey": api_key,
            "Authorization": f"Bearer {bearer}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        if extra:
            headers.update(extra)
        return headers

    async def _request(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, Any] | list[tuple[str, str]] | None = None,
        json_body: Any = None,
        content: bytes | None = None,
        headers: dict[str, str] | None = None,
        timeout: float | None = None,
        is_service_role: bool = False,
    ) -> httpx.Response:
        if not self.base_url:
            raise SupabaseConfigError("SUPABASE_URL is not configured")

        url = f"{self.base_url}{path}"
        request_timeout = timeout or self.settings.request_timeout_seconds

        try:
            if self._external_client is not None:
                response = await self._external_client.request(
                    method=method,
                    url=url,
                    params=params,
                    json=json_body,
                    content=content,
                    headers=headers,
                    timeout=request_timeout,
                )
            else:
                async with httpx.AsyncClient(timeout=request_timeout) as client:
                    response = await client.request(
                        method=method,
                        url=url,
                        params=params,
                        json=json_body,
                        content=content,
                        headers=headers,
                    )
        except httpx.TimeoutException as exc:
            logger.warning("Supabase request timed out: %s %s", method, path)
            raise SupabaseRequestError("Supabase upstream request timed out", status_code=504) from exc
        except httpx.HTTPError as exc:
            logger.warning("Supabase HTTP transport error on %s %s: %s", method, path, type(exc).__name__)
            raise SupabaseRequestError("Unable to reach Supabase upstream service", status_code=502) from exc

        if response.status_code >= 400:
            upstream_detail = self._extract_safe_error(response)
            if is_service_role and response.status_code in (401, 403):
                logger.error("Supabase rejected backend service role credentials (%s)", response.status_code)
                raise SupabaseRequestError(
                    "Supabase service credentials were rejected by upstream",
                    status_code=503,
                )
            mapped_status = 502 if response.status_code >= 500 else response.status_code
            raise SupabaseRequestError(
                f"Supabase error ({response.status_code}): {upstream_detail}",
                status_code=mapped_status,
            )
        return response

    @staticmethod
    def _extract_safe_error(response: httpx.Response) -> str:
        try:
            data = response.json()
            if isinstance(data, dict):
                return str(data.get("message") or data.get("error_description") or data.get("error") or "upstream error")
        except ValueError:
            pass
        return response.reason_phrase or "upstream error"

    @staticmethod
    def _filter_items(
        filters: Sequence[tuple[str, str]] | dict[str, str] | None,
    ) -> list[tuple[str, str]]:
        if not filters:
            return []
        if isinstance(filters, dict):
            return list(filters.items())
        return list(filters)

    async def select(
        self,
        table: str,
        *,
        select: str = "*",
        filters: Sequence[tuple[str, str]] | dict[str, str] | None = None,
        order: str | None = None,
        limit: int | None = None,
        offset: int | None = None,
        use_service_role: bool = True,
        access_token: str | None = None,
    ) -> list[dict[str, Any]]:
        params: list[tuple[str, str]] = [("select", select)]
        params.extend(self._filter_items(filters))
        if order:
            params.append(("order", order))
        if limit is not None:
            params.append(("limit", str(limit)))
        if offset is not None:
            params.append(("offset", str(offset)))

        headers = self._build_headers(use_service_role=use_service_role, access_token=access_token)
        response = await self._request(
            "GET",
            f"/rest/v1/{table}",
            params=params,
            headers=headers,
            is_service_role=(use_service_role and not access_token),
        )
        data = response.json()
        return data if isinstance(data, list) else []

    async def select_all(
        self,
        table: str,
        *,
        select: str = "*",
        filters: Sequence[tuple[str, str]] | dict[str, str] | None = None,
        order: str | None = None,
        page_size: int = 1000,
        use_service_role: bool = True,
        access_token: str | None = None,
    ) -> list[dict[str, Any]]:
        """Fetch all matching rows across PostgREST pagination boundaries."""
        results: list[dict[str, Any]] = []
        offset = 0
        while True:
            batch = await self.select(
                table,
                select=select,
                filters=filters,
                order=order,
                limit=page_size,
                offset=offset,
                use_service_role=use_service_role,
                access_token=access_token,
            )
            results.extend(batch)
            if len(batch) < page_size:
                break
            offset += page_size
        return results

    async def count(
        self,
        table: str,
        *,
        filters: Sequence[tuple[str, str]] | dict[str, str] | None = None,
        use_service_role: bool = True,
        access_token: str | None = None,
    ) -> int:
        params: list[tuple[str, str]] = [("select", "id")]
        params.extend(self._filter_items(filters))

        headers = self._build_headers(
            use_service_role=use_service_role,
            access_token=access_token,
            extra={"Prefer": "count=exact", "Range-Unit": "items", "Range": "0-0"},
        )
        response = await self._request(
            "GET",
            f"/rest/v1/{table}",
            params=params,
            headers=headers,
            is_service_role=(use_service_role and not access_token),
        )
        total = _parse_content_range_total(response.headers.get("Content-Range"))
        if total is not None:
            return total
        data = response.json()
        return len(data) if isinstance(data, list) else 0

    async def insert(
        self,
        table: str,
        payload: dict[str, Any] | list[dict[str, Any]],
        *,
        returning: bool = True,
        use_service_role: bool = True,
        access_token: str | None = None,
    ) -> list[dict[str, Any]]:
        prefer = "return=representation" if returning else "return=minimal"
        headers = self._build_headers(
            use_service_role=use_service_role,
            access_token=access_token,
            extra={"Prefer": prefer},
        )
        response = await self._request(
            "POST",
            f"/rest/v1/{table}",
            json_body=payload,
            headers=headers,
            is_service_role=(use_service_role and not access_token),
        )
        if not returning or not response.content:
            return []
        data = response.json()
        return data if isinstance(data, list) else [data]

    async def upsert(
        self,
        table: str,
        payload: dict[str, Any] | list[dict[str, Any]],
        *,
        on_conflict: str | None = None,
        returning: bool = True,
        use_service_role: bool = True,
        access_token: str | None = None,
    ) -> list[dict[str, Any]]:
        prefer_parts = ["resolution=merge-duplicates", "return=representation" if returning else "return=minimal"]
        params: dict[str, str] | None = {"on_conflict": on_conflict} if on_conflict else None
        headers = self._build_headers(
            use_service_role=use_service_role,
            access_token=access_token,
            extra={"Prefer": ",".join(prefer_parts)},
        )
        response = await self._request(
            "POST",
            f"/rest/v1/{table}",
            params=params,
            json_body=payload,
            headers=headers,
            is_service_role=(use_service_role and not access_token),
        )
        if not returning or not response.content:
            return []
        data = response.json()
        return data if isinstance(data, list) else [data]

    async def update(
        self,
        table: str,
        filters: Sequence[tuple[str, str]] | dict[str, str],
        payload: dict[str, Any],
        *,
        returning: bool = True,
        use_service_role: bool = True,
        access_token: str | None = None,
    ) -> list[dict[str, Any]]:
        params = self._filter_items(filters)
        prefer = "return=representation" if returning else "return=minimal"
        headers = self._build_headers(
            use_service_role=use_service_role,
            access_token=access_token,
            extra={"Prefer": prefer},
        )
        response = await self._request(
            "PATCH",
            f"/rest/v1/{table}",
            params=params,
            json_body=payload,
            headers=headers,
            is_service_role=(use_service_role and not access_token),
        )
        if not returning or not response.content:
            return []
        data = response.json()
        return data if isinstance(data, list) else [data]

    async def delete(
        self,
        table: str,
        filters: Sequence[tuple[str, str]] | dict[str, str],
        *,
        returning: bool = True,
        use_service_role: bool = True,
        access_token: str | None = None,
    ) -> list[dict[str, Any]]:
        params = self._filter_items(filters)
        prefer = "return=representation" if returning else "return=minimal"
        headers = self._build_headers(
            use_service_role=use_service_role,
            access_token=access_token,
            extra={"Prefer": prefer},
        )
        response = await self._request(
            "DELETE",
            f"/rest/v1/{table}",
            params=params,
            headers=headers,
            is_service_role=(use_service_role and not access_token),
        )
        if not returning or not response.content:
            return []
        data = response.json()
        return data if isinstance(data, list) else [data]

    async def rpc(
        self,
        fn_name: str,
        params: dict[str, Any],
        *,
        use_service_role: bool = True,
        access_token: str | None = None,
    ) -> Any:
        headers = self._build_headers(use_service_role=use_service_role, access_token=access_token)
        response = await self._request(
            "POST",
            f"/rest/v1/rpc/{fn_name}",
            json_body=params,
            headers=headers,
            is_service_role=(use_service_role and not access_token),
        )
        if not response.content:
            return None
        return response.json()

    async def upload_storage(
        self,
        bucket: str,
        path: str,
        content: bytes,
        content_type: str,
        *,
        upsert: bool = False,
        use_service_role: bool = True,
    ) -> dict[str, Any]:
        safe_bucket = quote(bucket, safe="")
        safe_path = quote(path.lstrip("/"), safe="/")
        headers = self._build_headers(
            use_service_role=use_service_role,
            extra={
                "Content-Type": content_type,
                "x-upsert": "true" if upsert else "false",
            },
        )
        response = await self._request(
            "POST",
            f"/storage/v1/object/{safe_bucket}/{safe_path}",
            content=content,
            headers=headers,
            is_service_role=use_service_role,
        )
        if not response.content:
            return {"Key": f"{bucket}/{path}"}
        return response.json()

    async def create_signed_storage_url(
        self,
        bucket: str,
        path: str,
        expires_in: int = 300,
        *,
        use_service_role: bool = True,
    ) -> str:
        """Create a short-lived signed URL for a private Supabase Storage object."""
        safe_bucket = quote(bucket, safe="")
        safe_path = quote(path.lstrip("/"), safe="/")
        headers = self._build_headers(use_service_role=use_service_role)
        response = await self._request(
            "POST",
            f"/storage/v1/object/sign/{safe_bucket}/{safe_path}",
            json_body={"expiresIn": expires_in},
            headers=headers,
            is_service_role=use_service_role,
        )
        data = response.json() if response.content else {}
        signed = (
            data.get("signedURL") or data.get("signedUrl") or data.get("signed_url")
            if isinstance(data, dict)
            else None
        )
        if not signed or not isinstance(signed, str):
            raise SupabaseRequestError(
                "Supabase storage did not return a signed URL",
                status_code=502,
            )
        if signed.startswith(("http://", "https://")):
            return signed
        if signed.startswith("/storage/v1/"):
            return f"{self.base_url}{signed}"
        if signed.startswith("/"):
            return f"{self.base_url}/storage/v1{signed}"
        return f"{self.base_url}/storage/v1/{signed}"

    async def download_storage(
        self,
        bucket: str,
        path: str,
        *,
        use_service_role: bool = True,
    ) -> bytes:
        """Download raw object bytes from a Supabase Storage bucket."""
        safe_bucket = quote(bucket, safe="")
        safe_path = quote(path.lstrip("/"), safe="/")
        headers = self._build_headers(
            use_service_role=use_service_role,
            extra={"Accept": "*/*"},
        )
        response = await self._request(
            "GET",
            f"/storage/v1/object/{safe_bucket}/{safe_path}",
            headers=headers,
            is_service_role=use_service_role,
        )
        return response.content

    async def delete_storage_objects(
        self,
        bucket: str,
        paths: Sequence[str],
        *,
        use_service_role: bool = True,
    ) -> list[dict[str, Any]]:
        """Delete one or more objects from a Supabase Storage bucket."""
        cleaned_paths = [p.lstrip("/") for p in paths if p and p.lstrip("/")]
        if not cleaned_paths:
            return []
        safe_bucket = quote(bucket, safe="")
        headers = self._build_headers(use_service_role=use_service_role)
        response = await self._request(
            "DELETE",
            f"/storage/v1/object/{safe_bucket}",
            json_body={"prefixes": cleaned_paths},
            headers=headers,
            is_service_role=use_service_role,
        )
        if not response.content:
            return []
        data = response.json()
        return data if isinstance(data, list) else [data]

    async def check_health(self, timeout: float = 3.0) -> dict[str, Any]:
        """Check whether Supabase Auth is configured and reachable without leaking credentials."""
        if not self.settings.is_supabase_configured:
            return {"configured": False, "reachable": False, "status": "unconfigured"}

        try:
            headers = self._build_headers(use_service_role=False)
            await self._request("GET", "/auth/v1/health", headers=headers, timeout=timeout)
            return {"configured": True, "reachable": True, "status": "ready"}
        except SupabaseConfigError:
            return {"configured": False, "reachable": False, "status": "unconfigured"}
        except SupabaseRequestError:
            return {"configured": True, "reachable": False, "status": "degraded"}

    async def check_database_health(self, timeout: float = 3.0) -> dict[str, Any]:
        """Actively probe Supabase PostgreSQL via PostgREST without faking connectivity."""
        if not self.settings.is_supabase_configured:
            return {
                "status": "not_configured",
                "configured": False,
                "reachable": False,
                "latency_ms": None,
                "detail": "Supabase URL or API keys are not configured",
            }

        started = time.perf_counter()
        try:
            use_admin = self.settings.is_supabase_admin_configured
            headers = self._build_headers(use_service_role=use_admin)
            await self._request(
                "GET",
                "/rest/v1/organizations",
                params=[("select", "id"), ("limit", "1")],
                headers=headers,
                timeout=timeout,
                is_service_role=use_admin,
            )
            elapsed_ms = max(1, int(round((time.perf_counter() - started) * 1000)))
            return {
                "status": "connected",
                "configured": True,
                "reachable": True,
                "latency_ms": elapsed_ms,
                "detail": "PostgREST database query succeeded",
            }
        except SupabaseConfigError:
            return {
                "status": "not_configured",
                "configured": False,
                "reachable": False,
                "latency_ms": None,
                "detail": "Supabase URL or API keys are not configured",
            }
        except SupabaseRequestError as exc:
            elapsed_ms = max(1, int(round((time.perf_counter() - started) * 1000)))
            return {
                "status": "unreachable",
                "configured": True,
                "reachable": False,
                "latency_ms": elapsed_ms,
                "detail": str(exc),
            }


def get_supabase_client(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> SupabaseClient:
    """FastAPI dependency returning the shared SupabaseClient instance."""
    http_client: httpx.AsyncClient | None = getattr(request.app.state, "http_client", None)
    return SupabaseClient(settings=settings, http_client=http_client)
