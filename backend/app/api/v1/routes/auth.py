"""Authentication and organization onboarding endpoints."""

from fastapi import APIRouter, Depends, status

from app.core.audit import AuditService, get_audit_service
from app.core.security import CurrentUser, get_authenticated_user, get_current_user
from app.core.supabase import SupabaseClient, get_supabase_client
from app.schemas.auth import (
    AuthMeResponse,
    BootstrapOrganizationRequest,
    BootstrapOrganizationResponse,
)
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["Authentication"])


def get_auth_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
    audit: AuditService = Depends(get_audit_service),
) -> AuthService:
    return AuthService(supabase=supabase, audit=audit)


@router.get("/me", response_model=AuthMeResponse, summary="Get current user and organization")
async def get_me(
    current_user: CurrentUser = Depends(get_current_user),
    service: AuthService = Depends(get_auth_service),
) -> AuthMeResponse:
    """Return the authenticated user's profile, role, and active organization details."""
    return await service.get_me(current_user)


@router.post(
    "/bootstrap-organization",
    response_model=BootstrapOrganizationResponse,
    status_code=status.HTTP_200_OK,
    summary="Idempotently create organization, profile, and owner membership",
)
async def bootstrap_organization(
    payload: BootstrapOrganizationRequest,
    auth_user: CurrentUser = Depends(get_authenticated_user),
    service: AuthService = Depends(get_auth_service),
) -> BootstrapOrganizationResponse:
    """Create a new organization and owner membership on onboarding, or return existing membership."""
    return await service.bootstrap_organization(auth_user, payload)


@router.post(
    "/bootstrap-tenant",
    response_model=BootstrapOrganizationResponse,
    status_code=status.HTTP_200_OK,
    summary="Alias for /auth/bootstrap-organization",
)
async def bootstrap_tenant_alias(
    payload: BootstrapOrganizationRequest,
    auth_user: CurrentUser = Depends(get_authenticated_user),
    service: AuthService = Depends(get_auth_service),
) -> BootstrapOrganizationResponse:
    """Backward-compatible alias for idempotent organization onboarding."""
    return await service.bootstrap_organization(auth_user, payload)
