"""Password hashing (argon2) and JWT issuing/verification (HS256)."""

from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import (
    Argon2Error,
    InvalidHash,
    VerificationError,
    VerifyMismatchError,
)

from app.config import settings

_hasher = PasswordHasher()


class TokenError(Exception):
    """Raised when a JWT is invalid, expired, or of the wrong type."""


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        _hasher.verify(password_hash, password)
        return True
    except (VerifyMismatchError, VerificationError, InvalidHash, Argon2Error):
        return False


def _create_token(user_id: int, token_type: str, ttl_seconds: int) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "type": token_type,
        "iat": now,
        "exp": now + timedelta(seconds=ttl_seconds),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def create_access_token(user_id: int) -> str:
    return _create_token(user_id, "access", settings.jwt_access_ttl_seconds)


def create_refresh_token(user_id: int) -> str:
    return _create_token(user_id, "refresh", settings.jwt_refresh_ttl_seconds)


def decode_token(token: str, expected_type: str) -> int:
    """Validate a JWT of the expected type and return its user id."""
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError as exc:
        raise TokenError(str(exc)) from exc
    if payload.get("type") != expected_type:
        raise TokenError("Unexpected token type")
    try:
        return int(payload["sub"])
    except (KeyError, ValueError) as exc:
        raise TokenError("Invalid subject claim") from exc
