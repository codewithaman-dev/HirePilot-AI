"""Minimal stdlib sliding-window in-memory rate limiter middleware."""

from __future__ import annotations

from collections import deque
import math
import time
from typing import Callable

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response

from app.core.errors import error_response, get_request_id

EXPENSIVE_PATH_PREFIXES: tuple[str, ...] = (
    "/api/v1/agent/",
    "/api/v1/assistant/",
    "/api/v1/rag/",
    "/api/v1/resumes/upload",
    "/api/v1/evaluations/runs",
)
SKIP_PATHS: frozenset[str] = frozenset({"/health", "/api/v1/health/db"})

GENERAL_LIMIT_PER_MINUTE = 120
EXPENSIVE_LIMIT_PER_MINUTE = 30
WINDOW_SECONDS = 60.0
MAX_TRACKED_KEYS = 4096


def classify_rate_limit_bucket(path: str) -> tuple[str, int]:
    """Return (bucket_name, max_requests_per_window) for the given request path."""
    for prefix in EXPENSIVE_PATH_PREFIXES:
        if path.startswith(prefix):
            return ("expensive", EXPENSIVE_LIMIT_PER_MINUTE)
    return ("general", GENERAL_LIMIT_PER_MINUTE)


class SlidingWindowRateLimiter:
    """Bounded in-memory sliding-window limiter keyed by (client_ip, route_bucket)."""

    def __init__(
        self,
        *,
        window_seconds: float = WINDOW_SECONDS,
        max_keys: int = MAX_TRACKED_KEYS,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.window_seconds = window_seconds
        self.max_keys = max_keys
        self._clock = clock
        self._buckets: dict[tuple[str, str], deque[float]] = {}
        self._ops = 0

    def _evict_stale(self, now: float) -> None:
        cutoff = now - self.window_seconds
        stale_keys = [
            key
            for key, timestamps in self._buckets.items()
            if not timestamps or timestamps[-1] <= cutoff
        ]
        for key in stale_keys:
            del self._buckets[key]
        # Hard cap prevents unbounded memory growth under spoofed/unique IPs.
        if len(self._buckets) > self.max_keys:
            overflow = len(self._buckets) - self.max_keys
            for key in list(self._buckets.keys())[:overflow]:
                del self._buckets[key]

    def check(self, client_ip: str, bucket: str, limit: int) -> tuple[bool, int]:
        """Record a hit and return (allowed, retry_after_seconds)."""
        now = self._clock()
        self._ops += 1
        if self._ops % 100 == 0 or len(self._buckets) > self.max_keys:
            self._evict_stale(now)

        key = (client_ip, bucket)
        timestamps = self._buckets.get(key)
        if timestamps is None:
            timestamps = deque()
            self._buckets[key] = timestamps

        cutoff = now - self.window_seconds
        while timestamps and timestamps[0] <= cutoff:
            timestamps.popleft()

        if len(timestamps) >= limit:
            retry_after = max(1, math.ceil(self.window_seconds - (now - timestamps[0])))
            return (False, retry_after)

        timestamps.append(now)
        return (True, 0)


class RateLimitMiddleware(BaseHTTPMiddleware):
    """FastAPI/Starlette middleware returning 429 + Retry-After on limit breach."""

    def __init__(
        self,
        app,
        *,
        enabled: bool = True,
        general_limit: int = GENERAL_LIMIT_PER_MINUTE,
        expensive_limit: int = EXPENSIVE_LIMIT_PER_MINUTE,
        window_seconds: float = WINDOW_SECONDS,
        limiter: SlidingWindowRateLimiter | None = None,
    ) -> None:
        super().__init__(app)
        self.enabled = enabled
        self.general_limit = general_limit
        self.expensive_limit = expensive_limit
        self.limiter = limiter or SlidingWindowRateLimiter(window_seconds=window_seconds)

    async def dispatch(self, request: Request, call_next) -> Response:
        if not self.enabled or request.method.upper() == "OPTIONS" or request.url.path in SKIP_PATHS:
            return await call_next(request)

        # Use direct socket host rather than spoofable X-Forwarded-For unless behind a trusted proxy.
        client_ip = request.client.host if request.client and request.client.host else "unknown"
        bucket, _ = classify_rate_limit_bucket(request.url.path)
        limit = self.expensive_limit if bucket == "expensive" else self.general_limit
        allowed, retry_after = self.limiter.check(client_ip, bucket, limit)
        if not allowed:
            return error_response(
                status_code=429,
                code="rate_limit_exceeded",
                message="Too many requests. Please retry shortly.",
                request_id=get_request_id(request),
                headers={"Retry-After": str(retry_after)},
            )
        return await call_next(request)
