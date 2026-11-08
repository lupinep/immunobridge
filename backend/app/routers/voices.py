"""
Hausa voice clips: generate them ahead of time, and let phones download them
for offline use, so a household never hears a robotic fallback voice.
"""

from __future__ import annotations

import sqlite3
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query

from .. import config
from ..database import get_conn
from ..security import current_user, require_supervisor
from ..services import speech

router = APIRouter(prefix="/api/voices", tags=["voices"])

Voice = Literal["female", "male"]


def _worker_phrases(conn: sqlite3.Connection, include_unchecked: bool) -> list[sqlite3.Row]:
    """Hausa that a health worker plays to households."""
    checked = "" if include_unchecked else "AND is_verified = 1"
    return conn.execute(
        f"""
        SELECT id, hausa, audio_url FROM phrases
         WHERE direction = 'en_to_ha' AND hausa IS NOT NULL {checked}
         ORDER BY is_verified DESC, usage_count DESC, id
        """  # noqa: S608
    ).fetchall()


def _pending(conn: sqlite3.Connection, voice: str, include_unchecked: bool) -> tuple[list[str], int]:
    """Phrases with no Hausa-speaker recording and no saved clip for `voice`."""
    rows = [r for r in _worker_phrases(conn, include_unchecked) if not r["audio_url"]]
    texts = list(dict.fromkeys(r["hausa"] for r in rows))
    return [t for t in texts if not speech.is_cached(conn, t, "ha", voice)], len(texts)


@router.get("/status")
def status(
    voice: Voice = "female",
    include_unchecked: bool = True,
    _: dict = Depends(require_supervisor),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    pending, total = _pending(conn, voice, include_unchecked)
    return {"voice": voice, "ready": total - len(pending), "total": total, "available": config.elevenlabs_ready()}


@router.post("/prepare")
def prepare(
    voice: Voice = "female",
    include_unchecked: bool = True,
    limit: int = Query(3, ge=1, le=10),
    _: dict = Depends(require_supervisor),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    """Create up to `limit` clips per call; the app calls repeatedly to show progress."""
    if not config.elevenlabs_ready():
        raise HTTPException(503, "Add ELEVENLABS_API_KEY to the server first.")
    pending, total = _pending(conn, voice, include_unchecked)
    failed = 0
    for text in pending[:limit]:
        url, _cached = speech.synthesize(conn, text, "ha", voice)
        conn.commit()
        failed += url is None
    if pending and failed == min(limit, len(pending)):
        raise HTTPException(502, "ElevenLabs did not return audio. Check the key, credits and voice ID.")
    remaining, _ = _pending(conn, voice, include_unchecked)
    return {"voice": voice, "ready": total - len(remaining), "total": total, "remaining": len(remaining)}


@router.get("/manifest")
def manifest(
    voice: Voice = "female",
    _: dict = Depends(current_user),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    """Every Hausa clip a phone should keep for offline use: Hausa-speaker
    recordings first, otherwise the saved ElevenLabs clip for `voice`.
    Nothing is generated here, so this never spends ElevenLabs credits."""
    items, missing = [], 0
    for row in _worker_phrases(conn, include_unchecked=True):
        if row["audio_url"]:
            items.append({"phrase_id": row["id"], "text": row["hausa"], "url": row["audio_url"], "kind": "native"})
            continue
        url = speech.cached_url(conn, row["hausa"], "ha", voice)
        if url:
            items.append({"phrase_id": row["id"], "text": row["hausa"], "url": url, "kind": "voice"})
        else:
            missing += 1
    return {"voice": voice, "items": items, "missing": missing}
