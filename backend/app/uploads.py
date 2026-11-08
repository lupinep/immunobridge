"""Shared helpers for reading uploaded audio safely."""

from __future__ import annotations

from pathlib import Path

from fastapi import HTTPException, UploadFile

from . import config


def read_audio(file: UploadFile) -> bytes:
    data = file.file.read(config.MAX_AUDIO_BYTES + 1)
    if not data:
        raise HTTPException(400, "The audio file is empty.")
    if len(data) > config.MAX_AUDIO_BYTES:
        raise HTTPException(413, "Audio is too large (10 MB maximum).")
    return data


def audio_extension(filename: str | None, default: str = ".webm") -> str:
    ext = Path(filename or "").suffix.lower()
    return ext if ext in config.ALLOWED_AUDIO_EXTENSIONS else default


def remove_local_audio(url: str | None) -> None:
    """Delete a file previously stored under /static/audio/ (ignores anything else)."""
    if not url or not url.startswith("/static/audio/"):
        return
    path = (config.AUDIO_DIR / Path(url).name).resolve()
    if path.parent == config.AUDIO_DIR.resolve() and path.exists():
        path.unlink()
