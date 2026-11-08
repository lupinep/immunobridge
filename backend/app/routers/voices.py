"""Generate ElevenLabs audio for checked phrases ahead of time (e.g. before a demo)."""

from __future__ import annotations

import sqlite3
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query

from .. import config
from ..database import get_conn
from ..security import require_supervisor
from ..services import speech

router = APIRouter(prefix="/api/voices", tags=["voices"])

Voice = Literal["female", "male"]


def _pending(conn: sqlite3.Connection, voice: str) -> tuple[list[str], int]:
    """Checked worker phrases with no native recording and no saved clip for `voice`."""
    rows = conn.execute(
        """
        SELECT DISTINCT hausa FROM phrases
         WHERE is_verified = 1 AND direction = 'en_to_ha' AND hausa IS NOT NULL AND audio_url IS NULL
         ORDER BY usage_count DESC, id
        """
    ).fetchall()
    texts = [r["hausa"] for r in rows]
    return [t for t in texts if not speech.is_cached(conn, t, "ha", voice)], len(texts)


@router.get("/status")
def status(voice: Voice = "female", _: dict = Depends(require_supervisor), conn: sqlite3.Connection = Depends(get_conn)) -> dict:
    pending, total = _pending(conn, voice)
    return {"voice": voice, "ready": total - len(pending), "total": total, "available": config.elevenlabs_ready()}


@router.post("/prepare")
def prepare(
    voice: Voice = "female",
    limit: int = Query(3, ge=1, le=10),
    _: dict = Depends(require_supervisor),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    """Create up to `limit` clips per call; the app calls repeatedly to show progress."""
    if not config.elevenlabs_ready():
        raise HTTPException(503, "Add ELEVENLABS_API_KEY to the server first.")
    pending, total = _pending(conn, voice)
    failed = 0
    for text in pending[:limit]:
        url, _cached = speech.synthesize(conn, text, "ha", voice)
        conn.commit()
        failed += url is None
    if failed == min(limit, len(pending)) and pending:
        raise HTTPException(502, "ElevenLabs did not return audio. Check the key, credits and voice ID.")
    remaining, _ = _pending(conn, voice)
    return {"voice": voice, "ready": total - len(remaining), "total": total, "remaining": len(remaining)}
