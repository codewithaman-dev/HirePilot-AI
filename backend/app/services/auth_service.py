"""Service layer for authentication context and atomic organization onboarding."""

from __future__ import annotations

from fastapi import HTTPException, status

from app.core.audit import AuditService
from app.core.permissions import get_role_permissions
from app.core.security import CurrentUser
from app.core.supabase import SupabaseClient
from app.models.entities import MemberRole, TableName
from app.schemas.auth import (
    AuthMeResponse,
    BootstrapOrganizationRequest,
    BootstrapOrganizationResponse,
    OrganizationInfo,
)


class AuthService:
    """Handles user organization lookup and atomic workspace bootstrap."""

    def __init__(self, supabase: SupabaseClient, audit: AuditService) -> None:
        self.supabase = supabase
        self.audit = audit

    async def get_me(self, current_user: CurrentUser) -> AuthMeResponse:
        use_service_role = not bool(current_user.access_token)
        organizations = await self.supabase.select(
            TableName.ORGANIZATIONS.value,
            select="id,name,slug,organization_type,team_size,created_at",
            filters={"id": f"eq.{current_user.organization_id}"},
            limit=1,
            use_service_role=use_service_role,
            access_token=current_user.access_token or None,
        )
        org_info = OrganizationInfo.model_validate(organizations[0]) if organizations else None
        resolved_role = current_user.role or MemberRole.VIEWER.value

        return AuthMeResponse(
            user_id=current_user.user_id,
            email=current_user.email,
            full_name=current_user.full_name,
            role=resolved_role,
            role_in_organization=current_user.role_in_organization,
            onboarding_completed=current_user.onboarding_completed,
            is_super_admin=current_user.is_super_admin,
            account_status=current_user.account_status,
            organization_id=current_user.organization_id,  # type: ignore[arg-type]
            organization=org_info,
            permissions=get_role_permissions(resolved_role),
        )

    async def bootstrap_organization(
        self,
        auth_user: CurrentUser,
        payload: BootstrapOrganizationRequest,
    ) -> BootstrapOrganizationResponse:
        rpc_result = await self.supabase.rpc(
            "bootstrap_organization_for_user",
            {
                "p_user_id": str(auth_user.user_id),
                "p_email": auth_user.email or "",
                "p_full_name": payload.full_name or auth_user.full_name,
                "p_organization_name": payload.organization_name,
                "p_slug": payload.slug or None,
                "p_organization_type": payload.organization_type,
                "p_team_size": payload.team_size,
                "p_role_in_organization": payload.role_in_organization,
            },
            use_service_role=True,
        )

        record = rpc_result[0] if isinstance(rpc_result, list) and rpc_result else rpc_result
        if not isinstance(record, dict) or not record.get("organization"):
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Failed to bootstrap organization",
            )

        already_existed = bool(record.get("already_existed", False))
        role_in_organization = (
            record.get("role_in_organization")
            if already_existed
            else (record.get("role_in_organization") or payload.role_in_organization)
        )

        return BootstrapOrganizationResponse(
            organization=OrganizationInfo.model_validate(record["organization"]),
            user_id=auth_user.user_id,
            role=str(record.get("role") or MemberRole.OWNER.value),
            role_in_organization=role_in_organization,
            onboarding_completed=bool(record.get("onboarding_completed", True)),
            already_existed=already_existed,
        )
