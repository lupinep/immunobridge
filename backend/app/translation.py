"""
Dynamic Memoization and Caching Algorithm (thesis 3.3.3).

    1. Look the sentence up in the SQLite phrase cache          -> cache hit
    2. Otherwise ask the cloud LLM and remember the answer      -> cache miss
    3. Otherwise (offline / no key) answer single clinical terms -> fallback

On a miss the LLM is grounded in the phrasebook itself: approved terms found in
the sentence and the most related reviewed translations are sent with the
request, so the cache improves the AI as well as replacing it.
"""

from __future__ import annotations

import sqlite3
import time

from . import config
from .matching import LANGUAGE_COLUMNS, find_best_match, reviewed_examples
from .services import groq_client, offline_terms


def _log(conn, user_id, text, output, source_lang, target_lang, kind, latency_ms) -> None:
    conn.execute(
        """
        INSERT INTO translation_logs
            (source_text, translated_text, source_lang, target_lang, source_type, latency_ms, user_id)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (text, output, source_lang, target_lang, kind, latency_ms, user_id),
    )


def _remember(conn, match, score, text, output, source_lang, target_lang, mode, user_id) -> None:
    """Store an LLM translation so the next request is a cache hit."""
    target_col = LANGUAGE_COLUMNS[target_lang]

    # The exact sentence is cached but lacks this language (e.g. no Pidgin yet).
    if match and score == 100:
        conn.execute(
            f"UPDATE phrases SET {target_col} = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",  # noqa: S608
            (output, match["id"]),
        )
        return

    columns = {LANGUAGE_COLUMNS[source_lang]: text, target_col: output}
    if "english" not in columns:  # Hausa <-> Pidgin pairs have no English key; skip
        return
    conn.execute(
        """
        INSERT INTO phrases
            (english, hausa, pidgin, direction, category, topic, origin, is_verified, created_by)
        VALUES (?, ?, ?, ?, ?, 'learned', 'ai', 0, ?)
        """,
        (
            columns["english"],
            columns.get("hausa"),
            columns.get("pidgin"),
            "en_to_ha" if source_lang == "en" else "ha_to_en",
            mode,
            user_id,
        ),
    )


def translate(
    conn: sqlite3.Connection,
    text: str,
    source_lang: str,
    target_lang: str,
    mode: str,
    user_id: int | None,
) -> dict:
    text = text.strip()
    started = time.perf_counter()
    elapsed = lambda: round((time.perf_counter() - started) * 1000, 2)  # noqa: E731

    # 1. Cache
    match, score = find_best_match(conn, text, source_lang)
    cached = match.get(LANGUAGE_COLUMNS[target_lang]) if match else None
    if cached:
        latency = elapsed()
        conn.execute("UPDATE phrases SET usage_count = usage_count + 1 WHERE id = ?", (match["id"],))
        _log(conn, user_id, text, cached, source_lang, target_lang, "cache_hit", latency)
        return {
            "translated_text": cached,
            # audio_url holds a native *Hausa* recording, so only for Hausa output.
            "audio_url": match["audio_url"] if target_lang == "ha" else None,
            "source": "SQLite Local Cache (Cache Hit)",
            "latency_ms": latency,
            "cache_hit": True,
            "similarity_score": score,
            "verified": bool(match["is_verified"]),
            "phrase_id": match["id"],
        }

    # 2. Cloud LLM, grounded in approved terms and reviewed examples
    glossary = offline_terms.glossary_for(text, source_lang, target_lang)
    examples = reviewed_examples(conn, text, source_lang, target_lang)
    output = groq_client.translate(text, source_lang, target_lang, glossary=glossary, examples=examples)
    if output:
        latency = elapsed()
        _remember(conn, match, score, text, output, source_lang, target_lang, mode, user_id)
        _log(conn, user_id, text, output, source_lang, target_lang, "cache_miss", latency)
        return {
            "translated_text": output,
            "audio_url": None,
            "source": "Groq Cloud AI (Cache Miss)",
            "model": config.GROQ_TRANSLATION_MODEL,
            "latency_ms": latency,
            "cache_hit": False,
            "verified": False,
            "learned": "english" in (LANGUAGE_COLUMNS[source_lang], LANGUAGE_COLUMNS[target_lang]),
            "grounding": {"terms": len(glossary), "examples": len(examples)},
        }

    # 3. Offline single-term dictionary. Never cached, never guessed.
    term = offline_terms.lookup(text, source_lang, target_lang)
    latency = elapsed()
    _log(conn, user_id, text, term, source_lang, target_lang, "fallback", latency)
    return {
        "translated_text": term or "",
        "unavailable": term is None,
        "audio_url": None,
        "source": "Built-in Clinical Fallback (Offline)",
        "latency_ms": latency,
        "cache_hit": False,
        "verified": False,
    }
