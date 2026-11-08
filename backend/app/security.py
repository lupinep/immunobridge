"""Password hashing, session tokens and the FastAPI auth dependencies."""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import sqlite3
import threading
import time
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from . import config
from .database import get_conn

# scrypt parameters (stdlib, no extra dependency). ~16 MB memory per hash.
_N, _R, _P = 2**14, 8, 1


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P)
    return "scrypt${}${}${}${}${}".format(
        _N, _R, _P, base64.b64encode(salt).decode(), base64.b64encode(digest).decode()
    )


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, n, r, p, salt, digest = stored.split("$")
        if scheme != "scrypt":
            return False
        expected = base64.b64decode(digest)
        actual = hashlib.scrypt(
            password.encode(), salt=base64.b64decode(salt), n=int(n), r=int(r), p=int(p)
        )
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_session(conn: sqlite3.Connection, user_id: int) -> str:
    """Issue a random bearer token; only its SHA-256 is stored."""
    token = secrets.token_urlsafe(32)
    expires = datetime.now(timezone.utc) + timedelta(days=config.SESSION_DAYS)
    conn.execute(
        "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
        (_token_hash(token), user_id, expires.strftime("%Y-%m-%d %H:%M:%S")),
    )
    conn.execute(
        "UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?", (user_id,)
    )
    return token


def revoke_session(conn: sqlite3.Connection, token: str) -> None:
    conn.execute("DELETE FROM sessions WHERE token_hash = ?", (_token_hash(token),))


def public_user(row: sqlite3.Row | dict) -> dict:
    return {
        "id": row["id"],
        "username": row["username"],
        "full_name": row["full_name"],
        "facility": row["facility"],
        "role": row["role"],
        "must_change_password": bool(row["must_change_password"]),
    }


# ── Login throttling ─────────────────────────────────────────────────────────

class LoginThrottle:
    """Allow at most `limit` failed attempts per key inside `window` seconds."""

    def __init__(self, limit: int = 5, window: int = 600):
        self.limit, self.window = limit, window
        self._failures: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def _recent(self, key: str) -> list[float]:
        cutoff = time.monotonic() - self.window
        attempts = [t for t in self._failures.get(key, []) if t > cutoff]
        self._failures[key] = attempts
        return attempts

    def blocked(self, key: str) -> bool:
        with self._lock:
            return len(self._recent(key)) >= self.limit

    def fail(self, key: str) -> None:
        with self._lock:
            self._recent(key).append(time.monotonic())

    def reset(self, key: str) -> None:
        with self._lock:
            self._failures.pop(key, None)


login_throttle = LoginThrottle()


# ── Dependencies ─────────────────────────────────────────────────────────────

_bearer = HTTPBearer(auto_error=False)


def bearer_token(credentials: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> str:
    if credentials is None or not credentials.credentials:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in.")
    return credentials.credentials


# Allowed while someone still has the temporary password their supervisor gave them.
_TEMPORARY_PASSWORD_PATHS = {"/api/auth/me", "/api/auth/password", "/api/auth/logout"}


def current_user(
    request: Request,
    token: str = Depends(bearer_token),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    row = conn.execute(
        """
        SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > CURRENT_TIMESTAMP AND u.is_active = 1
        """,
        (_token_hash(token),),
    ).fetchone()
    if row is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Your session has expired. Please sign in again.")
    if row["must_change_password"] and request.url.path not in _TEMPORARY_PASSWORD_PATHS:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Please choose your own password first.")
    return dict(row)


ROLES = ("worker", "reviewer", "supervisor")


def can_review(user: dict) -> bool:
    """Reviewers check translations; supervisors can do everything."""
    return user["role"] in ("reviewer", "supervisor")


def require_reviewer(user: dict = Depends(current_user)) -> dict:
    if not can_review(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only a reviewer or supervisor can do this.")
    return user


def require_supervisor(user: dict = Depends(current_user)) -> dict:
    if user["role"] != "supervisor":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only a supervisor can do this.")
    return user
