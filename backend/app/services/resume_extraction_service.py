"""Resume text extraction service for PDF and DOCX files with scanned-PDF OCR fallback."""

from __future__ import annotations

import asyncio
import importlib.util
import inspect
import io
import logging
import re
import shutil
import zipfile
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any

from docx import Document
from docx.opc.exceptions import PackageNotFoundError
from pypdf import PdfReader
from pypdf.errors import FileNotDecryptedError, PdfReadError

from app.core.security import sanitize_untrusted_resume_text
from app.schemas.resumes import ExtractedResumeText

logger = logging.getLogger(__name__)

MIN_SCANNED_TEXT_CHARS = 120
MIN_SPARSE_TEXT_CHARS = 30
MAX_PDF_PAGES = 30
MAX_DOCX_ZIP_ENTRIES = 250
MAX_DOCX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024
MAX_DOCX_ENTRY_BYTES = 15 * 1024 * 1024
_INLINE_IMAGE_RE = re.compile(rb"(?:^|[\s\r\n])BI\s.*?\sID[\s\r\n]", re.DOTALL)

OcrHandler = Callable[[bytes, str], str]
AsyncOrSyncOcrHandler = Callable[[bytes, str], str | Awaitable[str]]


class ResumeExtractionError(Exception):
    """Typed error raised when resume extraction fails and exception semantics are requested."""

    def __init__(
        self,
        error_code: str,
        message: str,
        *,
        extraction: ExtractedResumeText | None = None,
    ) -> None:
        super().__init__(message)
        self.error_code = error_code
        self.message = message
        self.extraction = extraction


def is_ocr_available() -> bool:
    """Return True when pytesseract, pdf2image, PIL, and the tesseract binary are available."""
    has_packages = all(
        importlib.util.find_spec(pkg) is not None
        for pkg in ("pytesseract", "pdf2image", "PIL")
    )
    if not has_packages:
        return False
    return shutil.which("tesseract") is not None


def _normalize_text(text: str) -> str:
    if not text:
        return ""
    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in normalized.split("\n")]
    joined = "\n".join(lines)
    joined = re.sub(r"\n{3,}", "\n\n", joined)
    return joined.strip()


def _finalize_extraction(
    raw_text: str,
    *,
    page_count: int | None,
    extraction_method: str,
    is_scanned: bool,
    ocr_attempted: bool,
    ocr_status: str,
    warnings: list[str] | None = None,
) -> ExtractedResumeText:
    normalized = _normalize_text(raw_text)
    scan_result = sanitize_untrusted_resume_text(normalized)
    all_warnings = list(warnings or [])
    if scan_result.is_flagged:
        all_warnings.append(
            "Potential prompt-injection patterns were detected and neutralized in extracted resume text."
        )

    return ExtractedResumeText(
        raw_text=scan_result.sanitized_text,
        char_count=len(scan_result.sanitized_text),
        page_count=page_count,
        extraction_method=extraction_method,  # type: ignore[arg-type]
        is_scanned=is_scanned,
        ocr_attempted=ocr_attempted,
        ocr_status=ocr_status,  # type: ignore[arg-type]
        warnings=all_warnings,
        error_code=None,
        error_message=None,
        prompt_injection_flags=scan_result.flags,
    )


def _error_result(
    *,
    error_code: str,
    error_message: str,
    page_count: int | None = None,
    extraction_method: str = "none",
    is_scanned: bool = False,
    ocr_attempted: bool = False,
    ocr_status: str = "not_needed",
    warnings: list[str] | None = None,
) -> ExtractedResumeText:
    return ExtractedResumeText(
        raw_text="",
        char_count=0,
        page_count=page_count,
        extraction_method=extraction_method,  # type: ignore[arg-type]
        is_scanned=is_scanned,
        ocr_attempted=ocr_attempted,
        ocr_status=ocr_status,  # type: ignore[arg-type]
        warnings=list(warnings or []),
        error_code=error_code,
        error_message=error_message,
        prompt_injection_flags=[],
    )


def _maybe_raise(result: ExtractedResumeText, raise_on_error: bool) -> ExtractedResumeText:
    if raise_on_error and result.error_code is not None:
        raise ResumeExtractionError(
            result.error_code,
            result.error_message or "Resume text extraction failed.",
            extraction=result,
        )
    return result


def _xobject_has_image(xobjects: Any, visited: set[int]) -> bool:
    """Recursively inspect /XObject dictionaries (including /Form subtrees) for /Image objects."""
    if xobjects is not None and hasattr(xobjects, "get_object"):
        xobjects = xobjects.get_object()
    if not isinstance(xobjects, dict):
        return False

    for obj in xobjects.values():
        resolved = obj.get_object() if hasattr(obj, "get_object") else obj
        obj_id = id(resolved)
        if obj_id in visited:
            continue
        visited.add(obj_id)
        if not isinstance(resolved, dict):
            continue
        subtype = str(resolved.get("/Subtype"))
        if subtype == "/Image":
            return True
        if subtype == "/Form":
            sub_resources = resolved.get("/Resources")
            if sub_resources is not None and hasattr(sub_resources, "get_object"):
                sub_resources = sub_resources.get_object()
            if isinstance(sub_resources, dict) and _xobject_has_image(
                sub_resources.get("/XObject"), visited
            ):
                return True
    return False


def _page_has_images(page: Any) -> bool:
    """Detect image XObjects (including inside Form XObjects) and inline images on a pypdf page."""
    try:
        resources = page.get("/Resources")
        if resources is not None and hasattr(resources, "get_object"):
            resources = resources.get_object()
        if isinstance(resources, dict) and _xobject_has_image(resources.get("/XObject"), set()):
            return True
    except Exception:
        pass

    try:
        if len(getattr(page, "images", [])) > 0:
            return True
    except Exception:
        pass

    try:
        contents = page.get_contents()
        if contents is not None:
            raw_stream = contents.get_data() if hasattr(contents, "get_data") else b""
            if isinstance(raw_stream, (bytes, bytearray)) and _INLINE_IMAGE_RE.search(bytes(raw_stream)):
                return True
    except Exception:
        pass

    return False


def _run_default_ocr(content: bytes) -> str:
    import pytesseract  # type: ignore[import-not-found]
    from pdf2image import convert_from_bytes  # type: ignore[import-not-found]

    images = convert_from_bytes(content)
    page_texts: list[str] = []
    for image in images:
        text = pytesseract.image_to_string(image) or ""
        if text.strip():
            page_texts.append(text.strip())
    return "\n\n".join(page_texts)


def _extract_docx_table_text(table: Any, seen_cells: set[int]) -> list[str]:
    lines: list[str] = []
    for row in table.rows:
        row_parts: list[str] = []
        for cell in row.cells:
            cell_id = id(cell._tc)
            if cell_id in seen_cells:
                continue
            seen_cells.add(cell_id)
            cell_paragraphs = [p.text.strip() for p in cell.paragraphs if p.text and p.text.strip()]
            if cell_paragraphs:
                row_parts.append(" ".join(cell_paragraphs))
            for nested in cell.tables:
                lines.extend(_extract_docx_table_text(nested, seen_cells))
        if row_parts:
            lines.append(" | ".join(row_parts))
    return lines


def _validate_docx_archive(filename: str, content: bytes) -> ExtractedResumeText | None:
    """Validate DOCX ZIP structure and uncompressed size limits to guard against zip bombs."""
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            infos = archive.infolist()
            if len(infos) > MAX_DOCX_ZIP_ENTRIES:
                return _error_result(
                    error_code="empty_or_corrupted_file",
                    error_message=f"DOCX file '{filename}' exceeds archive entry safety limit.",
                    extraction_method="none",
                )
            names = {info.filename for info in infos}
            if "word/document.xml" not in names:
                return _error_result(
                    error_code="empty_or_corrupted_file",
                    error_message=f"DOCX file '{filename}' is missing word/document.xml.",
                    extraction_method="none",
                )
            total_uncompressed = 0
            for info in infos:
                if info.file_size > MAX_DOCX_ENTRY_BYTES:
                    return _error_result(
                        error_code="empty_or_corrupted_file",
                        error_message=f"DOCX file '{filename}' exceeds uncompressed entry size safety limit.",
                        extraction_method="none",
                    )
                total_uncompressed += info.file_size
                if total_uncompressed > MAX_DOCX_UNCOMPRESSED_BYTES:
                    return _error_result(
                        error_code="empty_or_corrupted_file",
                        error_message=f"DOCX file '{filename}' exceeds uncompressed archive size safety limit.",
                        extraction_method="none",
                    )
    except (zipfile.BadZipFile, ValueError, OSError):
        return _error_result(
            error_code="empty_or_corrupted_file",
            error_message=f"DOCX file '{filename}' is corrupted or unreadable.",
            extraction_method="none",
        )
    return None


def _extract_docx_textboxes(document: Any) -> list[str]:
    """Extract paragraph text from Word drawing text boxes (w:txbxContent)."""
    txbx_lines: list[str] = []
    seen: set[str] = set()
    try:
        body = document.element.body
        for txbx in body.xpath(".//*[local-name()='txbxContent']"):
            for p_node in txbx.xpath("./*[local-name()='p']"):
                parts = [str(t) for t in p_node.xpath(".//*[local-name()='t']/text()") if str(t).strip()]
                line = "".join(parts).strip()
                if line and line not in seen:
                    seen.add(line)
                    txbx_lines.append(line)
    except Exception:
        pass
    return txbx_lines


def _extract_docx(filename: str, content: bytes) -> ExtractedResumeText:
    if not content.startswith((b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")):
        return _error_result(
            error_code="empty_or_corrupted_file",
            error_message=f"File '{filename}' is not a valid DOCX archive.",
            extraction_method="none",
        )

    archive_error = _validate_docx_archive(filename, content)
    if archive_error is not None:
        return archive_error

    try:
        document = Document(io.BytesIO(content))
    except (PackageNotFoundError, zipfile.BadZipFile, ValueError, KeyError, OSError) as exc:
        logger.warning("Corrupted DOCX extraction error for %s: %s", filename, type(exc).__name__)
        return _error_result(
            error_code="empty_or_corrupted_file",
            error_message=f"DOCX file '{filename}' is corrupted or unreadable.",
            extraction_method="none",
        )
    except Exception as exc:
        logger.warning("Unexpected DOCX extraction error for %s: %s", filename, type(exc).__name__)
        return _error_result(
            error_code="empty_or_corrupted_file",
            error_message=f"DOCX file '{filename}' could not be parsed.",
            extraction_method="none",
        )

    chunks: list[str] = []
    seen_header_footer: set[str] = set()
    seen_cells: set[int] = set()

    for section in document.sections:
        header_footer_containers = (
            section.header,
            section.first_page_header,
            section.even_page_header,
            section.footer,
            section.first_page_footer,
            section.even_page_footer,
        )
        for container in header_footer_containers:
            try:
                for para in container.paragraphs:
                    text = para.text.strip()
                    if text and text not in seen_header_footer:
                        seen_header_footer.add(text)
                        chunks.append(text)
                for table in container.tables:
                    for row_line in _extract_docx_table_text(table, seen_cells):
                        if row_line and row_line not in seen_header_footer:
                            seen_header_footer.add(row_line)
                            chunks.append(row_line)
            except Exception:
                continue

    for para in document.paragraphs:
        if para.text and para.text.strip():
            chunks.append(para.text.strip())

    for table in document.tables:
        chunks.extend(_extract_docx_table_text(table, seen_cells))

    chunks.extend(_extract_docx_textboxes(document))

    combined = "\n".join(chunks)
    if not combined.strip():
        return _error_result(
            error_code="empty_or_corrupted_file",
            error_message=f"DOCX file '{filename}' contains no extractable text.",
            extraction_method="python_docx",
        )

    return _finalize_extraction(
        combined,
        page_count=None,
        extraction_method="python_docx",
        is_scanned=False,
        ocr_attempted=False,
        ocr_status="not_needed",
    )


def _handle_ocr_result(
    ocr_text: str,
    *,
    page_count: int,
    fallback_text: str = "",
) -> ExtractedResumeText:
    if not ocr_text or not ocr_text.strip():
        return _error_result(
            error_code="scanned_pdf_ocr_failed",
            error_message="OCR ran on the scanned PDF but produced no readable text.",
            page_count=page_count,
            extraction_method="none",
            is_scanned=True,
            ocr_attempted=True,
            ocr_status="failed",
        )

    combined = ocr_text.strip()
    if fallback_text.strip():
        combined = f"{fallback_text.strip()}\n\n{combined}"

    return _finalize_extraction(
        combined,
        page_count=page_count,
        extraction_method="ocr",
        is_scanned=True,
        ocr_attempted=True,
        ocr_status="succeeded",
        warnings=["Text extracted using OCR fallback for scanned PDF."],
    )


def _prepare_pdf_extraction(
    filename: str,
    content: bytes,
) -> tuple[ExtractedResumeText | None, dict[str, Any] | None]:
    if not content.startswith(b"%PDF-"):
        return (
            _error_result(
                error_code="empty_or_corrupted_file",
                error_message=f"File '{filename}' does not have a valid PDF signature.",
                extraction_method="none",
            ),
            None,
        )

    try:
        reader = PdfReader(io.BytesIO(content))
    except (PdfReadError, ValueError, OSError, EOFError) as exc:
        logger.warning("Corrupted PDF error for %s: %s", filename, type(exc).__name__)
        return (
            _error_result(
                error_code="empty_or_corrupted_file",
                error_message=f"PDF file '{filename}' is corrupted or unreadable.",
                extraction_method="none",
            ),
            None,
        )
    except Exception as exc:
        logger.warning("Unexpected PDF open error for %s: %s", filename, type(exc).__name__)
        return (
            _error_result(
                error_code="empty_or_corrupted_file",
                error_message=f"PDF file '{filename}' could not be opened.",
                extraction_method="none",
            ),
            None,
        )

    if reader.is_encrypted:
        try:
            decrypt_status = reader.decrypt("")
        except Exception:
            decrypt_status = 0
        if not decrypt_status:
            return (
                _error_result(
                    error_code="password_protected_pdf",
                    error_message=f"PDF file '{filename}' is password-protected and cannot be read.",
                    extraction_method="pypdf",
                ),
                None,
            )

    try:
        page_count = len(reader.pages)
    except (FileNotDecryptedError, PdfReadError) as exc:
        return (
            _error_result(
                error_code="password_protected_pdf",
                error_message=f"PDF file '{filename}' is password-protected: {exc}",
                extraction_method="pypdf",
            ),
            None,
        )
    except Exception as exc:
        logger.warning("Failed reading PDF page count for %s: %s", filename, type(exc).__name__)
        return (
            _error_result(
                error_code="empty_or_corrupted_file",
                error_message=f"PDF file '{filename}' has unreadable page structure.",
                extraction_method="none",
            ),
            None,
        )

    if page_count == 0:
        return (
            _error_result(
                error_code="empty_or_corrupted_file",
                error_message=f"PDF file '{filename}' contains zero pages.",
                page_count=0,
                extraction_method="pypdf",
            ),
            None,
        )

    if page_count > MAX_PDF_PAGES:
        return (
            _error_result(
                error_code="pdf_page_limit_exceeded",
                error_message=f"PDF file '{filename}' has {page_count} pages, exceeding the {MAX_PDF_PAGES}-page resume safety limit.",
                page_count=page_count,
                extraction_method="pypdf",
            ),
            None,
        )

    page_texts: list[str] = []
    has_images = False
    warnings: list[str] = []

    try:
        for index, page in enumerate(reader.pages):
            if _page_has_images(page):
                has_images = True
            try:
                text = page.extract_text() or ""
            except FileNotDecryptedError:
                return (
                    _error_result(
                        error_code="password_protected_pdf",
                        error_message=f"PDF file '{filename}' is password-protected and cannot be read.",
                        page_count=page_count,
                        extraction_method="pypdf",
                    ),
                    None,
                )
            except Exception as exc:
                warnings.append(f"Page {index + 1} text extraction warning: {type(exc).__name__}")
                text = ""
            if text.strip():
                page_texts.append(text.strip())
    except PdfReadError:
        return (
            _error_result(
                error_code="empty_or_corrupted_file",
                error_message=f"PDF file '{filename}' is corrupted during page parsing.",
                page_count=page_count,
                extraction_method="none",
            ),
            None,
        )

    extracted_text = "\n\n".join(page_texts).strip()
    is_scanned = has_images and len(extracted_text) < MIN_SCANNED_TEXT_CHARS

    if is_scanned:
        return None, {
            "needs_ocr": True,
            "page_count": page_count,
            "extracted_text": extracted_text,
            "warnings": warnings,
        }

    if not extracted_text:
        return (
            _error_result(
                error_code="empty_or_corrupted_file",
                error_message=f"PDF file '{filename}' contains no extractable text.",
                page_count=page_count,
                extraction_method="pypdf",
                warnings=warnings,
            ),
            None,
        )

    return (
        _finalize_extraction(
            extracted_text,
            page_count=page_count,
            extraction_method="pypdf",
            is_scanned=False,
            ocr_attempted=False,
            ocr_status="not_needed",
            warnings=warnings,
        ),
        None,
    )


def _validate_file_input(filename: str, content: bytes) -> tuple[str | None, ExtractedResumeText | None]:
    if not content:
        return None, _error_result(
            error_code="empty_or_corrupted_file",
            error_message=f"File '{filename or 'resume'}' is empty.",
            extraction_method="none",
        )

    ext = Path(filename or "").suffix.lower()
    if ext not in {".pdf", ".docx"}:
        return None, _error_result(
            error_code="unsupported_file_type",
            error_message=f"Unsupported file extension '{ext or 'none'}'. Only PDF and DOCX are supported.",
            extraction_method="none",
        )
    return ext, None


def _ocr_unavailable_result(page_count: int, warnings: list[str]) -> ExtractedResumeText:
    return _error_result(
        error_code="scanned_pdf_ocr_unavailable",
        error_message=(
            "PDF appears to be scanned or image-based without selectable text, "
            "and OCR runtime dependencies are unavailable."
        ),
        page_count=page_count,
        extraction_method="none",
        is_scanned=True,
        ocr_attempted=True,
        ocr_status="unavailable",
        warnings=warnings,
    )


def _ocr_failed_result(
    filename: str,
    page_count: int,
    warnings: list[str],
    exc: Exception,
) -> ExtractedResumeText:
    return _error_result(
        error_code="scanned_pdf_ocr_failed",
        error_message=f"OCR fallback failed for scanned PDF '{filename}': {exc}",
        page_count=page_count,
        extraction_method="none",
        is_scanned=True,
        ocr_attempted=True,
        ocr_status="failed",
        warnings=warnings,
    )


def extract_resume_text(
    filename: str,
    content: bytes,
    *,
    ocr_handler: OcrHandler | None = None,
    raise_on_error: bool = False,
) -> ExtractedResumeText:
    """Extract and sanitize text from a PDF or DOCX resume, with scanned-PDF OCR fallback."""
    ext, input_error = _validate_file_input(filename, content)
    if input_error is not None:
        return _maybe_raise(input_error, raise_on_error)

    if ext == ".docx":
        return _maybe_raise(_extract_docx(filename, content), raise_on_error)

    immediate_result, ocr_context = _prepare_pdf_extraction(filename, content)
    if immediate_result is not None:
        return _maybe_raise(immediate_result, raise_on_error)

    assert ocr_context is not None
    page_count = int(ocr_context["page_count"])
    fallback_text = str(ocr_context["extracted_text"])

    if ocr_handler is None and not is_ocr_available():
        return _maybe_raise(
            _ocr_unavailable_result(page_count, ocr_context["warnings"]),
            raise_on_error,
        )

    try:
        ocr_text = ocr_handler(content, filename) if ocr_handler is not None else _run_default_ocr(content)
    except Exception as exc:
        logger.warning("OCR fallback failed for %s: %s", filename, type(exc).__name__)
        return _maybe_raise(
            _ocr_failed_result(filename, page_count, ocr_context["warnings"], exc),
            raise_on_error,
        )

    return _maybe_raise(
        _handle_ocr_result(ocr_text, page_count=page_count, fallback_text=fallback_text),
        raise_on_error,
    )


async def extract_resume_text_async(
    filename: str,
    content: bytes,
    *,
    ocr_handler: AsyncOrSyncOcrHandler | None = None,
    raise_on_error: bool = False,
) -> ExtractedResumeText:
    """Async wrapper for resume text extraction supporting sync or async OCR hooks."""
    ext, input_error = _validate_file_input(filename, content)
    if input_error is not None:
        return _maybe_raise(input_error, raise_on_error)

    if ext == ".docx":
        result = await asyncio.to_thread(_extract_docx, filename, content)
        return _maybe_raise(result, raise_on_error)

    immediate_result, ocr_context = await asyncio.to_thread(_prepare_pdf_extraction, filename, content)
    if immediate_result is not None:
        return _maybe_raise(immediate_result, raise_on_error)

    assert ocr_context is not None
    page_count = int(ocr_context["page_count"])
    fallback_text = str(ocr_context["extracted_text"])

    if ocr_handler is None and not is_ocr_available():
        return _maybe_raise(
            _ocr_unavailable_result(page_count, ocr_context["warnings"]),
            raise_on_error,
        )

    try:
        if ocr_handler is not None:
            raw_ocr = ocr_handler(content, filename)
            if inspect.isawaitable(raw_ocr):
                ocr_text = await raw_ocr
            else:
                ocr_text = raw_ocr
        else:
            ocr_text = await asyncio.to_thread(_run_default_ocr, content)
    except Exception as exc:
        logger.warning("Async OCR fallback failed for %s: %s", filename, type(exc).__name__)
        return _maybe_raise(
            _ocr_failed_result(filename, page_count, ocr_context["warnings"], exc),
            raise_on_error,
        )

    return _maybe_raise(
        _handle_ocr_result(ocr_text, page_count=page_count, fallback_text=fallback_text),
        raise_on_error,
    )
