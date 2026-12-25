"""Service layer for profile, organization, and team RBAC settings."""

from __future__ import annotations

from uuid import UUID

from fastapi import HTTPException, status

from app.core.audit import AuditService
from app.core.security import CurrentUser, ensure_organization_access
from app.core.supabase import SupabaseClient
from app.models.entities import ActorType, MemberRole, MemberStatus, TableName
from app.schemas.auth import OrganizationInfo
from app.schemas.settings import (
    OrganizationSettingsUpdateRequest,
    ProfileSettingsResponse,
    ProfileSettingsUpdateRequest,
    TeamListResponse,
    TeamMemberDeleteResponse,
    TeamMemberResponse,
    TeamMemberUpdateRequest,
)


class SettingsService:
    """Handles profile, organization, and team membership management."""

    def __init__(self, supabase: SupabaseClient, audit: AuditService) -> None:
        self.supabase = supabase
        self.audit = audit

    async def update_profile(
        self,
        current_user: CurrentUser,
        payload: ProfileSettingsUpdateRequest,
    ) -> ProfileSettingsResponse:
        updates = payload.model_dump(exclude_unset=True)
        if not updates:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No profile fields provided to update",
            )

        use_service_role = not bool(current_user.access_token)
        updated_rows = await self.supabase.update(
            TableName.PROFILES.value,
            filters={"id": f"eq.{current_user.user_id}"},
            payload=updates,
            returning=True,
            use_service_role=use_service_role,
            access_token=current_user.access_token or None,
        )
        if not updated_rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User profile not found",
            )

        row = updated_rows[0]
        await self.audit.record_safe(
            organization_id=current_user.organization_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="profile.updated",
            entity_type="profile",
            entity_id=current_user.user_id,
            details={"updated_fields": sorted(updates.keys())},
        )
        return ProfileSettingsResponse.model_validate(row)

    async def update_organization(
        self,
        current_user: CurrentUser,
        payload: OrganizationSettingsUpdateRequest,
    ) -> OrganizationInfo:
        updates = payload.model_dump(exclude_unset=True)
        if not updates:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No organization fields provided to update",
            )

        use_service_role = not bool(current_user.access_token)
        updated_rows = await self.supabase.update(
            TableName.ORGANIZATIONS.value,
            filters={"id": f"eq.{current_user.organization_id}"},
            payload=updates,
            returning=True,
            use_service_role=use_service_role,
            access_token=current_user.access_token or None,
        )
        if not updated_rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Organization not found",
            )

        row = updated_rows[0]
        await self.audit.record_safe(
            organization_id=current_user.organization_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="organization.updated",
            entity_type="organization",
            entity_id=current_user.organization_id,
            details={"updated_fields": sorted(updates.keys()), **updates},
        )
        return OrganizationInfo.model_validate(row)

    async def list_team(self, current_user: CurrentUser) -> TeamListResponse:
        use_service_role = not bool(current_user.access_token)
        token = current_user.access_token or None

        member_rows = await self.supabase.select(
            TableName.ORGANIZATION_MEMBERS.value,
            select="id,organization_id,user_id,role,status,created_at,updated_at",
            filters={
                "organization_id": f"eq.{current_user.organization_id}",
                "status": "in.(active,invited)",
            },
            order="created_at.asc",
            use_service_role=use_service_role,
            access_token=token,
        )

        profile_map = await self._fetch_profiles_map(
            [str(row["user_id"]) for row in member_rows if row.get("user_id")],
            use_service_role=use_service_role,
            access_token=token,
        )

        members = [
            self._merge_member_profile(row, profile_map.get(str(row.get("user_id")), {}))
            for row in member_rows
        ]
        return TeamListResponse(
            organization_id=current_user.organization_id,  # type: ignore[arg-type]
            members=members,
            total=len(members),
        )

    async def update_team_member(
        self,
        current_user: CurrentUser,
        member_id: UUID,
        payload: TeamMemberUpdateRequest,
    ) -> TeamMemberResponse:
        updates = payload.model_dump(exclude_unset=True)
        if not updates:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No team member fields provided to update",
            )

        target = await self._get_member_for_org_mutation(current_user, member_id)
        target_role = str(target.get("role") or "")
        target_status = str(target.get("status") or "")
        new_role = updates.get("role")
        new_status = updates.get("status")

        if new_role == MemberRole.OWNER.value and current_user.role != MemberRole.OWNER.value:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only organization owners can assign the owner role",
            )
        if target_role == MemberRole.OWNER.value and current_user.role != MemberRole.OWNER.value:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only organization owners can modify an owner membership",
            )

        is_active_owner = (
            target_role == MemberRole.OWNER.value and target_status == MemberStatus.ACTIVE.value
        )
        loses_active_owner = (
            (new_role is not None and new_role != MemberRole.OWNER.value)
            or (new_status is not None and new_status != MemberStatus.ACTIVE.value)
        )
        if is_active_owner and loses_active_owner:
            await self._ensure_not_last_active_owner(
                current_user.organization_id,  # type: ignore[arg-type]
                detail="Cannot demote or suspend the last active organization owner",
            )

        updated_rows = await self.supabase.update(
            TableName.ORGANIZATION_MEMBERS.value,
            filters={
                "id": f"eq.{member_id}",
                "organization_id": f"eq.{current_user.organization_id}",
            },
            payload=updates,
            returning=True,
            use_service_role=True,
        )
        if not updated_rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Team member not found",
            )

        updated = updated_rows[0]
        profile_map = await self._fetch_profiles_map(
            [str(updated["user_id"])] if updated.get("user_id") else [],
            use_service_role=True,
            access_token=None,
        )

        await self.audit.record_safe(
            organization_id=current_user.organization_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="team_member.updated",
            entity_type="organization_member",
            entity_id=member_id,
            details={
                "target_user_id": str(target.get("user_id")),
                "previous_role": target_role,
                "previous_status": target_status,
                **updates,
            },
        )
        return self._merge_member_profile(
            updated,
            profile_map.get(str(updated.get("user_id")), {}),
        )

    async def delete_team_member(
        self,
        current_user: CurrentUser,
        member_id: UUID,
    ) -> TeamMemberDeleteResponse:
        target = await self._get_member_for_org_mutation(current_user, member_id)
        target_role = str(target.get("role") or "")
        target_status = str(target.get("status") or "")

        if target_role == MemberRole.OWNER.value and current_user.role != MemberRole.OWNER.value:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only organization owners can remove an owner membership",
            )

        if target_role == MemberRole.OWNER.value and target_status == MemberStatus.ACTIVE.value:
            await self._ensure_not_last_active_owner(
                current_user.organization_id,  # type: ignore[arg-type]
                detail="Cannot remove the last active organization owner",
            )

        deleted_rows = await self.supabase.delete(
            TableName.ORGANIZATION_MEMBERS.value,
            filters={
                "id": f"eq.{member_id}",
                "organization_id": f"eq.{current_user.organization_id}",
            },
            returning=True,
            use_service_role=True,
        )
        if not deleted_rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Team member not found",
            )

        await self.audit.record_safe(
            organization_id=current_user.organization_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="team_member.removed",
            entity_type="organization_member",
            entity_id=member_id,
            details={
                "target_user_id": str(target.get("user_id")),
                "removed_role": target_role,
                "removed_status": target_status,
            },
        )
        return TeamMemberDeleteResponse(
            deleted=True,
            member_id=member_id,
            organization_id=current_user.organization_id,  # type: ignore[arg-type]
        )

    async def _get_member_for_org_mutation(
        self,
        current_user: CurrentUser,
        member_id: UUID,
    ) -> dict:
        rows = await self.supabase.select(
            TableName.ORGANIZATION_MEMBERS.value,
            select="id,organization_id,user_id,role,status,created_at,updated_at",
            filters={"id": f"eq.{member_id}"},
            limit=1,
            use_service_role=True,
        )
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Team member not found",
            )
        target = rows[0]
        ensure_organization_access(current_user, target["organization_id"])
        return target

    async def _ensure_not_last_active_owner(
        self,
        organization_id: UUID,
        *,
        detail: str,
    ) -> None:
        active_owners = await self.supabase.select(
            TableName.ORGANIZATION_MEMBERS.value,
            select="id",
            filters={
                "organization_id": f"eq.{organization_id}",
                "role": f"eq.{MemberRole.OWNER.value}",
                "status": f"eq.{MemberStatus.ACTIVE.value}",
            },
            use_service_role=True,
        )
        if len(active_owners) <= 1:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)

    async def _fetch_profiles_map(
        self,
        user_ids: list[str],
        *,
        use_service_role: bool,
        access_token: str | None,
    ) -> dict[str, dict]:
        unique_ids = sorted(set(user_ids))
        if not unique_ids:
            return {}
        rows = await self.supabase.select(
            TableName.PROFILES.value,
            select="id,email,full_name,role_in_organization",
            filters={"id": f"in.({','.join(unique_ids)})"},
            use_service_role=use_service_role,
            access_token=access_token,
        )
        return {str(row["id"]): row for row in rows if row.get("id")}

    @staticmethod
    def _merge_member_profile(member_row: dict, profile_row: dict) -> TeamMemberResponse:
        return TeamMemberResponse(
            id=UUID(str(member_row["id"])),
            organization_id=UUID(str(member_row["organization_id"])),
            user_id=UUID(str(member_row["user_id"])),
            email=profile_row.get("email"),
            full_name=profile_row.get("full_name"),
            role_in_organization=profile_row.get("role_in_organization"),
            role=str(member_row["role"]),
            status=str(member_row["status"]),
            created_at=member_row.get("created_at"),
            updated_at=member_row.get("updated_at"),
        )
