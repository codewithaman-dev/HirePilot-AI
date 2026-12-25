"""Controlled tool registry enforcing backend-only human-in-the-loop approval gates."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

ToolHandler = Callable[[dict[str, Any]], Awaitable[dict[str, Any]]]


class ToolDefinition(BaseModel):
    """Metadata describing a registered agent tool."""

    name: str
    description: str
    requires_approval: bool = False
    allowed_roles: tuple[str, ...] = ("admin", "recruiter", "hiring_manager")


class ToolExecutionResult(BaseModel):
    """Outcome of invoking a registered tool through the controlled registry."""

    tool_name: str
    status: Literal["completed", "awaiting_approval", "blocked", "failed"]
    requires_approval: bool = False
    approval_request_id: UUID | None = None
    output: dict[str, Any] = Field(default_factory=dict)
    error: str | None = None


class ControlledToolRegistry:
    """Registry that gates sensitive tools behind explicit backend approval checks."""

    def __init__(self) -> None:
        self._tools: dict[str, tuple[ToolDefinition, ToolHandler]] = {}

    def register(self, definition: ToolDefinition, handler: ToolHandler) -> None:
        self._tools[definition.name] = (definition, handler)

    def list_tools(self) -> list[ToolDefinition]:
        return [definition for definition, _ in self._tools.values()]

    async def invoke(
        self,
        *,
        tool_name: str,
        tool_input: dict[str, Any],
        actor_role: str,
        approved: bool = False,
        approval_request_id: UUID | None = None,
    ) -> ToolExecutionResult:
        entry = self._tools.get(tool_name)
        if entry is None:
            return ToolExecutionResult(
                tool_name=tool_name,
                status="failed",
                error=f"Tool '{tool_name}' is not registered",
            )

        definition, handler = entry
        if actor_role not in definition.allowed_roles:
            return ToolExecutionResult(
                tool_name=tool_name,
                status="blocked",
                requires_approval=definition.requires_approval,
                error="Actor role is not permitted to invoke this tool",
            )

        if definition.requires_approval and not approved:
            return ToolExecutionResult(
                tool_name=tool_name,
                status="awaiting_approval",
                requires_approval=True,
                approval_request_id=approval_request_id,
                output={"message": "Human approval required before executing this action"},
            )

        output = await handler(tool_input)
        return ToolExecutionResult(
            tool_name=tool_name,
            status="completed",
            requires_approval=definition.requires_approval,
            approval_request_id=approval_request_id,
            output=output,
        )
