"""Service layer for querying organization-scoped audit logs."""

from __future__ import annotations

import asyncio
from uuid import UUID

from app.core.supabase import SupabaseClient
from app.models.entities import TableName
from app.schemas.audit import AuditLogItem, AuditLogListResponse


class AuditQueryService:
    """Queries paginated audit_logs scoped strictly to an organization."""

    def __init__(self, supabase: SupabaseClient) -> None:
        self.supabase = supabase

    async def list_logs(
        self,
        *,
        organization_id: UUID,
        page: int,
        page_size: int,
        action: str | None = None,
        entity_type: str | None = None,
        access_token: str | None = None,
    ) -> AuditLogListResponse:
        filters: dict[str, str] = {"organization_id": f"eq.{organization_id}"}
        if action:
            filters["action"] = f"eq.{action.strip()}"
        if entity_type:
            filters["entity_type"] = f"eq.{entity_type.strip()}"

        offset = (page - 1) * page_size
        use_service_role = not bool(access_token)
        token = access_token or None

        total, rows = await asyncio.gather(
            self.supabase.count(
                TableName.AUDIT_LOGS.value,
                filters=filters,
                use_service_role=use_service_role,
                access_token=token,
            ),
            self.supabase.select(
                TableName.AUDIT_LOGS.value,
                select="id,organization_id,actor_id,actor_type,action,entity_type,entity_id,details,created_at",
                filters=filters,
                order="created_at.desc",
                limit=page_size,
                offset=offset,
                use_service_role=use_service_role,
                access_token=token,
            ),
        )

        items = [AuditLogItem.model_validate(row) for row in rows]
        return AuditLogListResponse(
            items=items,
            total=total,
            page=page,
            page_size=page_size,
            has_more=(offset + len(items)) < total,
        )
