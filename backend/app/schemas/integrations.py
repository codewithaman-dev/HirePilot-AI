"""Schemas for external integration OAuth flows (no secret fields exposed)."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict


class GoogleCalendarConnectResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    authorization_url: str
    expires_in_seconds: int = 600


class GoogleCalendarStatusResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    configured: bool
    connected: bool
    status: Literal["active", "error", "revoked", "disconnected"]
    fallback_mode: Literal["oauth", "env_token", "mock"]
    calendar_email: str | None = None
    calendar_id: str | None = None
    scopes: list[str] = []
    token_expires_at: datetime | None = None
    connected_at: datetime | None = None
    updated_at: datetime | None = None
    last_error: str | None = None
    can_manage: bool = False


class GoogleCalendarDisconnectResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    disconnected: bool
    message: str
