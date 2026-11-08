"""
ElevenLabs text-to-speech with a permanent cache.

Every generated clip is stored on disk and recorded in the `tts_cache` table,
keyed by (model, voice, language, text). Asking for the same sentence again is
served from the cache and never calls ElevenLabs a second time.
"""

from __future__ import annotations

import hashlib
import logging
import sqlite3

from .. import config

log = logging.getLogger(__name__)

VOICES = ("female", "male")


def voice_id(voice: str) -> str:
    """The ElevenLabs voice for 'female'/'male'; falls back to the other one if unset."""
    other = "male" if voice == "female" else "female"
    return config.ELEVENLABS_VOICES.get(voice) or config.ELEVENLABS_VOICES.get(other) or config.ELEVENLABS_FALLBACK_VOICE


def _cache_key(text: str, language: str, voice: str) -> str:
    raw = f"{config.ELEVENLABS_MODEL_ID}|{voice_id(voice)}|{language}|{text.strip()}"
    return hashlib.sha256(raw.encode()).hexdigest()


def is_cached(conn: sqlite3.Connection, text: str, language: str, voice: str) -> bool:
    key = _cache_key(text, language, voice)
    row = conn.execute("SELECT audio_url FROM tts_cache WHERE cache_key = ?", (key,)).fetchone()
    return bool(row) and (config.AUDIO_DIR / row["audio_url"].rsplit("/", 1)[-1]).exists()


def cached_url(conn: sqlite3.Connection, text: str, language: str, voice: str) -> str | None:
    """The saved clip URL, without counting it as a play."""
    key = _cache_key(text, language, voice)
    row = conn.execute("SELECT audio_url FROM tts_cache WHERE cache_key = ?", (key,)).fetchone()
    if row and (config.AUDIO_DIR / row["audio_url"].rsplit("/", 1)[-1]).exists():
        return row["audio_url"]
    return None


def cached(conn: sqlite3.Connection, text: str, language: str, voice: str) -> str | None:
    """Return a stored clip URL (and count the hit) without calling ElevenLabs."""
    key = _cache_key(text, language, voice)
    row = conn.execute("SELECT id, audio_url FROM tts_cache WHERE cache_key = ?", (key,)).fetchone()
    if row is None:
        return None
    if not (config.AUDIO_DIR / row["audio_url"].rsplit("/", 1)[-1]).exists():
        conn.execute("DELETE FROM tts_cache WHERE id = ?", (row["id"],))  # file was removed
        return None
    conn.execute(
        "UPDATE tts_cache SET hits = hits + 1, last_used_at = CURRENT_TIMESTAMP WHERE id = ?", (row["id"],)
    )
    return row["audio_url"]


def synthesize(conn: sqlite3.Connection, text: str, language: str, voice: str = "female") -> tuple[str | None, bool]:
    """Return (url, served_from_cache). url is None when no voice service is available."""
    voice = voice if voice in VOICES else "female"
    if not config.elevenlabs_ready():
        return None, False

    hit = cached(conn, text, language, voice)
    if hit:
        return hit, True

    key = _cache_key(text, language, voice)
    filename = f"tts_{key[:32]}.mp3"
    try:
        from elevenlabs import ElevenLabs

        client = ElevenLabs(api_key=config.ELEVENLABS_API_KEY)
        audio = client.text_to_speech.convert(
            voice_id=voice_id(voice),
            model_id=config.ELEVENLABS_MODEL_ID,
            text=text,
        )
        data = audio if isinstance(audio, bytes) else b"".join(c for c in audio if isinstance(c, bytes))
    except Exception as exc:  # noqa: BLE001
        log.warning("ElevenLabs TTS failed: %s", exc)
        return None, False
    if not data:
        return None, False

    config.AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    (config.AUDIO_DIR / filename).write_bytes(data)
    url = f"/static/audio/{filename}"
    conn.execute(
        """
        INSERT OR REPLACE INTO tts_cache (cache_key, text, language, voice, model, audio_url, size_bytes)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (key, text.strip(), language, voice, config.ELEVENLABS_MODEL_ID, url, len(data)),
    )
    return url, False
