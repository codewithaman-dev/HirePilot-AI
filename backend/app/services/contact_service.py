"""Service layer for storing public contact inquiries in Supabase."""

from __future__ import annotations

import logging
from uuid import UUID

from fastapi import HTTPException, status

from app.core.supabase import (
    SupabaseClient,
    SupabaseConfigError,
    SupabaseRequestError,
)
from app.schemas.contact import ContactSubmissionRequest, ContactSubmissionResponse

logger = logging.getLogger(__name__)


class ContactService:
    """Persists validated contact form submissions via service_role."""

    def __init__(self, supabase: SupabaseClient) -> None:
        self.supabase = supabase

    async def submit(
        self,
        payload: ContactSubmissionRequest,
    ) -> tuple[int, ContactSubmissionResponse]:
        # Silent honeypot drop: bots filling hidden `website` get 202 without DB writes.
        if payload.website and payload.website.strip():
            return (
                status.HTTP_202_ACCEPTED,
                ContactSubmissionResponse(
                    status="accepted",
                    message="Thank you. Your inquiry has been accepted.",
                ),
            )

        record = {
            "name": payload.name,
            "email": payload.email,
            "company": payload.company,
            "message": payload.message,
        }

        try:
            rows = await self.supabase.insert(
                "contact_submissions",
                record,
                returning=True,
                use_service_role=True,
            )
        except SupabaseConfigError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Contact submissions are not configured yet (Supabase credentials missing).",
            ) from exc
        except SupabaseRequestError as exc:
            logger.warning("Contact submission insert failed: status=%s", exc.status_code)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Contact storage is currently unavailable. Ensure Supabase migration "
                    "011_contact_submissions.sql has been applied."
                ),
            ) from exc

        created_id: UUID | None = None
        if rows and rows[0].get("id"):
            try:
                created_id = UUID(str(rows[0]["id"]))
            except ValueError:
                created_id = None

        return (
            status.HTTP_201_CREATED,
            ContactSubmissionResponse(
                status="received",
                id=created_id,
                message="Thank you. Your message has been received.",
            ),
        )
