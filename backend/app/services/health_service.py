"""Service layer for service and database health checks."""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone

from app.core.config import Settings
from app.core.supabase import SupabaseClient
from app.schemas.health import DatabaseHealthResponse, DependencyStatus, HealthResponse


class HealthService:
    """Computes live service and dependency readiness without leaking secrets."""

    def __init__(self, settings: Settings, supabase: SupabaseClient) -> None:
        self.settings = settings
        self.supabase = supabase

    async def get_database_health(self) -> DatabaseHealthResponse:
        db_check = await self.supabase.check_database_health()
        return DatabaseHealthResponse(
            status=db_check["status"],
            configured=bool(db_check["configured"]),
            reachable=bool(db_check["reachable"]),
            latency_ms=db_check.get("latency_ms"),
            detail=str(db_check["detail"]),
            checked_at=datetime.now(timezone.utc),
        )

    async def get_service_health(self) -> HealthResponse:
        supa_check, db_check = await asyncio.gather(
            self.supabase.check_health(),
            self.supabase.check_database_health(),
        )
        gemini_configured = self.settings.is_gemini_configured

        db_status_map = {
            "connected": "ready",
            "not_configured": "unconfigured",
            "unreachable": "degraded",
        }
        mapped_db_status = db_status_map[db_check["status"]]

        dependencies = {
            "supabase": DependencyStatus(
                configured=bool(supa_check["configured"]),
                reachable=bool(supa_check["reachable"]),
                status=supa_check["status"],
            ),
            "database": DependencyStatus(
                configured=bool(db_check["configured"]),
                reachable=bool(db_check["reachable"]),
                status=mapped_db_status,  # type: ignore[arg-type]
            ),
            "gemini": DependencyStatus(
                configured=gemini_configured,
                reachable=gemini_configured,
                status="ready" if gemini_configured else "unconfigured",
            ),
        }

        overall_status = (
            "degraded"
            if supa_check["status"] == "degraded" or mapped_db_status == "degraded"
            else "ok"
        )

        return HealthResponse(
            status=overall_status,
            service=self.settings.app_name,
            version=self.settings.app_version,
            environment=self.settings.environment,
            timestamp=datetime.now(timezone.utc),
            dependencies=dependencies,
        )
