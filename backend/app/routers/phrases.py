"""Phrasebook: the SQLite translation cache, its review workflow and native voice clips."""

from __future__ import annotations

import sqlite3
import time
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile

from .. import config
from ..database import get_conn
from ..schemas import PhraseCreate, PhraseUpdate
from ..security import can_review, current_user, require_supervisor
from ..seed_phrases import TOPICS
from ..uploads import audio_extension, read_audio, remove_local_audio

router = APIRouter(prefix="/api/phrases", tags=["phrases"])


def _get(conn: sqlite3.Connection, phrase_id: int) -> dict:
    row = conn.execute("SELECT * FROM phrases WHERE id = ?", (phrase_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "Phrase not found.")
    return dict(row)


def _topic(value: str) -> str:
    if value not in TOPICS:
        raise HTTPException(422, f"Unknown topic '{value}'.")
    return value


@router.get("/topics")
def topics(_: dict = Depends(current_user)) -> dict:
    return TOPICS


@router.get("")
def list_phrases(
    direction: Optional[str] = Query(None),
    _: dict = Depends(current_user),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    if direction:
        rows = conn.execute("SELECT * FROM phrases WHERE direction = ? ORDER BY id", (direction,)).fetchall()
    else:
        rows = conn.execute("SELECT * FROM phrases ORDER BY id").fetchall()
    phrases = [dict(r) for r in rows]
    return {"phrases": phrases, "total": len(phrases)}


@router.post("", status_code=201)
def create_phrase(
    body: PhraseCreate,
    user: dict = Depends(current_user),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    checked = can_review(user)
    cursor = conn.execute(
        """
        INSERT INTO phrases
            (english, hausa, pidgin, direction, category, topic, origin, is_verified, created_by, verified_by)
        VALUES (?, ?, ?, ?, ?, ?, 'manual', ?, ?, ?)
        """,
        (
            body.english.strip(), body.hausa.strip(), (body.pidgin or "").strip() or None,
            body.direction,
            "worker_to_household" if body.direction == "en_to_ha" else "household_to_worker",
            _topic(body.topic),
            int(checked), user["id"], user["id"] if checked else None,
        ),
    )
    conn.commit()
    return _get(conn, cursor.lastrowid)


@router.put("/{phrase_id}")
def update_phrase(
    phrase_id: int,
    body: PhraseUpdate,
    user: dict = Depends(current_user),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    _get(conn, phrase_id)
    reviewer = can_review(user)
    if body.is_verified is not None and not reviewer:
        raise HTTPException(403, "Only a reviewer or supervisor can mark translations as checked.")

    fields: dict = {}
    for name in ("english", "hausa", "pidgin"):
        value = getattr(body, name)
        if value is not None:
            fields[name] = value.strip() or None
    if body.topic is not None:
        fields["topic"] = _topic(body.topic)

    if body.is_verified is not None:
        fields["is_verified"] = int(body.is_verified)
        fields["verified_by"] = user["id"] if body.is_verified else None
    elif fields and not reviewer:
        # A worker's correction goes back into the review queue.
        fields["is_verified"] = 0
        fields["verified_by"] = None

    if fields:
        assignments = ", ".join(f"{name} = ?" for name in fields)
        conn.execute(
            f"UPDATE phrases SET {assignments}, updated_at = CURRENT_TIMESTAMP WHERE id = ?",  # noqa: S608
            (*fields.values(), phrase_id),
        )
        conn.commit()
    return _get(conn, phrase_id)


@router.delete("/{phrase_id}")
def delete_phrase(
    phrase_id: int,
    _: dict = Depends(require_supervisor),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    phrase = _get(conn, phrase_id)
    conn.execute("DELETE FROM phrases WHERE id = ?", (phrase_id,))
    conn.commit()
    remove_local_audio(phrase["audio_url"])
    return {"ok": True}


def _store_audio(conn: sqlite3.Connection, phrase_id: int, file: UploadFile) -> dict:
    phrase = _get(conn, phrase_id)
    data = read_audio(file)
    filename = f"phrase_{phrase_id}_{int(time.time() * 1000)}{audio_extension(file.filename)}"
    config.AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    (config.AUDIO_DIR / filename).write_bytes(data)
    conn.execute(
        "UPDATE phrases SET audio_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        (f"/static/audio/{filename}", phrase_id),
    )
    conn.commit()
    remove_local_audio(phrase["audio_url"])
    return _get(conn, phrase_id)


@router.post("/{phrase_id}/upload-audio")
def upload_audio(
    phrase_id: int,
    file: UploadFile = File(...),
    _: dict = Depends(current_user),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    """Attach a native human Hausa recording (uploaded file)."""
    return _store_audio(conn, phrase_id, file)


@router.post("/{phrase_id}/record-audio")
def record_audio(
    phrase_id: int,
    file: UploadFile = File(...),
    _: dict = Depends(current_user),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    """Attach a native human Hausa recording (recorded in the browser)."""
    return _store_audio(conn, phrase_id, file)


@router.delete("/{phrase_id}/audio")
def delete_audio(
    phrase_id: int,
    _: dict = Depends(current_user),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    phrase = _get(conn, phrase_id)
    conn.execute("UPDATE phrases SET audio_url = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?", (phrase_id,))
    conn.commit()
    remove_local_audio(phrase["audio_url"])
    return _get(conn, phrase_id)
