"""Schemas for public contact inquiry submissions."""

from __future__ import annotations

import re
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

_EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class ContactSubmissionRequest(BaseModel):
    """Validated payload for POST /api/v1/contact."""

    name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=254)
    company: str | None = Field(default=None, max_length=120)
    message: str = Field(..., min_length=10, max_length=2000)
    website: str | None = Field(default="", max_length=200)

    @field_validator("name", "message", mode="before")
    @classmethod
    def strip_required_text(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator("email", mode="before")
    @classmethod
    def validate_email_format(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        cleaned = value.strip().lower()
        if not _EMAIL_PATTERN.fullmatch(cleaned):
            raise ValueError("Please provide a valid email address.")
        return cleaned

    @field_validator("company", mode="before")
    @classmethod
    def normalize_optional_company(cls, value: object) -> object:
        if value is None:
            return None
        if isinstance(value, str):
            cleaned = value.strip()
            return cleaned or None
        return value


class ContactSubmissionResponse(BaseModel):
    """Response envelope returned after storing or honeypot-dropping an inquiry."""

    status: Literal["received", "accepted"]
    id: UUID | None = None
    message: str
