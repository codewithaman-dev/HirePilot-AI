"""Optional Sentry initialization, PII scrubbing, and honest Gemini cost estimation."""

from __future__ import annotations

import logging
import re
from typing import Any

from app.core.config import Settings

logger = logging.getLogger(__name__)

# Reference estimate rates (USD per 1M tokens) as of project setup; verify against provider billing.
MODEL_PRICING_PER_1M_TOKENS: dict[str, dict[str, float]] = {
    "gemini-3.5-flash-lite": {"input": 0.10, "output": 0.40},
    "gemini-2.5-flash-lite": {"input": 0.10, "output": 0.40},
    "gemini-2.5-flash": {"input": 0.30, "output": 2.50},
    "gemini-2.0-flash": {"input": 0.10, "output": 0.40},
    "gemini-1.5-flash": {"input": 0.075, "output": 0.30},
    "gemini-1.5-pro": {"input": 1.25, "output": 5.00},
    "gemini-embedding-001": {"input": 0.15, "output": 0.0},
}

_SCRUB_KEYS: frozenset[str] = frozenset(
    {
        "authorization",
        "cookie",
        "set-cookie",
        "api_key",
        "apikey",
        "x-api-key",
        "token",
        "access_token",
        "refresh_token",
        "password",
        "secret",
        "service_role_key",
    }
)
_EMAIL_RE = re.compile(r"([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*(@[A-Za-z0-9.-]+\.[A-Za-z]{2,})")
_sentry_initialized = False


def _scrub_value(value: Any, _depth: int = 0) -> Any:
    if _depth > 5:
        return "[truncated]"
    if isinstance(value, dict):
        cleaned: dict[str, Any] = {}
        for k, v in value.items():
            if str(k).strip().lower() in _SCRUB_KEYS:
                cleaned[k] = "[Filtered]"
            else:
                cleaned[k] = _scrub_value(v, _depth + 1)
        return cleaned
    if isinstance(value, list):
        return [_scrub_value(item, _depth + 1) for item in value[:50]]
    if isinstance(value, str):
        return _EMAIL_RE.sub(r"\1***\2", value)
    return value


def scrub_sentry_event(event: dict[str, Any], hint: dict[str, Any] | None = None) -> dict[str, Any]:
    """Scrub auth headers, secrets, cookies, and emails before sending an event to Sentry."""
    del hint
    return _scrub_value(event)


def _is_valid_dsn(dsn: str) -> bool:
    cleaned = dsn.strip()
    if not cleaned:
        return False
    return cleaned.startswith(("https://", "http://")) and "@" in cleaned


def estimate_api_cost_usd(
    model_name: str | None,
    input_tokens: int | None,
    output_tokens: int | None,
) -> float | None:
    """Return estimated USD cost for known models and token counts, or None when unavailable."""
    if not model_name or input_tokens is None or output_tokens is None:
        return None
    if input_tokens < 0 or output_tokens < 0:
        return None
    rates = MODEL_PRICING_PER_1M_TOKENS.get(model_name.strip().lower())
    if rates is None:
        return None
    cost = (input_tokens * rates["input"] + output_tokens * rates["output"]) / 1_000_000.0
    return round(cost, 6)


def init_sentry(settings: Settings) -> bool:
    """Initialize Sentry SDK only when SENTRY_DSN is valid and sentry_sdk is installed."""
    global _sentry_initialized
    dsn = getattr(settings, "sentry_dsn", "") or ""
    if not _is_valid_dsn(dsn):
        return False
    try:
        import sentry_sdk  # type: ignore[import-not-found]
    except ImportError:
        logger.info("SENTRY_DSN is set but sentry_sdk is not installed; error tracking disabled.")
        return False

    env = (getattr(settings, "sentry_environment", "") or settings.environment or "development").strip()
    sentry_sdk.init(
        dsn=dsn.strip(),
        environment=env,
        release=settings.app_version,
        send_default_pii=False,
        before_send=scrub_sentry_event,
        traces_sample_rate=0.1,
    )
    _sentry_initialized = True
    return True


def get_monitoring_status(settings: Settings) -> dict[str, Any]:
    """Return honest monitoring and telemetry configuration status."""
    dsn_configured = _is_valid_dsn(getattr(settings, "sentry_dsn", "") or "")
    try:
        import sentry_sdk  # type: ignore[import-not-found]  # noqa: F401

        sdk_installed = True
    except ImportError:
        sdk_installed = False

    return {
        "sentry_dsn_configured": dsn_configured,
        "sentry_sdk_installed": sdk_installed,
        "sentry_active": bool(dsn_configured and sdk_installed and _sentry_initialized),
        "environment": (getattr(settings, "sentry_environment", "") or settings.environment),
        "gemini_configured": settings.is_gemini_configured,
        "pricing_models_count": len(MODEL_PRICING_PER_1M_TOKENS),
    }
