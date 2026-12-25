"""Audit logging service for organization-scoped compliance records."""

from __future__ import annotations

import logging
from typing import Any
from uuid import UUID

from fastapi import Depends

from app.core.supabase import SupabaseClient, SupabaseConfigError, SupabaseRequestError, get_supabase_client

logger = logging.getLogger(__name__)


class AuditService:
    """Records immutable audit events into the Supabase audit_logs table."""

    def __init__(self, supabase: SupabaseClient) -> None:
        self.supabase = supabase

    async def record(
        self,
        *,
        organization_id: UUID | str | None = None,
        tenant_id: UUID | str | None = None,
        actor_id: UUID | str | None,
        actor_type: str,
        action: str,
        entity_type: str,
        entity_id: UUID | str | None = None,
        details: dict[str, Any] | None = None,
    ) -> dict[str, Any] | None:
        """Persist an audit log entry and return the created row."""
        resolved_org_id = organization_id or tenant_id
        if resolved_org_id is None:
            raise ValueError("organization_id is required when recording an audit log")

        payload: dict[str, Any] = {
            "organization_id": str(resolved_org_id),
            "actor_id": str(actor_id) if actor_id is not None else None,
            "actor_type": actor_type,
            "action": action,
            "entity_type": entity_type,
            "entity_id": str(entity_id) if entity_id is not None else None,
            "details": details or {},
        }
        rows = await self.supabase.insert(
            "audit_logs",
            payload,
            returning=True,
            use_service_role=True,
        )
        return rows[0] if rows else None

    async def record_safe(
        self,
        *,
        organization_id: UUID | str | None = None,
        tenant_id: UUID | str | None = None,
        actor_id: UUID | str | None,
        actor_type: str,
        action: str,
        entity_type: str,
        entity_id: UUID | str | None = None,
        details: dict[str, Any] | None = None,
    ) -> dict[str, Any] | None:
        """Best-effort audit record that logs failures without masking primary business errors."""
        try:
            return await self.record(
                organization_id=organization_id,
                tenant_id=tenant_id,
                actor_id=actor_id,
                actor_type=actor_type,
                action=action,
                entity_type=entity_type,
                entity_id=entity_id,
                details=details,
            )
        except (SupabaseConfigError, SupabaseRequestError, ValueError) as exc:
            logger.warning("Audit log write skipped/failed for action=%s: %s", action, exc)
            return None


def get_audit_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> AuditService:
    """FastAPI dependency providing an AuditService instance."""
    return AuditService(supabase=supabase)
