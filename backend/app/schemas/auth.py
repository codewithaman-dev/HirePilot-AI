"""Schemas for authentication and organization onboarding endpoints."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator


class OrganizationInfo(BaseModel):
    """Organization metadata."""

    id: UUID
    name: str
    slug: str
    organization_type: str | None = None
    team_size: str | None = None
    created_at: datetime | None = None


class AuthMeResponse(BaseModel):
    """Authenticated user's profile, role, capabilities, and active organization context."""

    user_id: UUID
    email: str | None = None
    full_name: str | None = None
    role: str
    role_in_organization: str | None = None
    onboarding_completed: bool = False
    is_super_admin: bool = False
    account_status: str = "active"
    organization_id: UUID
    organization: OrganizationInfo | None = None
    permissions: dict[str, list[str]] = Field(default_factory=dict)


class BootstrapOrganizationRequest(BaseModel):
    """Request payload for creating or retrieving a user's organization during onboarding."""

    organization_name: str = Field(..., min_length=2, max_length=80)
    full_name: str | None = Field(default=None, max_length=120)
    slug: str | None = Field(default=None, max_length=80, pattern=r"^[a-z0-9-]*$")
    organization_type: str | None = Field(default=None, max_length=80)
    team_size: str | None = Field(default=None, max_length=40)
    role_in_organization: str | None = Field(default=None, max_length=80)

    @model_validator(mode="before")
    @classmethod
    def accept_workspace_name_alias(cls, data: object) -> object:
        if isinstance(data, dict) and "organization_name" not in data and "workspace_name" in data:
            updated = dict(data)
            updated["organization_name"] = updated["workspace_name"]
            return updated
        return data

    @field_validator("organization_name")
    @classmethod
    def strip_organization_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Organization name must be at least 2 characters")
        return cleaned

    @field_validator("full_name", "organization_type", "team_size", "role_in_organization")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class BootstrapOrganizationResponse(BaseModel):
    """Response payload for idempotent organization onboarding."""

    organization: OrganizationInfo
    user_id: UUID
    role: str
    role_in_organization: str | None = None
    onboarding_completed: bool = True
    already_existed: bool
