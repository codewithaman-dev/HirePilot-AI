"""Public contact inquiry endpoint."""

from fastapi import APIRouter, Depends, Response

from app.core.supabase import SupabaseClient, get_supabase_client
from app.schemas.contact import ContactSubmissionRequest, ContactSubmissionResponse
from app.services.contact_service import ContactService

router = APIRouter(tags=["Contact"])


def get_contact_service(
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> ContactService:
    return ContactService(supabase=supabase)


@router.post(
    "/contact",
    response_model=ContactSubmissionResponse,
    summary="Submit a public contact inquiry (persisted via service_role)",
)
async def submit_contact_inquiry(
    payload: ContactSubmissionRequest,
    response: Response,
    service: ContactService = Depends(get_contact_service),
) -> ContactSubmissionResponse:
    """Validate and persist a contact inquiry, returning 503 if storage is unavailable."""
    status_code, body = await service.submit(payload)
    response.status_code = status_code
    return body
