"""Text cleaning and structure-aware resume chunking for RAG ingestion."""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass

from app.rag.base import TextChunk

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_ZERO_WIDTH_BIDI_RE = re.compile(r"[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]")
_INLINE_SPACES_RE = re.compile(r"[^\S\n]+")
_EXCESS_BLANK_LINES_RE = re.compile(r"\n{3,}")
_SECTION_HEADER_RE = re.compile(
    r"^(?:#{1,3}\s*)?(summary|objective|profile|about|experience|work experience|"
    r"employment|professional experience|skills|technical skills|core competencies|"
    r"technologies|education|projects|selected projects|key projects|"
    r"certifications|licenses|awards|publications|languages|volunteer(?:ing)?)"
    r"\s*:?\s*$",
    re.IGNORECASE,
)


def estimate_token_count(text: str) -> int:
    """Lightweight deterministic token estimate (~4 chars/token)."""
    cleaned = (text or "").strip()
    if not cleaned:
        return 0
    return max(1, (len(cleaned) + 3) // 4)


def compute_content_hash(text: str) -> str:
    """Return a stable 16-hex-character SHA-256 fingerprint for chunk content."""
    return hashlib.sha256((text or "").encode("utf-8")).hexdigest()[:16]


def clean_resume_text(text: str) -> str:
    """Normalize line endings, collapse excess whitespace, and strip hidden/control chars."""
    if not text:
        return ""

    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
    normalized = _CONTROL_CHARS_RE.sub("", normalized)
    normalized = _ZERO_WIDTH_BIDI_RE.sub("", normalized)

    cleaned_lines: list[str] = []
    for raw_line in normalized.split("\n"):
        line = _INLINE_SPACES_RE.sub(" ", raw_line).strip()
        cleaned_lines.append(line)

    joined = "\n".join(cleaned_lines)
    joined = _EXCESS_BLANK_LINES_RE.sub("\n\n", joined)
    return joined.strip()


def _detect_section_header(line: str) -> str | None:
    stripped = line.strip()
    if not stripped or len(stripped) > 64:
        return None
    if _SECTION_HEADER_RE.match(stripped):
        return re.sub(r"^#{1,3}\s*", "", stripped).rstrip(":").strip().upper()
    return None


@dataclass(frozen=True)
class _Block:
    section: str
    text: str
    char_start: int
    char_end: int


def _split_oversized_text(text: str, max_len: int, overlap: int) -> list[tuple[str, int, int]]:
    """Split an oversized block near whitespace boundaries with deterministic overlap."""
    results: list[tuple[str, int, int]] = []
    total = len(text)
    if total <= max_len:
        return [(text, 0, total)]

    step = max(1, max_len - overlap)
    start = 0
    while start < total:
        end = min(start + max_len, total)
        if end < total:
            # Prefer breaking on a newline or space within the final third of the window
            search_floor = start + (max_len // 2)
            break_pos = max(text.rfind("\n", search_floor, end), text.rfind(" ", search_floor, end))
            if break_pos > start:
                end = break_pos
        piece = text[start:end].strip()
        if piece:
            leading_ws = len(text[start:end]) - len(text[start:end].lstrip())
            actual_start = start + leading_ws
            actual_end = actual_start + len(piece)
            results.append((piece, actual_start, actual_end))
        if end >= total:
            break
        next_start = max(start + 1, end - overlap)
        if next_start <= start:
            next_start = start + step
        start = next_start
    return results


class StructureAwareResumeChunker:
    """Structure-aware resume chunker preserving section headers, paragraph breaks, and offsets."""

    def __init__(self, chunk_size: int = 1000, overlap: int = 150) -> None:
        if chunk_size <= 0:
            raise ValueError("chunk_size must be positive")
        if overlap < 0 or overlap >= chunk_size:
            raise ValueError("overlap must be >= 0 and < chunk_size")
        self.chunk_size = chunk_size
        self.overlap = overlap

    def _extract_blocks(self, cleaned: str) -> list[_Block]:
        """Group cleaned resume text into paragraph/section blocks with character offsets."""
        blocks: list[_Block] = []
        current_section = "GENERAL"
        cursor = 0
        lines = cleaned.split("\n")

        buffer_lines: list[str] = []
        buffer_start = 0

        def _flush_buffer(end_offset: int) -> None:
            nonlocal buffer_lines
            if not buffer_lines:
                return
            block_text = "\n".join(buffer_lines).strip()
            if block_text:
                blocks.append(
                    _Block(
                        section=current_section,
                        text=block_text,
                        char_start=buffer_start,
                        char_end=max(buffer_start + len(block_text), end_offset),
                    )
                )
            buffer_lines = []

        for idx, line in enumerate(lines):
            line_start = cursor
            line_end = line_start + len(line)
            next_cursor = line_end + (1 if idx < len(lines) - 1 else 0)

            detected = _detect_section_header(line)
            if detected is not None:
                _flush_buffer(line_start)
                current_section = detected
                buffer_start = line_start
                buffer_lines = [line]
            elif not line.strip():
                _flush_buffer(line_start)
            else:
                if not buffer_lines:
                    buffer_start = line_start
                buffer_lines.append(line)

            cursor = next_cursor

        _flush_buffer(len(cleaned))
        return blocks

    def chunk(self, text: str) -> list[TextChunk]:
        cleaned = clean_resume_text(text)
        if not cleaned:
            return []

        blocks = self._extract_blocks(cleaned)
        if not blocks:
            return []

        raw_chunks: list[tuple[str, str, int, int]] = []
        acc_texts: list[str] = []
        acc_section = blocks[0].section
        acc_start = blocks[0].char_start
        acc_end = blocks[0].char_end

        def _flush_acc() -> None:
            nonlocal acc_texts
            if not acc_texts:
                return
            joined = "\n\n".join(acc_texts).strip()
            if joined:
                raw_chunks.append((acc_section, joined, acc_start, acc_end))
            acc_texts = []

        for block in blocks:
            # Flush on section transition so chunks stay semantically cohesive when non-trivial
            current_len = sum(len(p) for p in acc_texts) + max(0, (len(acc_texts) - 1) * 2)
            if acc_texts and block.section != acc_section and current_len >= max(120, self.chunk_size // 3):
                _flush_acc()

            if len(block.text) > self.chunk_size:
                _flush_acc()
                parts = _split_oversized_text(block.text, self.chunk_size, self.overlap)
                for part_text, rel_start, rel_end in parts:
                    raw_chunks.append(
                        (
                            block.section,
                            part_text,
                            block.char_start + rel_start,
                            block.char_start + rel_end,
                        )
                    )
                continue

            candidate_len = current_len + (2 if acc_texts else 0) + len(block.text)
            if acc_texts and candidate_len > self.chunk_size:
                _flush_acc()
                # Carry tail overlap context if previous block fits comfortably
                if self.overlap > 0:
                    prev_text = raw_chunks[-1][1]
                    tail = prev_text[-self.overlap :].lstrip()
                    if tail and len(tail) + 2 + len(block.text) <= self.chunk_size:
                        acc_texts = [tail, block.text]
                        acc_section = block.section
                        acc_start = max(0, block.char_start - len(tail))
                        acc_end = block.char_end
                        continue

            if not acc_texts:
                acc_section = block.section
                acc_start = block.char_start
            acc_texts.append(block.text)
            acc_end = block.char_end

        _flush_acc()

        chunks: list[TextChunk] = []
        for index, (section, content, char_start, char_end) in enumerate(raw_chunks):
            chunks.append(
                TextChunk(
                    chunk_index=index,
                    content=content,
                    metadata={
                        "section": section,
                        "char_start": char_start,
                        "char_end": max(char_end, char_start + len(content)),
                        "token_estimate": estimate_token_count(content),
                        "content_hash": compute_content_hash(content),
                    },
                )
            )
        return chunks
