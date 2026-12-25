"""Controlled, tenant- and user-scoped DB-backed memory for the recruitment agent."""

from __future__ import annotations

import re
from typing import Any
from uuid import UUID

from app.agents.base import PROTECTED_ATTRIBUTES_BLOCKLIST
from app.core.security import strip_prompt_delimiters
from app.core.supabase import SupabaseClient

CONVERSATIONS_TABLE = "assistant_conversations"
MESSAGES_TABLE = "assistant_messages"

DEFAULT_MAX_MESSAGES = 10
DEFAULT_MAX_MESSAGE_CHARS = 1200

_SECRET_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"AIza[0-9A-Za-z\-_]{20,}"),
    re.compile(r"sk-[0-9A-Za-z\-_]{16,}"),
    re.compile(r"eyJ[0-9A-Za-z\-_]{10,}\.[0-9A-Za-z\-_]{10,}\.[0-9A-Za-z\-_]{10,}"),
    re.compile(r"(?i)(api[_-]?key|secret|password|bearer|access[_-]?token)\s*[:=]\s*['\"]?[^\s'\"]{8,}"),
)

_PROTECTED_ATTR_LINE_RE = re.compile(
    r"(?i)\b("
    + "|".join(re.escape(k.replace("_", "[ _]")) for k in sorted(PROTECTED_ATTRIBUTES_BLOCKLIST))
    + r")\s*[:=]\s*[^\n,;]{1,80}"
)

_RAW_RESUME_DUMP_RE = re.compile(
    r"(?is)<untrusted_resume_(?:content|evidence)>.*?</untrusted_resume_(?:content|evidence)>"
)


def sanitize_memory_text(text: str, *, max_chars: int = DEFAULT_MAX_MESSAGE_CHARS) -> str:
    """Strip prompt delimiters, raw resume dumps, API keys/JWTs, and protected-attribute pairs."""
    if not text:
        return ""
    cleaned = _RAW_RESUME_DUMP_RE.sub("[resume excerpt omitted from memory]", text)
    cleaned = strip_prompt_delimiters(cleaned)
    for pattern in _SECRET_PATTERNS:
        cleaned = pattern.sub("[redacted-secret]", cleaned)
    cleaned = _PROTECTED_ATTR_LINE_RE.sub("[redacted-attribute]", cleaned)
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned).strip()
    if len(cleaned) > max_chars:
        cleaned = cleaned[:max_chars].rstrip() + "..."
    return cleaned


def _sanitize_memory_metadata(raw: Any) -> dict[str, Any]:
    """Keep only safe structured metadata keys without protected attributes, secrets, or dumps."""
    if not isinstance(raw, dict):
        return {}
    allowed_keys = {
        "intent",
        "candidate_id",
        "job_id",
        "resume_id",
        "skills",
        "evidence_status",
        "error_code",
        "approval_request_ids",
        "candidate_ids",
        "tool_names",
    }
    safe: dict[str, Any] = {}
    for key, value in raw.items():
        norm = str(key).strip().lower()
        if norm in PROTECTED_ATTRIBUTES_BLOCKLIST or norm not in allowed_keys:
            continue
        if isinstance(value, str):
            safe[norm] = sanitize_memory_text(value, max_chars=200)
        elif isinstance(value, list):
            safe[norm] = [
                sanitize_memory_text(str(item), max_chars=100)
                for item in value[:20]
                if item is not None
            ]
        elif value is None or isinstance(value, (int, float, bool)):
            safe[norm] = value
    return safe


class ControlledAgentMemory:
    """DB-backed short-term memory strictly scoped by organization_id AND user_id."""

    def __init__(
        self,
        supabase: SupabaseClient,
        *,
        max_messages: int = DEFAULT_MAX_MESSAGES,
        max_message_chars: int = DEFAULT_MAX_MESSAGE_CHARS,
    ) -> None:
        self.supabase = supabase
        self.max_messages = max(1, min(max_messages, 20))
        self.max_message_chars = max(100, min(max_message_chars, 4000))

    async def verify_conversation_ownership(
        self,
        *,
        organization_id: UUID,
        user_id: UUID,
        conversation_id: UUID,
    ) -> dict[str, Any] | None:
        """Return conversation row only when it belongs to BOTH organization_id and user_id."""
        rows = await self.supabase.select(
            CONVERSATIONS_TABLE,
            select="id,organization_id,user_id,title,context_candidate_id,context_job_id,created_at,updated_at",
            filters={
                "id": f"eq.{conversation_id}",
                "organization_id": f"eq.{organization_id}",
                "user_id": f"eq.{user_id}",
            },
            limit=1,
            use_service_role=True,
        )
        return rows[0] if rows else None

    async def load_recent_messages(
        self,
        *,
        organization_id: UUID,
        user_id: UUID,
        conversation_id: UUID,
    ) -> list[dict[str, str]]:
        """Load the bounded, sanitized recent message window for an owned conversation."""
        convo = await self.verify_conversation_ownership(
            organization_id=organization_id,
            user_id=user_id,
            conversation_id=conversation_id,
        )
        if convo is None:
            return []

        rows = await self.supabase.select(
            MESSAGES_TABLE,
            select="id,role,content,metadata,created_at",
            filters={
                "organization_id": f"eq.{organization_id}",
                "conversation_id": f"eq.{conversation_id}",
            },
            order="created_at.desc",
            limit=self.max_messages,
            use_service_role=True,
        )
        # Reverse descending page back into chronological order.
        ordered = list(reversed(rows[: self.max_messages]))
        history: list[dict[str, str]] = []
        for row in ordered:
            role = str(row.get("role") or "").strip().lower()
            if role not in {"user", "assistant"}:
                continue
            content = sanitize_memory_text(
                str(row.get("content") or ""),
                max_chars=self.max_message_chars,
            )
            if content:
                history.append({"role": role, "content": content})
        return history

    def prepare_message_payload(
        self,
        *,
        organization_id: UUID,
        conversation_id: UUID,
        role: str,
        content: str,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Build a sanitized message payload safe to persist into assistant_messages."""
        return {
            "organization_id": str(organization_id),
            "conversation_id": str(conversation_id),
            "role": role,
            "content": sanitize_memory_text(content, max_chars=4000),
            "metadata": _sanitize_memory_metadata(metadata),
        }
