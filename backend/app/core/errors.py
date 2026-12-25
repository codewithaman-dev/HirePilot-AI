"""Structured HTTP and domain exception handlers."""

from __future__ import annotations

import logging
from typing import Any
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.core.supabase import SupabaseConfigError, SupabaseRequestError

logger = logging.getLogger(__name__)


def get_request_id(request: Request) -> str:
    """Return the active request ID from request state."""
    return getattr(request.state, "request_id", None) or str(uuid4())


def error_response(
    *,
    status_code: int,
    code: str,
    message: str,
    request_id: str,
    detail: Any = None,
    details: Any = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    """Build a consistent JSON error payload containing both FastAPI detail and structured error metadata."""
    body: dict[str, Any] = {
        "detail": detail if detail is not None else message,
        "error": {
            "code": code,
            "message": message,
            "request_id": request_id,
        },
    }
    if details is not None:
        body["error"]["details"] = details
    return JSONResponse(status_code=status_code, content=body, headers=headers)


def register_exception_handlers(app: FastAPI) -> None:
    """Register global structured exception handlers on the FastAPI app."""

    @app.exception_handler(HTTPException)
    async def http_exception_handler(request: Request, exc: HTTPException) -> JSONResponse:
        msg = (
            str(exc.detail["message"])
            if isinstance(exc.detail, dict) and isinstance(exc.detail.get("message"), str)
            else str(exc.detail)
        )
        return error_response(
            status_code=exc.status_code,
            code=f"http_{exc.status_code}",
            message=msg,
            detail=exc.detail,
            request_id=get_request_id(request),
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        encoded_errors = jsonable_encoder(exc.errors())
        return error_response(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="validation_error",
            message="Request validation failed",
            detail=encoded_errors,
            details=encoded_errors,
            request_id=get_request_id(request),
        )

    @app.exception_handler(SupabaseConfigError)
    async def supabase_config_exception_handler(
        request: Request, exc: SupabaseConfigError
    ) -> JSONResponse:
        return error_response(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code="service_unconfigured",
            message=str(exc),
            request_id=get_request_id(request),
        )

    @app.exception_handler(SupabaseRequestError)
    async def supabase_request_exception_handler(
        request: Request, exc: SupabaseRequestError
    ) -> JSONResponse:
        return error_response(
            status_code=exc.status_code,
            code="upstream_error",
            message=str(exc),
            request_id=get_request_id(request),
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        request_id = get_request_id(request)
        logger.exception("Unhandled error for request_id=%s", request_id, exc_info=exc)
        return error_response(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            code="internal_server_error",
            message="An unexpected internal error occurred",
            request_id=request_id,
        )
