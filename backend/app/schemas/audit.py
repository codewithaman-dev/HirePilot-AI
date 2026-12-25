"""Schemas for organization-scoped audit trail endpoints."""

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field


class AuditLogItem(BaseModel):
    """Single audit log record."""

    id: UUID
    organization_id: UUID
    actor_id: UUID | None = None
    actor_type: str
    action: str
    entity_type: str
    entity_id: UUID | None = None
    details: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class AuditLogListResponse(BaseModel):
    """Paginated audit log list."""

    items: list[AuditLogItem] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    page_size: int = 20
    has_more: bool = False
