"""Dashboard overview endpoint aggregating organization-scoped counts and recent activity."""

from fastapi import APIRouter, Depends, Query

from app.core.security import CurrentUser, get_current_user
from app.core.supabase import SupabaseClient, get_supabase_client
from app.schemas.dashboard import DashboardDateRange, DashboardOverviewResponse
from app.services.dashboard_service import DashboardService

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


def get_dashboard_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> DashboardService:
    return DashboardService(supabase=supabase)


@router.get(
    "/overview",
    response_model=DashboardOverviewResponse,
    summary="Get organization-scoped dashboard overview metrics and recent activity",
)
async def get_dashboard_overview(
    date_range: DashboardDateRange = Query(default="30d"),
    current_user: CurrentUser = Depends(get_current_user),
    service: DashboardService = Depends(get_dashboard_service),
) -> DashboardOverviewResponse:
    """Return real organization-scoped counts, analytics, and recent activity feeds from Supabase."""
    return await service.get_overview(
        current_user.organization_id,  # type: ignore[arg-type]
        date_range=date_range,
        access_token=current_user.access_token or None,
    )
