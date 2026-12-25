"""Symmetric Fernet encryption helper for sensitive integration tokens."""

from __future__ import annotations

from cryptography.fernet import Fernet, InvalidToken


class CryptoError(RuntimeError):
    """Raised when token encryption/decryption key is missing, invalid, or data is corrupted."""


def _build_fernet(key: str) -> Fernet:
    cleaned = (key or "").strip()
    if not cleaned:
        raise CryptoError("TOKEN_ENCRYPTION_KEY is required for OAuth token encryption.")
    try:
        return Fernet(cleaned.encode("ascii"))
    except Exception as exc:
        raise CryptoError("TOKEN_ENCRYPTION_KEY must be a valid 32-byte URL-safe base64 Fernet key.") from exc


def encrypt_secret(plaintext: str, *, key: str) -> str:
    """Encrypt a plaintext secret into a UTF-8 Fernet token string."""
    if not isinstance(plaintext, str) or not plaintext:
        raise CryptoError("Cannot encrypt an empty secret.")
    fernet = _build_fernet(key)
    return fernet.encrypt(plaintext.encode("utf-8")).decode("ascii")


def decrypt_secret(ciphertext: str, *, key: str) -> str:
    """Decrypt a UTF-8 Fernet token string back to plaintext."""
    if not isinstance(ciphertext, str) or not ciphertext:
        raise CryptoError("Cannot decrypt an empty ciphertext.")
    fernet = _build_fernet(key)
    try:
        return fernet.decrypt(ciphertext.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError) as exc:
        raise CryptoError("Stored OAuth token could not be decrypted.") from exc
