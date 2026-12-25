"""Base LangGraph/Gemini agent workflow contract and safety guardrails."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field

from app.core.security import PromptInjectionScanResult, sanitize_untrusted_resume_text

PROTECTED_ATTRIBUTES_BLOCKLIST: frozenset[str] = frozenset(
    {
        "age",
        "birth_date",
        "date_of_birth",
        "gender",
        "sex",
        "race",
        "ethnicity",
        "religion",
        "nationality",
        "national_origin",
        "marital_status",
        "disability",
        "sexual_orientation",
        "political_affiliation",
    }
)


def contains_protected_attribute_keys(payload: dict[str, Any]) -> list[str]:
    """Return any forbidden protected-attribute keys present in a scoring/profile payload."""
    found: list[str] = []
    for key in payload:
        normalized = str(key).strip().lower()
        if normalized in PROTECTED_ATTRIBUTES_BLOCKLIST:
            found.append(normalized)
    return sorted(found)


class AgentRunContext(BaseModel):
    """Execution context passed to every agent workflow."""

    organization_id: UUID
    user_id: UUID
    request_id: str
    workflow_name: str
    model_name: str


class AgentStepResult(BaseModel):
    """Structured result from an agent workflow run."""

    status: str = "completed"
    output_summary: str
    structured_output: dict[str, Any] = Field(default_factory=dict)
    citations: list[dict[str, Any]] = Field(default_factory=list)
    limitations: str | None = None
    requires_approval: bool = False
    approval_request_id: UUID | None = None
    latency_ms: int | None = None
    token_usage: dict[str, Any] = Field(default_factory=dict)


class BaseAgentWorkflow(ABC):
    """Abstract contract for HirePilot AI LangGraph/Gemini workflows."""

    workflow_name: str = "base_workflow"

    def sandbox_untrusted_text(self, raw_text: str) -> PromptInjectionScanResult:
        """Sanitize and wrap untrusted external text before LLM consumption."""
        return sanitize_untrusted_resume_text(raw_text)

    def assert_no_protected_attributes(self, payload: dict[str, Any]) -> None:
        """Prevent protected/sensitive attributes from entering scoring or ranking inputs."""
        forbidden = contains_protected_attribute_keys(payload)
        if forbidden:
            raise ValueError(
                f"Protected attributes are prohibited in candidate evaluation: {', '.join(forbidden)}"
            )

    @abstractmethod
    async def run(self, context: AgentRunContext, inputs: dict[str, Any]) -> AgentStepResult:
        """Execute the workflow for a single organization-scoped request."""
