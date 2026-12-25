"""Schemas for service and database health endpoints."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class DependencyStatus(BaseModel):
    """Readiness status for an external dependency without exposing secrets."""

    configured: bool
    reachable: bool
    status: Literal["ready", "degraded", "unconfigured"]


class HealthResponse(BaseModel):
    """Overall service health check response payload."""

    status: Literal["ok", "degraded"]
    service: str
    version: str
    environment: str
    timestamp: datetime
    dependencies: dict[str, DependencyStatus] = Field(default_factory=dict)


class DatabaseHealthResponse(BaseModel):
    """Real PostgreSQL/PostgREST connectivity status returned by /api/v1/health/db."""

    status: Literal["connected", "not_configured", "unreachable"]
    configured: bool
    reachable: bool
    latency_ms: int | None = None
    detail: str
    checked_at: datetime
