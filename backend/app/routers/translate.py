from __future__ import annotations

import sqlite3
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile

from .. import config, translation
from ..database import get_conn
from ..schemas import TranslateRequest, TTSRequest
from ..security import current_user
from ..services import groq_client, speech
from ..uploads import read_audio

router = APIRouter(prefix="/api", tags=["translation"])


@router.post("/translate")
def translate(
    body: TranslateRequest,
    user: dict = Depends(current_user),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    if body.source_lang == body.target_lang:
        raise HTTPException(422, "Source and target language must differ.")
    result = translation.translate(conn, body.text, body.source_lang, body.target_lang, body.mode, user["id"])
    conn.commit()
    return result


@router.post("/transcribe")
def transcribe(
    file: UploadFile = File(...),
    language: Optional[str] = Form(None),
    _: dict = Depends(current_user),
) -> dict:
    if not config.groq_ready():
        raise HTTPException(503, "Voice input needs GROQ_API_KEY on the server. Type the message instead.")
    text = groq_client.transcribe(read_audio(file), file.filename or "audio.webm", language)
    if text is None:
        raise HTTPException(502, "Could not transcribe the recording. Please try again or type it.")
    return {"text": text, "language": language}


@router.post("/tts")
def text_to_speech(
    body: TTSRequest,
    _: dict = Depends(current_user),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    # ElevenLabs is used for Hausa only: that is what the household hears and
    # where voice quality matters. English/Pidgin use the phone's own voice,
    # which keeps the paid credits for Hausa.
    # Generated audio is stored in tts_cache, never as a phrase's audio_url
    # (that field is reserved for human native recordings).
    if body.language != "ha":
        return {"audio_url": None, "fallback": "browser_tts"}
    url, from_cache = speech.synthesize(conn, body.text, body.language, body.voice)
    conn.commit()
    if not url:
        return {"audio_url": None, "fallback": "browser_tts"}
    return {"audio_url": url, "cached": from_cache}


@router.get("/history")
def history(
    limit: int = Query(20, ge=1, le=100),
    user: dict = Depends(current_user),
    conn: sqlite3.Connection = Depends(get_conn),
) -> list[dict]:
    rows = conn.execute(
        """
        SELECT id, source_text, translated_text, source_lang, target_lang, source_type, latency_ms, created_at
          FROM translation_logs WHERE user_id = ? ORDER BY id DESC LIMIT ?
        """,
        (user["id"], limit),
    ).fetchall()
    return [dict(r) for r in rows]
