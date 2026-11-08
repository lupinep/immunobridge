from fastapi import APIRouter

from .. import config

router = APIRouter(prefix="/api", tags=["system"])


@router.get("/health")
def health() -> dict:
    return {
        "status": "healthy",
        "database": "connected",
        "groq_configured": config.groq_ready(),
        "elevenlabs_configured": config.elevenlabs_ready(),
        "translation_model": config.GROQ_TRANSLATION_MODEL,
        "speech_model": config.GROQ_WHISPER_MODEL,
        "voices": {name: bool(vid) for name, vid in config.ELEVENLABS_VOICES.items()},
    }
