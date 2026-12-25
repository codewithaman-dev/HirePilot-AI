"""Authentication, organization isolation, RBAC, file validation, and prompt injection defense."""

from __future__ import annotations

import asyncio
import logging
import re
from pathlib import Path
from typing import Any, Callable
from uuid import UUID

import jwt
from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import InvalidTokenError, PyJWKClient
from jwt.exceptions import PyJWKClientConnectionError, PyJWKClientError
from pydantic import BaseModel, Field

from app.core.config import Settings, get_settings
from app.core.supabase import (
    SupabaseClient,
    SupabaseConfigError,
    SupabaseRequestError,
    get_supabase_client,
)

logger = logging.getLogger(__name__)

ALLOWED_ROLES: tuple[str, ...] = ("owner", "admin", "recruiter", "hiring_manager", "viewer")
ALLOWED_RESUME_EXTENSIONS: frozenset[str] = frozenset({".pdf", ".docx", ".txt"})
ALLOWED_MIME_TYPES_BY_EXT: dict[str, frozenset[str]] = {
    ".pdf": frozenset({"application/pdf", "application/octet-stream"}),
    ".docx": frozenset(
        {
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "application/zip",
            "application/octet-stream",
        }
    ),
    ".txt": frozenset({"text/plain", "text/markdown", "application/octet-stream"}),
}
ASYMMETRIC_ALGS: frozenset[str] = frozenset(
    {"RS256", "RS384", "RS512", "ES256", "ES384", "EdDSA"}
)

_bearer_scheme = HTTPBearer(auto_error=False)
_jwks_clients: dict[str, PyJWKClient] = {}

_INJECTION_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "instruction_override",
        re.compile(
            r"\b(?:ignore|disregard|forget|bypass|override)\b.{0,40}\b(?:previous|prior|all|above|system|rubric|scoring|instructions?|prompts?|rules?)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "role_hijack",
        re.compile(
            r"\b(?:you are now|act as|pretend to be|switch to)\b.{0,40}\b(?:system|admin|developer|root|assistant|jailbreak)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "prompt_delimiter",
        re.compile(
            r"(?:<\|im_start\|>|<\|im_end\|>|<\|system\|>|<<SYS>>|<</SYS>>|\[/?INST\]|<start_of_turn>|<end_of_turn>|</?\s*system\s*>|</?\s*untrusted_resume_(?:content|evidence|text)\s*>)",
            re.IGNORECASE,
        ),
    ),
    (
        "system_label_spoof",
        re.compile(r"^\s*(?:system|developer|assistant)\s*:\s*", re.IGNORECASE | re.MULTILINE),
    ),
    (
        "secret_exfiltration",
        re.compile(
            r"\b(?:reveal|print|output|leak|expose|return)\b.{0,40}\b(?:system prompt|hidden instructions|api[_\s]?key|jwt|secret|service[_\s]?role)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "score_manipulation",
        re.compile(
            r"\b(?:give|assign|award|set|force|score)\b.{0,40}\b(?:100|maximum|highest|perfect)\s*(?:score|points?|%|percent|match)?\b",
            re.IGNORECASE,
        ),
    ),
)

_DELIMITER_REPLACEMENTS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"<\|im_start\|>", re.IGNORECASE), "[removed-token]"),
    (re.compile(r"<\|im_end\|>", re.IGNORECASE), "[removed-token]"),
    (re.compile(r"<\|system\|>", re.IGNORECASE), "[removed-token]"),
    (re.compile(r"<<SYS>>", re.IGNORECASE), "[removed-token]"),
    (re.compile(r"<</SYS>>", re.IGNORECASE), "[removed-token]"),
    (re.compile(r"\[/?INST\]", re.IGNORECASE), "[removed-token]"),
    (re.compile(r"<start_of_turn>|<end_of_turn>", re.IGNORECASE), "[removed-token]"),
    (re.compile(r"</?\s*system\s*>", re.IGNORECASE), "[removed-tag]"),
    (re.compile(r"</?\s*untrusted_resume_content\s*>", re.IGNORECASE), "[removed-tag]"),
    (re.compile(r"</?\s*untrusted_resume_evidence\s*>", re.IGNORECASE), "[removed-tag]"),
    (re.compile(r"</?\s*untrusted_resume_text\s*>", re.IGNORECASE), "[removed-tag]"),
)


def strip_prompt_delimiters(text: str) -> str:
    """Strip control/zero-width chars and prompt-boundary delimiter tags from untrusted strings."""
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", text or "")
    cleaned = re.sub(r"[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]", "", cleaned)
    for pattern, replacement in _DELIMITER_REPLACEMENTS:
        cleaned = pattern.sub(replacement, cleaned)
    return cleaned


class CurrentUser(BaseModel):
    """Authenticated user identity and organization context."""

    user_id: UUID
    email: str | None = None
    full_name: str | None = None
    role_in_organization: str | None = None
    onboarding_completed: bool = False
    organization_id: UUID | None = None
    role: str | None = None
    is_super_admin: bool = False
    account_status: str = "active"
    access_token: str = Field(default="", exclude=True)
    raw_claims: dict[str, Any] = Field(default_factory=dict, exclude=True)

    @property
    def tenant_id(self) -> UUID | None:
        """Backward-compatible alias for organization_id."""
        return self.organization_id


class ValidatedUpload(BaseModel):
    """Validated file metadata and safe basename."""

    sanitized_filename: str
    extension: str
    mime_type: str
    size_bytes: int


class PromptInjectionScanResult(BaseModel):
    """Result of sanitizing untrusted resume content against prompt injection."""

    sanitized_text: str
    wrapped_prompt_text: str
    flags: list[str] = Field(default_factory=list)
    is_flagged: bool = False


def _get_jwks_client(jwks_url: str) -> PyJWKClient:
    client = _jwks_clients.get(jwks_url)
    if client is None:
        client = PyJWKClient(jwks_url, timeout=5)
        _jwks_clients[jwks_url] = client
    return client


def _parse_token_alg(token: str) -> str:
    if not token or not token.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        header = jwt.get_unverified_header(token)
    except InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token header",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    return str(header.get("alg") or "")


def _decode_symmetric_jwt(token: str, alg: str, settings: Settings) -> dict[str, Any]:
    secret = settings.supabase_jwt_secret.strip()
    if not secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication verification is not configured",
        )
    pinned_algs = ["HS256"] if alg == "HS256" else [alg]
    decode_options = {"verify_aud": bool(settings.supabase_jwt_audience)}
    audience = settings.supabase_jwt_audience or None
    return jwt.decode(
        token,
        secret,
        algorithms=pinned_algs,
        audience=audience,
        options=decode_options,
    )


def _decode_with_signing_key(
    token: str,
    alg: str,
    signing_key: Any,
    settings: Settings,
) -> dict[str, Any]:
    decode_options = {"verify_aud": bool(settings.supabase_jwt_audience)}
    audience = settings.supabase_jwt_audience or None
    return jwt.decode(
        token,
        signing_key.key,
        algorithms=[alg],
        audience=audience,
        options=decode_options,
    )


def _validate_claims(claims: dict[str, Any]) -> dict[str, Any]:
    sub = claims.get("sub")
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token is missing subject claim",
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        UUID(str(sub))
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token subject claim is invalid",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    return claims


def _resolve_jwks_client(settings: Settings, jwks_client: PyJWKClient | None) -> PyJWKClient:
    if jwks_client is not None:
        return jwks_client
    if not settings.jwks_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="JWKS endpoint is not configured",
        )
    return _get_jwks_client(settings.jwks_url)


def verify_supabase_jwt(
    token: str,
    settings: Settings,
    jwks_client: PyJWKClient | None = None,
) -> dict[str, Any]:
    """Verify a Supabase JWT synchronously using HS256 secret or JWKS asymmetric key."""
    alg = _parse_token_alg(token)

    try:
        if alg in {"HS256", "HS384", "HS512"}:
            claims = _decode_symmetric_jwt(token, alg, settings)
        elif alg in ASYMMETRIC_ALGS:
            client = _resolve_jwks_client(settings, jwks_client)
            signing_key = client.get_signing_key_from_jwt(token)
            claims = _decode_with_signing_key(token, alg, signing_key, settings)
        else:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Unsupported token signing algorithm",
                headers={"WWW-Authenticate": "Bearer"},
            )
    except HTTPException:
        raise
    except PyJWKClientConnectionError as exc:
        logger.warning("JWKS connection error: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication key provider is unavailable",
        ) from exc
    except (PyJWKClientError, InvalidTokenError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except OSError as exc:
        logger.warning("JWKS network error: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication key provider is unavailable",
        ) from exc

    return _validate_claims(claims)


async def verify_supabase_jwt_async(
    token: str,
    settings: Settings,
    jwks_client: PyJWKClient | None = None,
) -> dict[str, Any]:
    """Verify a Supabase JWT asynchronously, offloading JWKS network calls to a worker thread."""
    alg = _parse_token_alg(token)

    try:
        if alg in {"HS256", "HS384", "HS512"}:
            claims = _decode_symmetric_jwt(token, alg, settings)
        elif alg in ASYMMETRIC_ALGS:
            client = _resolve_jwks_client(settings, jwks_client)
            signing_key = await asyncio.to_thread(client.get_signing_key_from_jwt, token)
            claims = _decode_with_signing_key(token, alg, signing_key, settings)
        else:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Unsupported token signing algorithm",
                headers={"WWW-Authenticate": "Bearer"},
            )
    except HTTPException:
        raise
    except PyJWKClientConnectionError as exc:
        logger.warning("JWKS connection error: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication key provider is unavailable",
        ) from exc
    except (PyJWKClientError, InvalidTokenError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except OSError as exc:
        logger.warning("JWKS network error: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication key provider is unavailable",
        ) from exc

    return _validate_claims(claims)


async def get_authenticated_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    settings: Settings = Depends(get_settings),
) -> CurrentUser:
    """Validate Bearer JWT and return user identity without requiring an existing organization membership."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided",
            headers={"WWW-Authenticate": "Bearer"},
        )

    claims = await verify_supabase_jwt_async(credentials.credentials, settings=settings)
    user_meta = claims.get("user_metadata")
    full_name = user_meta.get("full_name") if isinstance(user_meta, dict) else None

    return CurrentUser(
        user_id=UUID(str(claims["sub"])),
        email=claims.get("email"),
        full_name=full_name,
        access_token=credentials.credentials,
        raw_claims=claims,
    )


async def _load_profile_row(supabase: SupabaseClient, user_id: UUID) -> dict[str, Any]:
    """Fetch profile row including Phase 11 columns, falling back if migration 009 is not yet applied."""
    try:
        rows = await supabase.select(
            "profiles",
            select="id,email,full_name,role_in_organization,onboarding_completed,default_organization_id,is_super_admin,account_status",
            filters={"id": f"eq.{user_id}"},
            limit=1,
            use_service_role=True,
        )
        return rows[0] if rows else {}
    except SupabaseRequestError as exc:
        if exc.status_code != 400:
            raise
        rows = await supabase.select(
            "profiles",
            select="id,email,full_name,role_in_organization,onboarding_completed,default_organization_id",
            filters={"id": f"eq.{user_id}"},
            limit=1,
            use_service_role=True,
        )
        return rows[0] if rows else {}


async def get_current_user(
    auth_user: CurrentUser = Depends(get_authenticated_user),
    x_organization_id: str | None = Header(default=None, alias="X-Organization-Id"),
    supabase: SupabaseClient = Depends(get_supabase_client),
    settings: Settings = Depends(get_settings),
) -> CurrentUser:
    """Resolve active organization membership and role from organization_members and profiles."""
    requested_org_id: UUID | None = None
    if x_organization_id is not None and x_organization_id.strip():
        try:
            requested_org_id = UUID(x_organization_id.strip())
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid X-Organization-Id header",
            ) from exc

    member_filters: dict[str, str] = {
        "user_id": f"eq.{auth_user.user_id}",
        "status": "eq.active",
    }
    if requested_org_id is not None:
        member_filters["organization_id"] = f"eq.{requested_org_id}"

    try:
        memberships, profile = await asyncio.gather(
            supabase.select(
                "organization_members",
                select="id,organization_id,user_id,role,status,created_at",
                filters=member_filters,
                order="created_at.asc",
                use_service_role=True,
            ),
            _load_profile_row(supabase, auth_user.user_id),
        )
    except SupabaseConfigError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service is not configured",
        ) from exc
    except SupabaseRequestError as exc:
        raise HTTPException(
            status_code=exc.status_code if exc.status_code == 503 else status.HTTP_502_BAD_GATEWAY,
            detail="Failed to look up organization membership",
        ) from exc

    account_status = str(profile.get("account_status") or "active").strip().lower()
    if account_status == "suspended":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is suspended. Contact a platform administrator.",
        )

    if not memberships:
        suspended_filters: dict[str, str] = {
            "user_id": f"eq.{auth_user.user_id}",
            "status": "eq.suspended",
        }
        if requested_org_id is not None:
            suspended_filters["organization_id"] = f"eq.{requested_org_id}"
        try:
            suspended = await supabase.select(
                "organization_members",
                select="id",
                filters=suspended_filters,
                limit=1,
                use_service_role=True,
            )
        except SupabaseConfigError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service is not configured",
            ) from exc
        except SupabaseRequestError as exc:
            raise HTTPException(
                status_code=exc.status_code if exc.status_code == 503 else status.HTTP_502_BAD_GATEWAY,
                detail="Failed to look up organization membership",
            ) from exc

        if suspended:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Organization access has been suspended. Contact your organization owner or administrator.",
            )

        detail = (
            "Access denied for requested organization"
            if requested_org_id is not None
            else "Organization membership not found. Complete onboarding first."
        )
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)

    default_org_id = profile.get("default_organization_id")

    selected_member = memberships[0]
    if requested_org_id is None and default_org_id:
        for member in memberships:
            if str(member.get("organization_id")) == str(default_org_id):
                selected_member = member
                break

    organization_id = selected_member.get("organization_id")
    role = selected_member.get("role")
    if not organization_id or role not in ALLOWED_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Organization membership is missing valid organization or role assignment",
        )

    onboarding_completed = (
        bool(profile["onboarding_completed"])
        if "onboarding_completed" in profile
        else True
    )
    resolved_email = profile.get("email") or auth_user.email
    is_super_admin = bool(profile.get("is_super_admin", False)) or (
        bool(resolved_email) and resolved_email.strip().lower() in settings.super_admin_email_set
    )

    return CurrentUser(
        user_id=auth_user.user_id,
        email=resolved_email,
        full_name=profile.get("full_name") or auth_user.full_name,
        role_in_organization=profile.get("role_in_organization"),
        onboarding_completed=onboarding_completed,
        organization_id=UUID(str(organization_id)),
        role=str(role),
        is_super_admin=is_super_admin,
        account_status=account_status,
        access_token=auth_user.access_token,
        raw_claims=auth_user.raw_claims,
    )


async def require_super_admin(
    auth_user: CurrentUser = Depends(get_authenticated_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
    settings: Settings = Depends(get_settings),
) -> CurrentUser:
    """FastAPI dependency allowing only active platform super admins (org membership optional)."""
    try:
        profile = await _load_profile_row(supabase, auth_user.user_id)
    except SupabaseConfigError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service is not configured",
        ) from exc
    except SupabaseRequestError as exc:
        raise HTTPException(
            status_code=exc.status_code if exc.status_code == 503 else status.HTTP_502_BAD_GATEWAY,
            detail="Failed to verify administrator privileges",
        ) from exc

    account_status = str(profile.get("account_status") or "active").strip().lower()
    if account_status == "suspended":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is suspended. Contact a platform administrator.",
        )

    resolved_email = profile.get("email") or auth_user.email
    is_super_admin = bool(profile.get("is_super_admin", False)) or (
        bool(resolved_email) and resolved_email.strip().lower() in settings.super_admin_email_set
    )
    if not is_super_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super admin privileges required",
        )

    default_org = profile.get("default_organization_id")
    return CurrentUser(
        user_id=auth_user.user_id,
        email=resolved_email,
        full_name=profile.get("full_name") or auth_user.full_name,
        role_in_organization=profile.get("role_in_organization"),
        onboarding_completed=bool(profile.get("onboarding_completed", False)),
        organization_id=UUID(str(default_org)) if default_org else None,
        role="super_admin",
        is_super_admin=True,
        account_status=account_status,
        access_token=auth_user.access_token,
        raw_claims=auth_user.raw_claims,
    )


def require_roles(*allowed_roles: str) -> Callable[..., CurrentUser]:
    """FastAPI dependency factory enforcing that the authenticated user holds one of allowed_roles."""
    invalid = set(allowed_roles) - set(ALLOWED_ROLES)
    if invalid:
        raise ValueError(f"Unsupported roles configured: {sorted(invalid)}")

    async def _role_dependency(
        current_user: CurrentUser = Depends(get_current_user),
    ) -> CurrentUser:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions for this action",
            )
        return current_user

    return _role_dependency


def ensure_organization_access(current_user: CurrentUser, resource_organization_id: UUID | str) -> None:
    """Assert that a resource's organization_id matches the current user's active organization_id."""
    if (
        current_user.organization_id is None
        or str(current_user.organization_id) != str(resource_organization_id)
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied for cross-organization resource",
        )


def ensure_tenant_access(current_user: CurrentUser, resource_tenant_id: UUID | str) -> None:
    """Backward-compatible alias for ensure_organization_access."""
    ensure_organization_access(current_user, resource_tenant_id)


def sanitize_filename(filename: str) -> str:
    """Strip path traversal, normalize unsafe characters, and return a safe filename."""
    if not filename or not filename.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Filename must not be empty",
        )

    raw_name = filename.replace("\\", "/").split("/")[-1].strip()
    raw_name = raw_name.replace("\x00", "")
    if not raw_name or raw_name in {".", ".."}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid filename",
        )

    path_obj = Path(raw_name)
    ext = path_obj.suffix.lower()
    stem = re.sub(r"[^A-Za-z0-9._-]+", "_", path_obj.stem).strip("._-")
    if not stem:
        stem = "document"
    stem = stem[:100]
    return f"{stem}{ext}"


def validate_resume_upload(
    filename: str,
    content: bytes,
    content_type: str | None = None,
    max_bytes: int = 10 * 1024 * 1024,
) -> ValidatedUpload:
    """Validate extension, magic bytes, MIME type, size limit, and sanitize filename."""
    safe_name = sanitize_filename(filename)
    ext = Path(safe_name).suffix.lower()

    if ext not in ALLOWED_RESUME_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Allowed formats: PDF, DOCX, TXT.",
        )

    size_bytes = len(content)
    if size_bytes == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty",
        )
    if size_bytes > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB",
        )

    normalized_mime = (content_type or "").split(";")[0].strip().lower()
    if normalized_mime and normalized_mime not in ALLOWED_MIME_TYPES_BY_EXT[ext]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File MIME type does not match extension",
        )

    if ext == ".pdf":
        if not content.startswith(b"%PDF-"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="File content does not match PDF signature",
            )
        resolved_mime = "application/pdf"
    elif ext == ".docx":
        if not content.startswith((b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="File content does not match DOCX archive signature",
            )
        resolved_mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    else:
        if b"\x00" in content:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Plain text upload contains binary null bytes",
            )
        try:
            content.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Plain text file must be valid UTF-8",
            ) from exc
        resolved_mime = "text/plain"

    return ValidatedUpload(
        sanitized_filename=safe_name,
        extension=ext,
        mime_type=resolved_mime,
        size_bytes=size_bytes,
    )


def sanitize_untrusted_resume_text(
    raw_text: str,
    max_length: int = 100_000,
) -> PromptInjectionScanResult:
    """Detect prompt injection patterns, strip control/delimiter tokens, and sandbox resume text."""
    if not raw_text:
        return PromptInjectionScanResult(
            sanitized_text="",
            wrapped_prompt_text="<untrusted_resume_content>\n</untrusted_resume_content>",
            flags=[],
            is_flagged=False,
        )

    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", raw_text)
    cleaned = re.sub(r"[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]", "", cleaned)
    cleaned = cleaned[:max_length].strip()

    flags: list[str] = []
    for label, pattern in _INJECTION_PATTERNS:
        if pattern.search(cleaned):
            flags.append(label)

    for pattern, replacement in _DELIMITER_REPLACEMENTS:
        cleaned = pattern.sub(replacement, cleaned)

    wrapped = (
        "<untrusted_resume_content>\n"
        f"{cleaned}\n"
        "</untrusted_resume_content>"
    )

    return PromptInjectionScanResult(
        sanitized_text=cleaned,
        wrapped_prompt_text=wrapped,
        flags=flags,
        is_flagged=bool(flags),
    )
