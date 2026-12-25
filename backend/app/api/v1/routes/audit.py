"""Organization-scoped paginated audit logs endpoint."""

from fastapi import APIRouter, Depends, Query

from app.core.security import CurrentUser, get_current_user
from app.core.supabase import SupabaseClient, get_supabase_client
from app.schemas.audit import AuditLogListResponse
from app.services.audit_service import AuditQueryService

router = APIRouter(tags=["Audit"])


def get_audit_query_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> AuditQueryService:
    return AuditQueryService(supabase=supabase)


@router.get(
    "/audit-logs",
    response_model=AuditLogListResponse,
    summary="List organization-scoped audit logs",
)
async def list_audit_logs(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    action: str | None = Query(default=None, max_length=120, pattern=r"^[A-Za-z0-9._-]*$"),
    entity_type: str | None = Query(default=None, max_length=120, pattern=r"^[A-Za-z0-9._-]*$"),
    current_user: CurrentUser = Depends(get_current_user),
    service: AuditQueryService = Depends(get_audit_query_service),
) -> AuditLogListResponse:
    """Return paginated audit log entries strictly filtered to the caller's active organization."""
    return await service.list_logs(
        organization_id=current_user.organization_id,  # type: ignore[arg-type]
        page=page,
        page_size=page_size,
        action=action,
        entity_type=entity_type,
        access_token=current_user.access_token or None,
    )
