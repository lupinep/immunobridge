"""Evaluation metrics from the thesis (section 3.5). Nothing here is hard-coded."""

from __future__ import annotations

import json
import sqlite3

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile

from .. import config
from ..database import get_conn
from ..evaluation import corpus_bleu, word_errors
from ..security import require_supervisor
from ..matching import reviewed_examples
from ..services import groq_client, offline_terms
from ..uploads import read_audio

router = APIRouter(prefix="/api/metrics", tags=["metrics"])


def _save(conn, kind: str, score: float, n: int, detail: dict, user_id: int) -> None:
    conn.execute(
        "INSERT INTO evaluations (kind, score, n, detail, user_id) VALUES (?, ?, ?, ?, ?)",
        (kind, score, n, json.dumps(detail, ensure_ascii=False), user_id),
    )
    conn.commit()


@router.get("")
def metrics(_: dict = Depends(require_supervisor), conn: sqlite3.Connection = Depends(get_conn)) -> dict:
    """Measured values only. Anything not yet measured is null."""

    def scalar(sql: str):
        return conn.execute(sql).fetchone()[0]

    hits = scalar("SELECT COUNT(*) FROM translation_logs WHERE source_type = 'cache_hit'")
    misses = scalar("SELECT COUNT(*) FROM translation_logs WHERE source_type = 'cache_miss'")
    avg_hit = scalar("SELECT AVG(latency_ms) FROM translation_logs WHERE source_type = 'cache_hit'")
    avg_miss = scalar("SELECT AVG(latency_ms) FROM translation_logs WHERE source_type = 'cache_miss'")

    bleu = conn.execute("SELECT score, n FROM evaluations WHERE kind = 'bleu' ORDER BY id DESC LIMIT 1").fetchone()
    bleu_plain = conn.execute(
        "SELECT score FROM evaluations WHERE kind = 'bleu_plain' ORDER BY id DESC LIMIT 1"
    ).fetchone()
    tts = conn.execute("SELECT COUNT(*), COALESCE(SUM(hits), 0) FROM tts_cache").fetchone()
    wer_rows = conn.execute("SELECT score, n FROM evaluations WHERE kind = 'wer'").fetchall()
    wer_words = sum(r["n"] for r in wer_rows)
    wer_errors = sum(r["score"] * r["n"] for r in wer_rows)

    recent = conn.execute(
        """
        SELECT l.*, u.full_name AS user_name FROM translation_logs l
          LEFT JOIN users u ON u.id = l.user_id
         ORDER BY l.id DESC LIMIT 20
        """
    ).fetchall()

    return {
        "total_translations": scalar("SELECT COUNT(*) FROM translation_logs"),
        "cache_hits": hits,
        "cache_misses": misses,
        "fallbacks": scalar("SELECT COUNT(*) FROM translation_logs WHERE source_type = 'fallback'"),
        "cache_hit_rate": round(hits / (hits + misses) * 100, 1) if hits + misses else None,
        "avg_cache_hit_latency_ms": round(avg_hit, 2) if avg_hit is not None else None,
        "avg_cache_miss_latency_ms": round(avg_miss, 2) if avg_miss is not None else None,
        "bleu_score": round(bleu["score"] * 100, 1) if bleu else None,
        "bleu_sentences": bleu["n"] if bleu else 0,
        "bleu_plain_score": round(bleu_plain["score"] * 100, 1) if bleu_plain else None,
        "translation_model": config.GROQ_TRANSLATION_MODEL,
        "learned_phrases": scalar("SELECT COUNT(*) FROM phrases WHERE origin = 'ai'"),
        "tts_cached_clips": tts[0],
        "tts_cache_hits": tts[1],
        "word_error_rate": round(wer_errors / wer_words * 100, 1) if wer_words else None,
        "wer_samples": len(wer_rows),
        "wer_words": wer_words,
        "total_phrases": scalar("SELECT COUNT(*) FROM phrases"),
        "verified_phrases": scalar("SELECT COUNT(*) FROM phrases WHERE is_verified = 1"),
        "unverified_phrases": scalar("SELECT COUNT(*) FROM phrases WHERE is_verified = 0"),
        "native_audio_phrases": scalar("SELECT COUNT(*) FROM phrases WHERE audio_url IS NOT NULL"),
        "active_users": scalar("SELECT COUNT(DISTINCT user_id) FROM translation_logs WHERE user_id IS NOT NULL"),
        "recent_logs": [dict(r) for r in recent],
    }


@router.post("/bleu")
def run_bleu(
    limit: int = Query(30, ge=3, le=80),
    admin: dict = Depends(require_supervisor),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    """Translate reviewed English phrases with the LLM (bypassing the cache) and
    score the output against the reviewed Hausa references, twice:

    * plain    - the bare model
    * grounded - the model as the app really uses it, with approved terms and
                 related reviewed examples. The sentence being scored is left
                 out of its own examples so the reference never leaks in.
    """
    if not config.groq_ready():
        raise HTTPException(503, "Set GROQ_API_KEY on the server to run the BLEU evaluation.")
    rows = conn.execute(
        """
        SELECT id, english, hausa FROM phrases
         WHERE is_verified = 1 AND hausa IS NOT NULL AND direction = 'en_to_ha'
         ORDER BY id LIMIT ?
        """,
        (limit,),
    ).fetchall()
    if len(rows) < 3:
        raise HTTPException(400, "Verify at least 3 English → Hausa phrases first.")

    references, plain, grounded = [], [], []
    for row in rows:
        bare = groq_client.translate(row["english"], "en", "ha")
        guided = groq_client.translate(
            row["english"], "en", "ha",
            glossary=offline_terms.glossary_for(row["english"], "en", "ha"),
            examples=reviewed_examples(conn, row["english"], "en", "ha", exclude_id=row["id"]),
        )
        if bare and guided:
            references.append(row["hausa"])
            plain.append(bare)
            grounded.append(guided)
    if not references:
        raise HTTPException(502, "The translation service returned nothing. Check the connection.")

    detail = {"direction": "en_to_ha", "model": config.GROQ_TRANSLATION_MODEL}
    plain_score = corpus_bleu(references, plain)
    grounded_score = corpus_bleu(references, grounded)
    _save(conn, "bleu_plain", plain_score, len(references), detail, admin["id"])
    _save(conn, "bleu", grounded_score, len(references), detail, admin["id"])
    return {
        "bleu": round(grounded_score * 100, 1),
        "bleu_plain": round(plain_score * 100, 1),
        "sentences": len(references),
        "model": config.GROQ_TRANSLATION_MODEL,
    }


@router.post("/wer")
def run_wer(
    file: UploadFile = File(...),
    reference: str = Form(..., min_length=1, max_length=1000),
    language: str = Form("ha"),
    admin: dict = Depends(require_supervisor),
    conn: sqlite3.Connection = Depends(get_conn),
) -> dict:
    """Transcribe a spoken sample and compare it word by word with what was said."""
    if not config.groq_ready():
        raise HTTPException(503, "Set GROQ_API_KEY on the server to run the WER evaluation.")
    language = language if language in ("en", "ha") else "ha"
    hypothesis = groq_client.transcribe(read_audio(file), file.filename or "sample.webm", language)
    if hypothesis is None:
        raise HTTPException(502, "Transcription failed. Please try again.")

    errors, words = word_errors(reference, hypothesis)
    if words == 0:
        raise HTTPException(400, "The reference sentence is empty.")
    _save(conn, "wer", errors / words, words,
          {"errors": errors, "hypothesis": hypothesis, "language": language}, admin["id"])
    return {"wer": round(errors / words * 100, 1), "errors": errors, "words": words, "hypothesis": hypothesis}
