"""
Accounts. Three roles:

* worker      - uses the translator
* reviewer    - a Hausa speaker who checks translations and records voices
* supervisor  - everything, plus the team, insights and evaluations

Signing up is only possible once, to create the first (supervisor) account on
a new server. After that the supervisor adds people from the Team page, and
anyone given a temporary password must choose their own at first sign-in.
"""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Request, status

from ..database import get_conn
from ..schemas import LoginRequest, PasswordChange, PasswordReset, RegisterRequest, UserCreate, UserUpdate
from ..security import (
    _token_hash as _hash_of,
    bearer_token,
    create_session,
    current_user,
    hash_password,
    login_throttle,
    public_user,
    require_supervisor,
    revoke_session,
    verify_password,
)

router = APIRouter(prefix="/api", tags=["auth"])


def _has_users(conn: sqlite3.Connection) -> bool:
    return conn.execute("SELECT 1 FROM users LIMIT 1").fetchone() is not None


@router.get("/auth/config")
def auth_config(conn: sqlite3.Connection = Depends(get_conn)) -> dict:
    return {"setup_required": not _has_users(conn)}


@router.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register(body: RegisterRequest, conn: sqlite3.Connection = Depends(get_conn)) -> dict:
    """One-time setup: create the supervisor account on an empty server."""
    if _has_users(conn):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Accounts are created by your supervisor.")
    cursor = conn.execute(
        "INSERT INTO users (username, full_name, facility, role, password_hash) VALUES (?, ?, ?, 'supervisor', ?)",
        (body.username, body.full_name, body.facility or None, hash_password(body.password)),
    )
    token = create_session(conn, cursor.lastrowid)
    user = conn.execute("SELECT * FROM users WHERE id = ?", (cursor.lastrowid,)).fetchone()
    conn.commit()
    return {"token": token, "user": public_user(user)}


@router.post("/auth/login")
def login(body: LoginRequest, request: Request, conn: sqlite3.Connection = Depends(get_conn)) -> dict:
    username = body.username.strip().lower()
    key = f"{request.client.host if request.client else '-'}:{username}"
    if login_throttle.blocked(key):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many attempts. Try again in 10 minutes.")

    user = conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
    if user is None or not user["is_active"] or not verify_password(body.password, user["password_hash"]):
        login_throttle.fail(key)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong username or password.")

    login_throttle.reset(key)
    token = create_session(conn, user["id"])
    conn.commit()
    return {"token": token, "user": public_user(user)}


@router.get("/auth/me")
def me(user: dict = Depends(current_user)) -> dict:
    return public_user(user)


@router.post("/auth/password")
def change_password(
    body: PasswordChange,
    request: Request,
    user: dict = Depends(current_user),
    token: str = Depends(bearer_token),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    key = f"password:{user['id']}"
    if login_throttle.blocked(key):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many attempts. Try again in 10 minutes.")
    if not verify_password(body.current_password, user["password_hash"]):
        login_throttle.fail(key)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Your current password is not correct.")
    if body.new_password == body.current_password:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Choose a password different from the old one.")
    login_throttle.reset(key)
    conn.execute(
        "UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?",
        (hash_password(body.new_password), user["id"]),
    )
    # Sign out every other device; keep this one.
    revoke_session(conn, token)
    new_token = create_session(conn, user["id"])
    conn.execute("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?", (user["id"], _hash_of(new_token)))
    conn.commit()
    fresh = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
    return {"token": new_token, "user": public_user(fresh)}


@router.post("/auth/logout")
def logout(token: str = Depends(bearer_token), conn: sqlite3.Connection = Depends(get_conn)) -> dict:
    revoke_session(conn, token)
    conn.commit()
    return {"ok": True}


def _member(row) -> dict:
    return {
        **public_user(row),
        "is_active": bool(row["is_active"]),
        "last_login_at": row["last_login_at"],
        "translations": row["translations"],
    }


_MEMBERS_SQL = """
    SELECT u.*, (SELECT COUNT(*) FROM translation_logs l WHERE l.user_id = u.id) AS translations
      FROM users u
"""


@router.get("/users")
def list_users(_: dict = Depends(require_supervisor), conn: sqlite3.Connection = Depends(get_conn)) -> list[dict]:
    rows = conn.execute(
        _MEMBERS_SQL + " ORDER BY u.is_active DESC, u.role = 'supervisor' DESC, u.role = 'reviewer' DESC, u.full_name"
    ).fetchall()
    return [_member(r) for r in rows]


@router.post("/users", status_code=status.HTTP_201_CREATED)
def add_user(body: UserCreate, _: dict = Depends(require_supervisor), conn: sqlite3.Connection = Depends(get_conn)) -> dict:
    """Create an account for someone (e.g. a reviewer) and hand them the username and password."""
    if conn.execute("SELECT 1 FROM users WHERE username = ?", (body.username,)).fetchone():
        raise HTTPException(status.HTTP_409_CONFLICT, "That username is already taken.")
    cursor = conn.execute(
        """
        INSERT INTO users (username, full_name, facility, role, password_hash, must_change_password)
        VALUES (?, ?, ?, ?, ?, 1)
        """,
        (body.username, body.full_name, body.facility or None, body.role, hash_password(body.password)),
    )
    conn.commit()
    return _member(conn.execute(_MEMBERS_SQL + " WHERE u.id = ?", (cursor.lastrowid,)).fetchone())


@router.patch("/users/{user_id}")
def update_user(
    user_id: int,
    body: UserUpdate,
    me: dict = Depends(require_supervisor),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    """Change someone's role, or switch their account off/on."""
    if user_id == me["id"]:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You cannot change your own role or switch off your own account.")
    if conn.execute("SELECT 1 FROM users WHERE id = ?", (user_id,)).fetchone() is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found.")
    if body.role is not None:
        conn.execute("UPDATE users SET role = ? WHERE id = ?", (body.role, user_id))
    if body.is_active is not None:
        conn.execute("UPDATE users SET is_active = ? WHERE id = ?", (int(body.is_active), user_id))
        if not body.is_active:
            conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))  # signs them out everywhere
    conn.commit()
    return _member(conn.execute(_MEMBERS_SQL + " WHERE u.id = ?", (user_id,)).fetchone())


@router.post("/users/{user_id}/reset-password")
def reset_password(
    user_id: int,
    body: PasswordReset,
    me: dict = Depends(require_supervisor),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    """Give someone a new temporary password (they must change it at next sign-in)."""
    if user_id == me["id"]:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Use 'Change password' in your profile instead.")
    if conn.execute("SELECT 1 FROM users WHERE id = ?", (user_id,)).fetchone() is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found.")
    conn.execute(
        "UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?",
        (hash_password(body.password), user_id),
    )
    conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
    conn.commit()
    return _member(conn.execute(_MEMBERS_SQL + " WHERE u.id = ?", (user_id,)).fetchone())
