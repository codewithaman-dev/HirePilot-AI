"""FastAPI application entrypoint with CORS, request ID middleware, structured logging, error handlers, and lifespan."""

from __future__ import annotations

from contextlib import asynccontextmanager
import re
from uuid import uuid4

import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_v1_router
from app.api.v1.routes.health import router as health_router
from app.core.config import Settings, get_settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging, request_id_ctx
from app.core.monitoring import init_sentry
from app.core.rate_limit import RateLimitMiddleware


_REQUEST_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,64}$")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Manage shared HTTP client lifecycle."""
    settings = get_settings()
    app.state.http_client = httpx.AsyncClient(timeout=settings.request_timeout_seconds)
    try:
        yield
    finally:
        await app.state.http_client.aclose()


def create_app(
    settings: Settings | None = None,
    *,
    rate_limit_enabled: bool | None = None,
) -> FastAPI:
    """Construct and configure the FastAPI application."""
    resolved_settings = settings or get_settings()
    configure_logging(
        environment=resolved_settings.environment,
        debug=resolved_settings.debug,
    )
    init_sentry(resolved_settings)

    app = FastAPI(
        title=resolved_settings.app_name,
        version=resolved_settings.app_version,
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
        lifespan=lifespan,
    )

    resolved_rate_limit = (
        resolved_settings.environment.strip().lower() != "test"
        if rate_limit_enabled is None
        else bool(rate_limit_enabled)
    )
    app.add_middleware(RateLimitMiddleware, enabled=resolved_rate_limit)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Request-ID"],
    )

    @app.middleware("http")
    async def request_id_middleware(request: Request, call_next):
        raw_request_id = request.headers.get("X-Request-ID") or ""
        request_id = raw_request_id if _REQUEST_ID_PATTERN.fullmatch(raw_request_id) else str(uuid4())
        request.state.request_id = request_id
        token = request_id_ctx.set(request_id)
        try:
            response = await call_next(request)
            response.headers["X-Request-ID"] = request_id
            response.headers.setdefault("X-Content-Type-Options", "nosniff")
            response.headers.setdefault("X-Frame-Options", "DENY")
            response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
            response.headers.setdefault(
                "Permissions-Policy",
                "camera=(), microphone=(), geolocation=()",
            )
            if resolved_settings.environment.strip().lower() == "production":
                response.headers.setdefault(
                    "Strict-Transport-Security",
                    "max-age=31536000; includeSubDomains",
                )
            if request.url.path.startswith("/api/"):
                response.headers.setdefault("Cache-Control", "no-store")
            return response
        finally:
            request_id_ctx.reset(token)

    register_exception_handlers(app)

    @app.get("/", include_in_schema=False)
    async def root() -> dict[str, str]:
        return {
            "service": resolved_settings.app_name,
            "version": resolved_settings.app_version,
            "status": "ok",
            "health": "/api/v1/health",
            "docs": "/docs",
        }

    app.include_router(health_router)
    app.include_router(api_v1_router)

    return app


app = create_app()
