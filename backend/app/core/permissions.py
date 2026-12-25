"""Canonical RBAC permission matrix and FastAPI permission dependencies."""

from __future__ import annotations

from enum import Enum
from typing import Callable

from fastapi import Depends, HTTPException, status

from app.core.security import CurrentUser, get_current_user
from app.models.entities import MemberRole


class Resource(str, Enum):
    """Protected application resource modules."""

    CANDIDATES = "candidates"
    JOBS = "jobs"
    SETTINGS = "settings"
    APPROVALS = "approvals"
    EVALUATIONS = "evaluations"
    TEAM = "team"


class Action(str, Enum):
    """Canonical permission actions across resources."""

    READ = "read"
    WRITE = "write"
    DELETE = "delete"
    REVIEW = "review"
    BILLING = "billing"
    TRANSFER_OWNERSHIP = "transfer_ownership"
    MANAGE_OWNERS = "manage_owners"


class Permission(str, Enum):
    """Named permission tuples formatted as '<resource>:<action>'."""

    CANDIDATES_READ = "candidates:read"
    CANDIDATES_WRITE = "candidates:write"
    CANDIDATES_DELETE = "candidates:delete"
    JOBS_READ = "jobs:read"
    JOBS_WRITE = "jobs:write"
    JOBS_DELETE = "jobs:delete"
    SETTINGS_READ = "settings:read"
    SETTINGS_WRITE = "settings:write"
    SETTINGS_BILLING = "settings:billing"
    SETTINGS_TRANSFER_OWNERSHIP = "settings:transfer_ownership"
    APPROVALS_READ = "approvals:read"
    APPROVALS_WRITE = "approvals:write"
    APPROVALS_REVIEW = "approvals:review"
    EVALUATIONS_READ = "evaluations:read"
    EVALUATIONS_WRITE = "evaluations:write"
    TEAM_READ = "team:read"
    TEAM_WRITE = "team:write"
    TEAM_DELETE = "team:delete"
    TEAM_MANAGE_OWNERS = "team:manage_owners"


ROLE_PERMISSION_MATRIX: dict[str, dict[str, tuple[str, ...]]] = {
    MemberRole.OWNER.value: {
        Resource.CANDIDATES.value: (Action.READ.value, Action.WRITE.value, Action.DELETE.value),
        Resource.JOBS.value: (Action.READ.value, Action.WRITE.value, Action.DELETE.value),
        Resource.SETTINGS.value: (
            Action.READ.value,
            Action.WRITE.value,
            Action.BILLING.value,
            Action.TRANSFER_OWNERSHIP.value,
        ),
        Resource.APPROVALS.value: (Action.READ.value, Action.WRITE.value, Action.REVIEW.value),
        Resource.EVALUATIONS.value: (Action.READ.value, Action.WRITE.value),
        Resource.TEAM.value: (
            Action.READ.value,
            Action.WRITE.value,
            Action.DELETE.value,
            Action.MANAGE_OWNERS.value,
        ),
    },
    MemberRole.ADMIN.value: {
        Resource.CANDIDATES.value: (Action.READ.value, Action.WRITE.value, Action.DELETE.value),
        Resource.JOBS.value: (Action.READ.value, Action.WRITE.value, Action.DELETE.value),
        Resource.SETTINGS.value: (Action.READ.value, Action.WRITE.value),
        Resource.APPROVALS.value: (Action.READ.value, Action.WRITE.value, Action.REVIEW.value),
        Resource.EVALUATIONS.value: (Action.READ.value, Action.WRITE.value),
        Resource.TEAM.value: (Action.READ.value, Action.WRITE.value, Action.DELETE.value),
    },
    MemberRole.RECRUITER.value: {
        Resource.CANDIDATES.value: (Action.READ.value, Action.WRITE.value, Action.DELETE.value),
        Resource.JOBS.value: (Action.READ.value, Action.WRITE.value),
        Resource.SETTINGS.value: (Action.READ.value,),
        Resource.APPROVALS.value: (Action.READ.value, Action.WRITE.value, Action.REVIEW.value),
        Resource.EVALUATIONS.value: (Action.READ.value,),
        Resource.TEAM.value: (Action.READ.value,),
    },
    MemberRole.HIRING_MANAGER.value: {
        Resource.CANDIDATES.value: (Action.READ.value, Action.WRITE.value),
        Resource.JOBS.value: (Action.READ.value,),
        Resource.SETTINGS.value: (Action.READ.value,),
        Resource.APPROVALS.value: (Action.READ.value, Action.REVIEW.value),
        Resource.EVALUATIONS.value: (Action.READ.value,),
        Resource.TEAM.value: (Action.READ.value,),
    },
    MemberRole.VIEWER.value: {
        Resource.CANDIDATES.value: (Action.READ.value,),
        Resource.JOBS.value: (Action.READ.value,),
        Resource.SETTINGS.value: (Action.READ.value,),
        Resource.APPROVALS.value: (Action.READ.value,),
        Resource.EVALUATIONS.value: (Action.READ.value,),
        Resource.TEAM.value: (Action.READ.value,),
    },
}


def get_role_permissions(role: str | None) -> dict[str, list[str]]:
    """Return a mutable copy of resource->actions capabilities for the given role."""
    if not role:
        return {}
    matrix = ROLE_PERMISSION_MATRIX.get(role)
    if matrix is None:
        return {}
    return {resource: list(actions) for resource, actions in matrix.items()}


def has_permission(role: str | None, resource: str, action: str) -> bool:
    """Return True when the role holds the requested resource action permission."""
    if not role:
        return False
    matrix = ROLE_PERMISSION_MATRIX.get(role)
    if matrix is None:
        return False
    return action in matrix.get(resource, ())


def _parse_permission_args(
    resource_or_permission: Permission | Resource | str,
    action: Action | str | None,
) -> tuple[str, str]:
    if isinstance(resource_or_permission, Permission):
        res, act = resource_or_permission.value.split(":", maxsplit=1)
        return res, act
    if isinstance(resource_or_permission, str) and ":" in resource_or_permission and action is None:
        res, act = resource_or_permission.split(":", maxsplit=1)
        return res, act
    res = resource_or_permission.value if isinstance(resource_or_permission, Resource) else str(resource_or_permission)
    if action is None:
        raise ValueError("action must be provided when resource is not a Permission string")
    act = action.value if isinstance(action, Action) else str(action)
    return res, act


def require_permission(
    resource_or_permission: Permission | Resource | str,
    action: Action | str | None = None,
) -> Callable[..., CurrentUser]:
    """FastAPI dependency enforcing RBAC resource/action access for the active user."""
    resolved_resource, resolved_action = _parse_permission_args(resource_or_permission, action)
    if resolved_resource not in {r.value for r in Resource}:
        raise ValueError(f"Unsupported permission resource: {resolved_resource}")
    if resolved_action not in {a.value for a in Action}:
        raise ValueError(f"Unsupported permission action: {resolved_action}")

    async def _permission_dependency(
        current_user: CurrentUser = Depends(get_current_user),
    ) -> CurrentUser:
        if not has_permission(current_user.role, resolved_resource, resolved_action):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions for this action",
            )
        return current_user

    return _permission_dependency
