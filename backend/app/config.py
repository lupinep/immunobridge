"""Runtime configuration, read once from the environment (a .env file is supported)."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
# override=True: after an auto-reload the process still carries the values read
# at first start, so .env must win or edited keys would be ignored.
load_dotenv(BASE_DIR / ".env", override=True)

_PLACEHOLDER_KEYS = {"", "your_groq_api_key_here", "your_elevenlabs_api_key_here"}


def _env(name: str, default: str = "") -> str:
    return (os.getenv(name) or default).strip()


def _secret(name: str) -> str | None:
    value = _env(name)
    return None if value in _PLACEHOLDER_KEYS else value


# Storage
DB_PATH = Path(_env("IMMUNOBRIDGE_DB", str(BASE_DIR / "immunobridge.db")))
STATIC_DIR = Path(_env("IMMUNOBRIDGE_STATIC_DIR", str(BASE_DIR / "static")))
AUDIO_DIR = STATIC_DIR / "audio"

# External services
GROQ_API_KEY = _secret("GROQ_API_KEY")
# Llama 3.3 was retired on Groq; gpt-oss-120b scored best on our reviewed Hausa phrases.
GROQ_TRANSLATION_MODEL = _env("GROQ_TRANSLATION_MODEL", "openai/gpt-oss-120b")
GROQ_WHISPER_MODEL = _env("GROQ_WHISPER_MODEL", "whisper-large-v3")

ELEVENLABS_API_KEY = _secret("ELEVENLABS_API_KEY")
# Voice IDs behind the app's Female / Male setting. When only one is set, it is
# used for both, so Hausa is never read by an unrelated stock voice.
ELEVENLABS_VOICES = {
    "female": _env("ELEVENLABS_VOICE_FEMALE") or None,
    "male": _env("ELEVENLABS_VOICE_MALE") or None,
}
ELEVENLABS_FALLBACK_VOICE = "21m00Tcm4TlvDq8ikWAM"  # stock voice, only if neither is set
ELEVENLABS_MODEL_ID = _env("ELEVENLABS_MODEL_ID", "eleven_multilingual_v2")

# Accounts (only the very first account can be created by signing up; after
# that the supervisor adds everyone from the Team page)
SESSION_DAYS = int(_env("IMMUNOBRIDGE_SESSION_DAYS", "30"))

# HTTP
PRODUCTION = _env("IMMUNOBRIDGE_ENV").lower() == "production"
# The Next.js frontend proxies /api, so browsers never call the API cross-origin
# and no CORS is needed. List origins here only for other direct clients.
CORS_ORIGINS = [o.strip() for o in _env("IMMUNOBRIDGE_CORS_ORIGINS").split(",") if o.strip()]

# Translation cache
FUZZY_THRESHOLD = 88  # minimum similarity (0-100) for a cache hit

# Uploads
MAX_AUDIO_BYTES = 10 * 1024 * 1024
ALLOWED_AUDIO_EXTENSIONS = {".webm", ".mp3", ".wav", ".m4a", ".mp4", ".ogg", ".oga", ".aac"}


def groq_ready() -> bool:
    return GROQ_API_KEY is not None


def elevenlabs_ready() -> bool:
    return ELEVENLABS_API_KEY is not None
