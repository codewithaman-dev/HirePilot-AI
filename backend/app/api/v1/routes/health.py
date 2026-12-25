"""Health and real database connectivity readiness endpoints."""

from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings
from app.core.supabase import SupabaseClient, get_supabase_client
from app.schemas.health import DatabaseHealthResponse, HealthResponse
from app.services.health_service import HealthService

router = APIRouter(tags=["Health"])


def get_health_service(
    settings: Settings = Depends(get_settings),
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> HealthService:
    return HealthService(settings=settings, supabase=supabase)


@router.get("/health", response_model=HealthResponse, summary="Service health check")
async def get_health(
    service: HealthService = Depends(get_health_service),
) -> HealthResponse:
    """Return service status and dependency readiness without exposing secrets."""
    return await service.get_service_health()


@router.get(
    "/health/db",
    response_model=DatabaseHealthResponse,
    summary="Real Supabase PostgreSQL connectivity check",
)
async def get_database_health(
    service: HealthService = Depends(get_health_service),
) -> DatabaseHealthResponse:
    """Verify live Supabase PostgREST connectivity and return honest status."""
    return await service.get_database_health()
