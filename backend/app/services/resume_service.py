"""Service layer for resume upload, duplicate detection, extraction, Gemini parsing, retry, signed URLs, and deletion."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib
import logging
import math
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

from fastapi import HTTPException, UploadFile, status

from app.core.audit import AuditService
from app.core.config import Settings
from app.core.security import (
    CurrentUser,
    ensure_organization_access,
    sanitize_filename,
    validate_resume_upload,
)
from app.core.supabase import SupabaseClient, SupabaseConfigError, SupabaseRequestError
from app.models.entities import ActorType, ParseStatus, PipelineStage, TableName
from app.schemas.resumes import (
    DuplicateCheckMatch,
    ExtractedResumeText,
    FieldConfidence,
    ParsedResumeData,
    ResumeDeleteResponse,
    ResumeListResponse,
    ResumeSignedUrlResponse,
    ResumeSummary,
    ResumeUploadItemResult,
    ResumeUploadResponse,
)
from app.services.gemini_resume_parser import (
    ResumeParsingError,
    has_meaningful_resume_data,
    parse_resume_with_gemini,
)
from app.services.resume_extraction_service import extract_resume_text_async

logger = logging.getLogger(__name__)

PHASE3_ALLOWED_EXTENSIONS: frozenset[str] = frozenset({".pdf", ".docx"})
RESUMES_BUCKET = "resumes"
MAX_UPLOAD_BATCH_FILES = 20
_UPLOAD_READ_CHUNK_BYTES = 64 * 1024
_CANDIDATE_LOOKUP_BATCH_SIZE = 40


def _coerce_str_list(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(item).strip() for item in value if item is not None and str(item).strip()]


def _coerce_float(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _row_to_resume_summary(
    row: dict[str, Any],
    candidate_name: str | None = None,
) -> ResumeSummary:
    return ResumeSummary(
        id=UUID(str(row["id"])),
        organization_id=UUID(str(row["organization_id"])),
        candidate_id=UUID(str(row["candidate_id"])) if row.get("candidate_id") else None,
        candidate_name=candidate_name,
        file_name=str(row.get("file_name") or ""),
        mime_type=str(row.get("mime_type") or ""),
        file_size_bytes=int(row.get("file_size_bytes") or 0),
        sha256_hash=row.get("sha256_hash"),
        storage_bucket=str(row.get("storage_bucket") or RESUMES_BUCKET),
        storage_path=str(row.get("storage_path") or ""),
        parse_status=str(row.get("parse_status") or ParseStatus.PENDING.value),  # type: ignore[arg-type]
        extraction_method=row.get("extraction_method"),
        is_scanned=bool(row.get("is_scanned", False)),
        ocr_attempted=bool(row.get("ocr_attempted", False)),
        ocr_status=row.get("ocr_status"),
        page_count=row.get("page_count"),
        char_count=row.get("char_count"),
        confidence_score=_coerce_float(row.get("confidence_score")),
        error_code=row.get("error_code"),
        error_message=row.get("error_message"),
        prompt_injection_flags=_coerce_str_list(row.get("prompt_injection_flags")),
        retry_count=int(row.get("retry_count") or 0),
        processing_started_at=row.get("processing_started_at"),
        processing_completed_at=row.get("processing_completed_at"),
        uploaded_by=UUID(str(row["uploaded_by"])) if row.get("uploaded_by") else None,
        created_at=row.get("created_at"),
        updated_at=row.get("updated_at"),
    )


def _map_upload_validation_error(exc: HTTPException, ext: str) -> tuple[str, str]:
    detail = str(exc.detail)
    lowered = detail.lower()
    if exc.status_code == status.HTTP_413_CONTENT_TOO_LARGE or "exceeds maximum" in lowered:
        return "file_too_large", detail
    if "empty" in lowered:
        return "empty_file", detail
    if "mime" in lowered:
        return "invalid_mime_type", detail
    if "signature" in lowered:
        return "invalid_file_signature", detail
    if ext not in PHASE3_ALLOWED_EXTENSIONS:
        return "unsupported_file_type", "Unsupported file type. Only PDF and DOCX resumes are allowed."
    return "invalid_upload", detail


class ResumeService:
    """Handles organization-scoped resume uploads, parsing, retries, signed URLs, and deletion."""

    def __init__(
        self,
        supabase: SupabaseClient,
        audit: AuditService,
        settings: Settings,
        *,
        gemini_client: Any = None,
        ocr_handler: Any = None,
    ) -> None:
        self.supabase = supabase
        self.audit = audit
        self.settings = settings
        self.gemini_client = gemini_client
        self.ocr_handler = ocr_handler

    async def list_resumes(
        self,
        current_user: CurrentUser,
        *,
        parse_status: str | None = None,
        search: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> ResumeListResponse:
        org_id = current_user.organization_id
        filters: dict[str, str] = {"organization_id": f"eq.{org_id}"}
        if parse_status:
            filters["parse_status"] = f"eq.{parse_status}"

        resume_rows = await self.supabase.select_all(
            TableName.RESUMES.value,
            select=(
                "id,organization_id,candidate_id,storage_bucket,storage_path,file_name,"
                "mime_type,file_size_bytes,sha256_hash,parse_status,extraction_method,"
                "is_scanned,ocr_attempted,ocr_status,page_count,char_count,confidence_score,"
                "error_code,error_message,prompt_injection_flags,retry_count,"
                "processing_started_at,processing_completed_at,uploaded_by,created_at,updated_at"
            ),
            filters=filters,
            order="created_at.desc",
            use_service_role=True,
        )

        candidate_ids = sorted(
            {str(row["candidate_id"]) for row in resume_rows if row.get("candidate_id")}
        )
        candidate_names: dict[str, str] = {}
        for offset in range(0, len(candidate_ids), _CANDIDATE_LOOKUP_BATCH_SIZE):
            batch_ids = candidate_ids[offset : offset + _CANDIDATE_LOOKUP_BATCH_SIZE]
            cand_rows = await self.supabase.select(
                TableName.CANDIDATES.value,
                select="id,full_name",
                filters={
                    "organization_id": f"eq.{org_id}",
                    "id": f"in.({','.join(batch_ids)})",
                },
                use_service_role=True,
            )
            for row in cand_rows:
                if row.get("id"):
                    candidate_names[str(row["id"])] = str(row.get("full_name") or "")

        search_q = search.strip().lower() if search and search.strip() else None
        items: list[ResumeSummary] = []
        for row in resume_rows:
            cid = str(row["candidate_id"]) if row.get("candidate_id") else None
            cname = candidate_names.get(cid) if cid else None
            if search_q:
                file_match = search_q in str(row.get("file_name") or "").lower()
                cand_match = bool(cname and search_q in cname.lower())
                if not (file_match or cand_match):
                    continue
            items.append(_row_to_resume_summary(row, candidate_name=cname or None))

        total = len(items)
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        start = (page - 1) * page_size
        return ResumeListResponse(
            items=items[start : start + page_size],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    async def upload_resumes(
        self,
        current_user: CurrentUser,
        files: list[UploadFile],
        *,
        replace_duplicate: bool = False,
        allow_duplicate: bool = False,
    ) -> ResumeUploadResponse:
        if not files:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="At least one PDF or DOCX resume file is required",
            )
        if len(files) > MAX_UPLOAD_BATCH_FILES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot upload more than {MAX_UPLOAD_BATCH_FILES} resume files in a single batch.",
            )

        results: list[ResumeUploadItemResult] = []
        for upload_file in files:
            item_result = await self._process_single_upload(
                current_user=current_user,
                upload_file=upload_file,
                replace_duplicate=replace_duplicate,
                allow_duplicate=allow_duplicate,
            )
            results.append(item_result)

        parsed_count = sum(1 for r in results if r.status == "parsed")
        duplicate_count = sum(1 for r in results if r.status == "duplicate")
        failed_count = sum(1 for r in results if r.status == "failed")
        return ResumeUploadResponse(
            results=results,
            total_files=len(results),
            parsed_count=parsed_count,
            duplicate_count=duplicate_count,
            failed_count=failed_count,
        )

    async def _read_upload_limited(self, upload_file: UploadFile, max_bytes: int) -> bytes:
        """Read an UploadFile in bounded chunks so oversized payloads abort before exhausting memory."""
        chunks: list[bytes] = []
        total = 0
        while True:
            chunk = await upload_file.read(_UPLOAD_READ_CHUNK_BYTES)
            if not chunk:
                break
            total += len(chunk)
            if total > max_bytes:
                max_mb = max(1, max_bytes // (1024 * 1024))
                raise HTTPException(
                    status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                    detail=f"File exceeds maximum allowed size of {max_mb} MB",
                )
            chunks.append(chunk)
        return b"".join(chunks)

    def _assert_org_storage_location(
        self,
        org_id: UUID,
        bucket: str,
        storage_path: str,
    ) -> None:
        """Ensure stored bucket/path stays inside the private resumes org prefix without path traversal."""
        cleaned = (storage_path or "").strip()
        if (
            bucket != RESUMES_BUCKET
            or not cleaned
            or not cleaned.startswith(f"{org_id}/")
            or ".." in Path(cleaned).parts
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Resume storage path is invalid or outside organization boundary",
            )

    async def _process_single_upload(
        self,
        *,
        current_user: CurrentUser,
        upload_file: UploadFile,
        replace_duplicate: bool,
        allow_duplicate: bool,
    ) -> ResumeUploadItemResult:
        raw_filename = upload_file.filename or "resume"
        content_type = upload_file.content_type

        try:
            safe_name = sanitize_filename(raw_filename)
        except HTTPException as exc:
            return ResumeUploadItemResult(
                file_name=raw_filename,
                status="failed",
                error_code="invalid_filename",
                error_message=str(exc.detail),
            )

        ext = Path(safe_name).suffix.lower()
        if ext not in PHASE3_ALLOWED_EXTENSIONS:
            return ResumeUploadItemResult(
                file_name=safe_name,
                status="failed",
                error_code="unsupported_file_type",
                error_message="Unsupported file type. Only PDF and DOCX resumes are allowed.",
            )

        try:
            content = await self._read_upload_limited(upload_file, self.settings.max_upload_bytes)
            validated = validate_resume_upload(
                safe_name,
                content,
                content_type=content_type,
                max_bytes=self.settings.max_upload_bytes,
            )
        except HTTPException as exc:
            error_code, error_message = _map_upload_validation_error(exc, ext)
            return ResumeUploadItemResult(
                file_name=safe_name,
                status="failed",
                error_code=error_code,
                error_message=error_message,
            )

        org_id = current_user.organization_id
        assert org_id is not None
        sha256_hash = hashlib.sha256(content).hexdigest()

        existing_duplicates = await self.supabase.select(
            TableName.RESUMES.value,
            select="id,candidate_id,file_name,sha256_hash,parse_status,storage_bucket,storage_path,retry_count,created_at",
            filters={
                "organization_id": f"eq.{org_id}",
                "sha256_hash": f"eq.{sha256_hash}",
            },
            order="created_at.desc",
            limit=1,
            use_service_role=True,
        )

        duplicate_row = existing_duplicates[0] if existing_duplicates else None
        if duplicate_row is not None and not replace_duplicate and not allow_duplicate:
            return ResumeUploadItemResult(
                file_name=validated.sanitized_filename,
                status="duplicate",
                candidate_id=(
                    UUID(str(duplicate_row["candidate_id"]))
                    if duplicate_row.get("candidate_id")
                    else None
                ),
                duplicate_match=DuplicateCheckMatch(
                    resume_id=UUID(str(duplicate_row["id"])),
                    candidate_id=(
                        UUID(str(duplicate_row["candidate_id"]))
                        if duplicate_row.get("candidate_id")
                        else None
                    ),
                    file_name=str(duplicate_row.get("file_name") or validated.sanitized_filename),
                    sha256_hash=sha256_hash,
                    parse_status=str(duplicate_row.get("parse_status") or "pending"),
                    created_at=duplicate_row.get("created_at"),
                ),
                error_code="duplicate_resume",
                error_message=(
                    f"Duplicate resume detected: '{duplicate_row.get('file_name')}' "
                    "has already been uploaded in this organization."
                ),
            )

        is_replacing = bool(duplicate_row is not None and replace_duplicate)
        resume_id = UUID(str(duplicate_row["id"])) if is_replacing and duplicate_row else uuid4()
        storage_path = f"{org_id}/{resume_id}/{validated.sanitized_filename}"
        old_storage_path = (
            str(duplicate_row.get("storage_path") or "")
            if is_replacing and duplicate_row
            else ""
        )
        old_storage_bucket = (
            str(duplicate_row.get("storage_bucket") or RESUMES_BUCKET)
            if is_replacing and duplicate_row
            else RESUMES_BUCKET
        )

        try:
            await self.supabase.upload_storage(
                RESUMES_BUCKET,
                storage_path,
                content,
                validated.mime_type,
                upsert=is_replacing,
                use_service_role=True,
            )
        except SupabaseRequestError as exc:
            logger.warning("Resume storage upload failed for %s: %s", storage_path, exc)
            return ResumeUploadItemResult(
                file_name=validated.sanitized_filename,
                status="failed",
                error_code="storage_upload_failed",
                error_message=f"Failed to upload resume to private storage: {exc}",
            )

        if is_replacing and old_storage_path and old_storage_path != storage_path:
            try:
                await self.supabase.delete_storage_objects(
                    old_storage_bucket,
                    [old_storage_path],
                    use_service_role=True,
                )
            except SupabaseRequestError as exc:
                logger.warning("Failed removing superseded resume object %s: %s", old_storage_path, exc)

        now_iso = datetime.now(timezone.utc).isoformat()
        existing_candidate_id = (
            UUID(str(duplicate_row["candidate_id"]))
            if is_replacing and duplicate_row and duplicate_row.get("candidate_id")
            else None
        )

        base_resume_payload: dict[str, Any] = {
            "organization_id": str(org_id),
            "candidate_id": str(existing_candidate_id) if existing_candidate_id else None,
            "storage_bucket": RESUMES_BUCKET,
            "storage_path": storage_path,
            "file_name": validated.sanitized_filename,
            "mime_type": validated.mime_type,
            "file_size_bytes": validated.size_bytes,
            "sha256_hash": sha256_hash,
            "parse_status": ParseStatus.PROCESSING.value,
            "error_code": None,
            "error_message": None,
            "processing_started_at": now_iso,
            "processing_completed_at": None,
            "uploaded_by": str(current_user.user_id),
        }

        try:
            if is_replacing:
                rows = await self.supabase.update(
                    TableName.RESUMES.value,
                    filters={"id": f"eq.{resume_id}", "organization_id": f"eq.{org_id}"},
                    payload=base_resume_payload,
                    returning=True,
                    use_service_role=True,
                )
            else:
                base_resume_payload["id"] = str(resume_id)
                base_resume_payload["retry_count"] = 0
                rows = await self.supabase.insert(
                    TableName.RESUMES.value,
                    base_resume_payload,
                    returning=True,
                    use_service_role=True,
                )
        except SupabaseRequestError as exc:
            if not is_replacing:
                try:
                    await self.supabase.delete_storage_objects(
                        RESUMES_BUCKET,
                        [storage_path],
                        use_service_role=True,
                    )
                except SupabaseRequestError:
                    logger.warning("Failed rollback cleanup of %s after DB insert failure", storage_path)
            return ResumeUploadItemResult(
                file_name=validated.sanitized_filename,
                status="failed",
                error_code="database_persist_failed",
                error_message=f"Failed to persist resume metadata: {exc}",
            )

        resume_row = rows[0] if rows else base_resume_payload
        try:
            return await self._extract_parse_and_finalize(
                current_user=current_user,
                resume_row=resume_row,
                filename=validated.sanitized_filename,
                content=content,
                existing_candidate_id=existing_candidate_id,
                allow_email_merge=not allow_duplicate,
                audit_action_prefix="resume.uploaded",
            )
        except Exception as exc:
            logger.exception("Unexpected processing failure for resume %s", resume_id)
            return await self._mark_processing_error(
                current_user=current_user,
                resume_row=resume_row,
                filename=validated.sanitized_filename,
                existing_candidate_id=existing_candidate_id,
                error=exc,
            )

    async def retry_resume(
        self,
        current_user: CurrentUser,
        resume_id: UUID,
    ) -> ResumeUploadItemResult:
        existing = await self._get_resume_for_org(current_user, resume_id)
        org_id = current_user.organization_id
        assert org_id is not None

        bucket = str(existing.get("storage_bucket") or RESUMES_BUCKET)
        storage_path = str(existing.get("storage_path") or "")
        self._assert_org_storage_location(org_id, bucket, storage_path)
        filename = str(existing.get("file_name") or "resume.pdf")
        next_retry_count = int(existing.get("retry_count") or 0) + 1
        now_iso = datetime.now(timezone.utc).isoformat()

        processing_rows = await self.supabase.update(
            TableName.RESUMES.value,
            filters={"id": f"eq.{resume_id}", "organization_id": f"eq.{org_id}"},
            payload={
                "parse_status": ParseStatus.PROCESSING.value,
                "retry_count": next_retry_count,
                "error_code": None,
                "error_message": None,
                "processing_started_at": now_iso,
                "processing_completed_at": None,
            },
            returning=True,
            use_service_role=True,
        )
        resume_row = processing_rows[0] if processing_rows else {
            **existing,
            "parse_status": ParseStatus.PROCESSING.value,
            "retry_count": next_retry_count,
        }

        try:
            content = await self.supabase.download_storage(
                bucket,
                storage_path,
                use_service_role=True,
            )
        except SupabaseRequestError as exc:
            completed_iso = datetime.now(timezone.utc).isoformat()
            failed_rows = await self.supabase.update(
                TableName.RESUMES.value,
                filters={"id": f"eq.{resume_id}", "organization_id": f"eq.{org_id}"},
                payload={
                    "parse_status": ParseStatus.FAILED.value,
                    "error_code": "storage_download_failed",
                    "error_message": f"Failed to download resume from private storage: {exc}",
                    "processing_completed_at": completed_iso,
                },
                returning=True,
                use_service_role=True,
            )
            updated_row = failed_rows[0] if failed_rows else resume_row
            await self.audit.record_safe(
                organization_id=org_id,
                actor_id=current_user.user_id,
                actor_type=ActorType.USER.value,
                action="resume.retry_failed",
                entity_type="resume",
                entity_id=resume_id,
                details={
                    "retry_count": next_retry_count,
                    "error_code": "storage_download_failed",
                },
            )
            return ResumeUploadItemResult(
                file_name=filename,
                status="failed",
                resume=_row_to_resume_summary(updated_row),
                candidate_id=(
                    UUID(str(updated_row["candidate_id"]))
                    if updated_row.get("candidate_id")
                    else None
                ),
                error_code="storage_download_failed",
                error_message=f"Failed to download resume from private storage: {exc}",
            )

        existing_candidate_id = (
            UUID(str(existing["candidate_id"])) if existing.get("candidate_id") else None
        )
        try:
            return await self._extract_parse_and_finalize(
                current_user=current_user,
                resume_row=resume_row,
                filename=filename,
                content=content,
                existing_candidate_id=existing_candidate_id,
                allow_email_merge=True,
                audit_action_prefix="resume.retried",
            )
        except Exception as exc:
            logger.exception("Unexpected retry processing failure for resume %s", resume_id)
            return await self._mark_processing_error(
                current_user=current_user,
                resume_row=resume_row,
                filename=filename,
                existing_candidate_id=existing_candidate_id,
                error=exc,
            )

    async def get_signed_url(
        self,
        current_user: CurrentUser,
        resume_id: UUID,
        *,
        expires_in: int = 300,
    ) -> ResumeSignedUrlResponse:
        existing = await self._get_resume_for_org(current_user, resume_id)
        org_id = current_user.organization_id
        assert org_id is not None
        bucket = str(existing.get("storage_bucket") or RESUMES_BUCKET)
        storage_path = str(existing.get("storage_path") or "")
        self._assert_org_storage_location(org_id, bucket, storage_path)

        signed_url = await self.supabase.create_signed_storage_url(
            bucket,
            storage_path,
            expires_in=expires_in,
            use_service_role=True,
        )
        expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
        return ResumeSignedUrlResponse(
            resume_id=resume_id,
            file_name=str(existing.get("file_name") or ""),
            mime_type=str(existing.get("mime_type") or "application/pdf"),
            signed_url=signed_url,
            expires_in=expires_in,
            expires_at=expires_at,
        )

    async def delete_resume(
        self,
        current_user: CurrentUser,
        resume_id: UUID,
    ) -> ResumeDeleteResponse:
        existing = await self._get_resume_for_org(current_user, resume_id)
        org_id = current_user.organization_id
        assert org_id is not None

        bucket = str(existing.get("storage_bucket") or RESUMES_BUCKET)
        storage_path = str(existing.get("storage_path") or "").strip()
        if storage_path:
            self._assert_org_storage_location(org_id, bucket, storage_path)

        deleted_rows = await self.supabase.delete(
            TableName.RESUMES.value,
            filters={"id": f"eq.{resume_id}", "organization_id": f"eq.{org_id}"},
            returning=True,
            use_service_role=True,
        )
        if not deleted_rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Resume not found",
            )

        try:
            await self.supabase.delete(
                TableName.RESUME_CHUNKS.value,
                filters={"resume_id": f"eq.{resume_id}", "organization_id": f"eq.{org_id}"},
                returning=False,
                use_service_role=True,
            )
        except (SupabaseRequestError, SupabaseConfigError, AttributeError) as exc:
            logger.warning(
                "Resume chunk cleanup skipped/failed when deleting resume %s: %s",
                resume_id,
                exc,
            )

        if storage_path:
            try:
                await self.supabase.delete_storage_objects(
                    bucket,
                    [storage_path],
                    use_service_role=True,
                )
            except SupabaseRequestError as exc:
                logger.warning(
                    "Storage cleanup failed when deleting resume %s (%s): %s",
                    resume_id,
                    storage_path,
                    exc,
                )

        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action="resume.deleted",
            entity_type="resume",
            entity_id=resume_id,
            details={
                "file_name": existing.get("file_name"),
                "storage_path": storage_path,
                "candidate_id": existing.get("candidate_id"),
            },
        )
        return ResumeDeleteResponse(
            deleted=True,
            resume_id=resume_id,
            organization_id=org_id,
        )

    async def _extract_parse_and_finalize(
        self,
        *,
        current_user: CurrentUser,
        resume_row: dict[str, Any],
        filename: str,
        content: bytes,
        existing_candidate_id: UUID | None,
        allow_email_merge: bool,
        audit_action_prefix: str,
    ) -> ResumeUploadItemResult:
        org_id = current_user.organization_id
        assert org_id is not None
        resume_id = UUID(str(resume_row["id"]))

        extracted: ExtractedResumeText = await extract_resume_text_async(
            filename,
            content,
            ocr_handler=self.ocr_handler,
            raise_on_error=False,
        )

        if extracted.error_code is not None:
            completed_iso = datetime.now(timezone.utc).isoformat()
            failed_rows = await self.supabase.update(
                TableName.RESUMES.value,
                filters={"id": f"eq.{resume_id}", "organization_id": f"eq.{org_id}"},
                payload={
                    "parse_status": ParseStatus.FAILED.value,
                    "extraction_method": extracted.extraction_method,
                    "is_scanned": extracted.is_scanned,
                    "ocr_attempted": extracted.ocr_attempted,
                    "ocr_status": extracted.ocr_status,
                    "page_count": extracted.page_count,
                    "char_count": extracted.char_count,
                    "prompt_injection_flags": extracted.prompt_injection_flags,
                    "error_code": extracted.error_code,
                    "error_message": extracted.error_message,
                    "processing_completed_at": completed_iso,
                },
                returning=True,
                use_service_role=True,
            )
            updated_row = failed_rows[0] if failed_rows else resume_row
            await self.audit.record_safe(
                organization_id=org_id,
                actor_id=current_user.user_id,
                actor_type=ActorType.USER.value,
                action=f"{audit_action_prefix}.extraction_failed",
                entity_type="resume",
                entity_id=resume_id,
                details={
                    "file_name": filename,
                    "error_code": extracted.error_code,
                    "is_scanned": extracted.is_scanned,
                    "ocr_status": extracted.ocr_status,
                },
            )
            return ResumeUploadItemResult(
                file_name=filename,
                status="failed",
                resume=_row_to_resume_summary(updated_row),
                candidate_id=existing_candidate_id,
                error_code=extracted.error_code,
                error_message=extracted.error_message,
                warnings=extracted.warnings,
            )

        try:
            parsed: ParsedResumeData = await parse_resume_with_gemini(
                extracted.raw_text,
                settings=self.settings,
                client=self.gemini_client,
            )
        except ResumeParsingError as exc:
            completed_iso = datetime.now(timezone.utc).isoformat()
            failed_rows = await self.supabase.update(
                TableName.RESUMES.value,
                filters={"id": f"eq.{resume_id}", "organization_id": f"eq.{org_id}"},
                payload={
                    "parse_status": ParseStatus.FAILED.value,
                    "raw_text": extracted.raw_text,
                    "extraction_method": extracted.extraction_method,
                    "is_scanned": extracted.is_scanned,
                    "ocr_attempted": extracted.ocr_attempted,
                    "ocr_status": extracted.ocr_status,
                    "page_count": extracted.page_count,
                    "char_count": extracted.char_count,
                    "prompt_injection_flags": extracted.prompt_injection_flags,
                    "error_code": exc.error_code,
                    "error_message": exc.message,
                    "processing_completed_at": completed_iso,
                },
                returning=True,
                use_service_role=True,
            )
            updated_row = failed_rows[0] if failed_rows else resume_row
            await self.audit.record_safe(
                organization_id=org_id,
                actor_id=current_user.user_id,
                actor_type=ActorType.USER.value,
                action=f"{audit_action_prefix}.parse_failed",
                entity_type="resume",
                entity_id=resume_id,
                details={
                    "file_name": filename,
                    "error_code": exc.error_code,
                },
            )
            return ResumeUploadItemResult(
                file_name=filename,
                status="failed",
                resume=_row_to_resume_summary(updated_row),
                candidate_id=existing_candidate_id,
                error_code=exc.error_code,
                error_message=exc.message,
                warnings=extracted.warnings,
            )

        if not has_meaningful_resume_data(parsed):
            completed_iso = datetime.now(timezone.utc).isoformat()
            err_code = "insufficient_resume_content"
            err_msg = (
                "No verifiable candidate profile information (name, contact, skills, "
                "work experience, education, or summary) could be extracted from the resume."
            )
            failed_rows = await self.supabase.update(
                TableName.RESUMES.value,
                filters={"id": f"eq.{resume_id}", "organization_id": f"eq.{org_id}"},
                payload={
                    "parse_status": ParseStatus.FAILED.value,
                    "raw_text": extracted.raw_text,
                    "extraction_method": extracted.extraction_method,
                    "is_scanned": extracted.is_scanned,
                    "ocr_attempted": extracted.ocr_attempted,
                    "ocr_status": extracted.ocr_status,
                    "page_count": extracted.page_count,
                    "char_count": extracted.char_count,
                    "prompt_injection_flags": extracted.prompt_injection_flags,
                    "error_code": err_code,
                    "error_message": err_msg,
                    "processing_completed_at": completed_iso,
                },
                returning=True,
                use_service_role=True,
            )
            updated_row = failed_rows[0] if failed_rows else resume_row
            await self.audit.record_safe(
                organization_id=org_id,
                actor_id=current_user.user_id,
                actor_type=ActorType.USER.value,
                action=f"{audit_action_prefix}.insufficient_content",
                entity_type="resume",
                entity_id=resume_id,
                details={"file_name": filename, "error_code": err_code},
            )
            return ResumeUploadItemResult(
                file_name=filename,
                status="failed",
                resume=_row_to_resume_summary(updated_row),
                candidate_id=existing_candidate_id,
                error_code=err_code,
                error_message=err_msg,
                warnings=extracted.warnings,
            )

        candidate_row = await self._upsert_candidate_from_parsed(
            current_user=current_user,
            parsed=parsed,
            filename=filename,
            existing_candidate_id=existing_candidate_id,
            allow_email_merge=allow_email_merge,
        )
        candidate_id = UUID(str(candidate_row["id"]))
        candidate_name = str(candidate_row.get("full_name") or "") or None
        completed_iso = datetime.now(timezone.utc).isoformat()
        confidence_score = round(float(parsed.overall_confidence), 3)

        final_rows = await self.supabase.update(
            TableName.RESUMES.value,
            filters={"id": f"eq.{resume_id}", "organization_id": f"eq.{org_id}"},
            payload={
                "candidate_id": str(candidate_id),
                "parse_status": ParseStatus.PARSED.value,
                "raw_text": extracted.raw_text,
                "extracted_json": parsed.model_dump(mode="json"),
                "prompt_injection_flags": extracted.prompt_injection_flags,
                "extraction_method": extracted.extraction_method,
                "is_scanned": extracted.is_scanned,
                "ocr_attempted": extracted.ocr_attempted,
                "ocr_status": extracted.ocr_status,
                "page_count": extracted.page_count,
                "char_count": extracted.char_count,
                "confidence_score": confidence_score,
                "error_code": None,
                "error_message": None,
                "processing_completed_at": completed_iso,
                "rag_status": "not_indexed",
                "rag_chunk_count": 0,
                "rag_indexed_at": None,
                "rag_error": None,
            },
            returning=True,
            use_service_role=True,
        )
        # Drop stale vector chunks after re-parse so search never returns superseded resume text
        try:
            await self.supabase.delete(
                TableName.RESUME_CHUNKS.value,
                filters={"resume_id": f"eq.{resume_id}", "organization_id": f"eq.{org_id}"},
                returning=False,
                use_service_role=True,
            )
        except (SupabaseRequestError, SupabaseConfigError, AttributeError) as exc:
            logger.warning("Stale chunk cleanup failed after re-parse of resume %s: %s", resume_id, exc)
        updated_row = final_rows[0] if final_rows else {
            **resume_row,
            "candidate_id": str(candidate_id),
            "parse_status": ParseStatus.PARSED.value,
            "confidence_score": confidence_score,
        }

        await self.audit.record_safe(
            organization_id=org_id,
            actor_id=current_user.user_id,
            actor_type=ActorType.USER.value,
            action=f"{audit_action_prefix}.parsed",
            entity_type="resume",
            entity_id=resume_id,
            details={
                "file_name": filename,
                "candidate_id": str(candidate_id),
                "confidence_score": confidence_score,
                "prompt_injection_flags": extracted.prompt_injection_flags,
            },
        )
        return ResumeUploadItemResult(
            file_name=filename,
            status="parsed",
            resume=_row_to_resume_summary(updated_row, candidate_name=candidate_name),
            candidate_id=candidate_id,
            warnings=extracted.warnings,
        )

    async def _mark_processing_error(
        self,
        *,
        current_user: CurrentUser,
        resume_row: dict[str, Any],
        filename: str,
        existing_candidate_id: UUID | None,
        error: Exception,
    ) -> ResumeUploadItemResult:
        org_id = current_user.organization_id
        assert org_id is not None
        resume_id = UUID(str(resume_row["id"]))
        completed_iso = datetime.now(timezone.utc).isoformat()
        err_msg = f"Resume processing encountered an unexpected error: {error}"
        try:
            failed_rows = await self.supabase.update(
                TableName.RESUMES.value,
                filters={"id": f"eq.{resume_id}", "organization_id": f"eq.{org_id}"},
                payload={
                    "parse_status": ParseStatus.FAILED.value,
                    "error_code": "processing_error",
                    "error_message": err_msg,
                    "processing_completed_at": completed_iso,
                },
                returning=True,
                use_service_role=True,
            )
            updated_row = failed_rows[0] if failed_rows else resume_row
        except SupabaseRequestError:
            updated_row = {
                **resume_row,
                "parse_status": ParseStatus.FAILED.value,
                "error_code": "processing_error",
                "error_message": err_msg,
            }
        return ResumeUploadItemResult(
            file_name=filename,
            status="failed",
            resume=_row_to_resume_summary(updated_row),
            candidate_id=existing_candidate_id,
            error_code="processing_error",
            error_message=err_msg,
        )

    async def _upsert_candidate_from_parsed(
        self,
        *,
        current_user: CurrentUser,
        parsed: ParsedResumeData,
        filename: str,
        existing_candidate_id: UUID | None,
        allow_email_merge: bool,
    ) -> dict[str, Any]:
        org_id = current_user.organization_id
        assert org_id is not None

        resolved_name = parsed.full_name or "Unnamed Candidate"

        field_confidence_dump: dict[str, Any] = {
            k: v.model_dump(mode="json") for k, v in parsed.field_confidence.items()
        }
        extraction_notes = list(parsed.uncertainty_notes)
        if not parsed.full_name:
            note = "Candidate full name was not found in the resume; no name was fabricated."
            if note not in extraction_notes:
                extraction_notes.append(note)
            field_confidence_dump["full_name"] = FieldConfidence(
                score=0.0,
                status="missing",
                note="Full name was not found in the extracted resume text.",
            ).model_dump(mode="json")

        candidate_payload: dict[str, Any] = {
            "organization_id": str(org_id),
            "full_name": resolved_name,
            "email": parsed.email,
            "phone": parsed.phone,
            "location": parsed.location,
            "current_title": parsed.current_title,
            "years_experience": parsed.years_experience,
            "skills": parsed.skills,
            "education": [item.model_dump(mode="json") for item in parsed.education],
            "work_history": [item.model_dump(mode="json") for item in parsed.work_experience],
            "projects": [item.model_dump(mode="json") for item in parsed.projects],
            "certifications": [item.model_dump(mode="json") for item in parsed.certifications],
            "summary": parsed.summary,
            "linkedin_url": parsed.linkedin_url,
            "github_url": parsed.github_url,
            "portfolio_url": parsed.portfolio_url,
            "field_confidence": field_confidence_dump,
            "extraction_notes": extraction_notes,
            "source": "resume_upload",
        }

        target_candidate: dict[str, Any] | None = None
        if existing_candidate_id is not None:
            existing_rows = await self.supabase.select(
                TableName.CANDIDATES.value,
                select="*",
                filters={
                    "id": f"eq.{existing_candidate_id}",
                    "organization_id": f"eq.{org_id}",
                },
                limit=1,
                use_service_role=True,
            )
            if existing_rows:
                target_candidate = existing_rows[0]
        elif allow_email_merge and parsed.email:
            email_rows = await self.supabase.select(
                TableName.CANDIDATES.value,
                select="*",
                filters={
                    "organization_id": f"eq.{org_id}",
                    "email": f"ilike.{parsed.email}",
                },
                order="created_at.desc",
                limit=1,
                use_service_role=True,
            )
            if email_rows:
                target_candidate = email_rows[0]

        if target_candidate is not None:
            # Preserve curated non-empty fields on existing candidates while enriching missing ones.
            existing_name = str(target_candidate.get("full_name") or "").strip()
            if existing_name and existing_name != "Unnamed Candidate":
                candidate_payload["full_name"] = existing_name
            for scalar_key in (
                "email",
                "phone",
                "location",
                "current_title",
                "summary",
                "linkedin_url",
                "github_url",
                "portfolio_url",
            ):
                existing_val = target_candidate.get(scalar_key)
                if isinstance(existing_val, str) and existing_val.strip():
                    candidate_payload[scalar_key] = existing_val
            if target_candidate.get("years_experience") is not None:
                candidate_payload["years_experience"] = target_candidate["years_experience"]
            for list_key in ("skills", "education", "work_history", "projects", "certifications"):
                existing_list = target_candidate.get(list_key)
                if isinstance(existing_list, list) and existing_list:
                    candidate_payload[list_key] = existing_list

            current_stage = str(target_candidate.get("pipeline_stage") or PipelineStage.NEW.value)
            if current_stage in {PipelineStage.NEW.value, PipelineStage.PARSED.value}:
                candidate_payload["pipeline_stage"] = PipelineStage.PARSED.value
            updated_rows = await self.supabase.update(
                TableName.CANDIDATES.value,
                filters={
                    "id": f"eq.{target_candidate['id']}",
                    "organization_id": f"eq.{org_id}",
                },
                payload=candidate_payload,
                returning=True,
                use_service_role=True,
            )
            if updated_rows:
                return updated_rows[0]

        candidate_payload["pipeline_stage"] = PipelineStage.PARSED.value
        candidate_payload["created_by"] = str(current_user.user_id)
        inserted_rows = await self.supabase.insert(
            TableName.CANDIDATES.value,
            candidate_payload,
            returning=True,
            use_service_role=True,
        )
        return inserted_rows[0] if inserted_rows else candidate_payload

    async def _get_resume_for_org(
        self,
        current_user: CurrentUser,
        resume_id: UUID,
    ) -> dict[str, Any]:
        rows = await self.supabase.select(
            TableName.RESUMES.value,
            select="*",
            filters={"id": f"eq.{resume_id}"},
            limit=1,
            use_service_role=True,
        )
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Resume not found",
            )
        resume = rows[0]
        ensure_organization_access(current_user, resume["organization_id"])
        return resume
