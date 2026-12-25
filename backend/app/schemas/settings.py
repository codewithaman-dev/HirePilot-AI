"""Schemas for profile, organization, and team RBAC settings endpoints."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


class ProfileSettingsUpdateRequest(BaseModel):
    """Payload for updating the authenticated user's own profile."""

    full_name: str | None = Field(default=None, max_length=120)
    role_in_organization: str | None = Field(default=None, max_length=80)

    @field_validator("full_name", "role_in_organization")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ProfileSettingsResponse(BaseModel):
    """Updated profile details returned after saving profile settings."""

    id: UUID
    email: str | None = None
    full_name: str | None = None
    role_in_organization: str | None = None
    onboarding_completed: bool = True
    updated_at: datetime | None = None


class OrganizationSettingsUpdateRequest(BaseModel):
    """Payload for updating organization metadata (owner/admin only)."""

    name: str | None = Field(default=None, min_length=2, max_length=80)
    organization_type: str | None = Field(default=None, max_length=80)
    team_size: str | None = Field(default=None, max_length=40)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Organization name must be at least 2 characters")
        return cleaned

    @field_validator("organization_type", "team_size")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class TeamMemberResponse(BaseModel):
    """Organization membership combined with member profile details."""

    id: UUID
    organization_id: UUID
    user_id: UUID
    email: str | None = None
    full_name: str | None = None
    role_in_organization: str | None = None
    role: str
    status: str
    created_at: datetime | None = None
    updated_at: datetime | None = None


class TeamListResponse(BaseModel):
    """List of active and invited team members in the active organization."""

    organization_id: UUID
    members: list[TeamMemberResponse] = Field(default_factory=list)
    total: int = 0


class TeamMemberUpdateRequest(BaseModel):
    """Payload for updating a team member's role or status."""

    role: Literal["owner", "admin", "recruiter", "hiring_manager", "viewer"] | None = None
    status: Literal["active", "invited", "suspended"] | None = None


class TeamMemberDeleteResponse(BaseModel):
    """Confirmation payload after removing a team member."""

    deleted: bool = True
    member_id: UUID
    organization_id: UUID
