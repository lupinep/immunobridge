"""SQLite connection handling, schema, migrations and seed data."""

from __future__ import annotations

import logging
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager

from . import config
from .seed_phrases import SEED_PHRASES

log = logging.getLogger(__name__)

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT NOT NULL UNIQUE,
    full_name     TEXT NOT NULL,
    facility      TEXT,
    role          TEXT NOT NULL DEFAULT 'worker',   -- 'worker' | 'reviewer' | 'supervisor'
    password_hash TEXT NOT NULL,
    is_active     INTEGER NOT NULL DEFAULT 1,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_login_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS phrases (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    english     TEXT NOT NULL,
    hausa       TEXT,
    pidgin      TEXT,
    audio_url   TEXT,                 -- native human Hausa recording only
    is_verified BOOLEAN DEFAULT 0,
    category    TEXT DEFAULT 'general',
    direction   TEXT DEFAULT 'en_to_ha',
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    usage_count INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS translation_logs (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    source_text     TEXT NOT NULL,
    translated_text TEXT,
    source_lang     TEXT,
    target_lang     TEXT,
    source_type     TEXT,             -- 'cache_hit' | 'cache_miss' | 'fallback'
    latency_ms      REAL,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tts_cache (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    cache_key    TEXT NOT NULL UNIQUE,   -- sha256(model|voice|language|text)
    text         TEXT NOT NULL,
    language     TEXT NOT NULL,
    voice        TEXT NOT NULL,
    model        TEXT NOT NULL,
    audio_url    TEXT NOT NULL,
    size_bytes   INTEGER,
    hits         INTEGER NOT NULL DEFAULT 0, -- times served without calling ElevenLabs
    created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_used_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS evaluations (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    kind       TEXT NOT NULL,         -- 'bleu' | 'wer'
    score      REAL NOT NULL,         -- 0..1
    n          INTEGER NOT NULL,      -- sentences (bleu) or reference words (wer)
    detail     TEXT,                  -- JSON
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
"""

# Columns added after the first release; applied to existing databases.
ADDED_COLUMNS = {
    "phrases": {
        "topic": "TEXT DEFAULT 'general'",
        "origin": "TEXT DEFAULT 'manual'",  # 'seed' | 'ai' | 'manual'
        "created_by": "INTEGER REFERENCES users(id) ON DELETE SET NULL",
        "verified_by": "INTEGER REFERENCES users(id) ON DELETE SET NULL",
        "updated_at": "TIMESTAMP",
    },
    "users": {"must_change_password": "INTEGER NOT NULL DEFAULT 0"},
    "translation_logs": {"user_id": "INTEGER REFERENCES users(id) ON DELETE SET NULL"},
    "evaluations": {"user_id": "INTEGER REFERENCES users(id) ON DELETE SET NULL"},
}


def connect() -> sqlite3.Connection:
    # One connection per request; FastAPI may run a request's dependencies and
    # handler on different worker threads, so the same-thread check is relaxed.
    conn = sqlite3.connect(config.DB_PATH, timeout=10, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


@contextmanager
def db() -> Iterator[sqlite3.Connection]:
    """Open a connection, commit on success, roll back on error, always close."""
    conn = connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def get_conn() -> Iterator[sqlite3.Connection]:
    """FastAPI dependency wrapper around `db()`."""
    with db() as conn:
        yield conn


def _columns(conn: sqlite3.Connection, table: str) -> set[str]:
    return {row["name"] for row in conn.execute(f"PRAGMA table_info({table})")}


def _migrate(conn: sqlite3.Connection) -> None:
    for table, columns in ADDED_COLUMNS.items():
        existing = _columns(conn, table)
        for name, ddl in columns.items():
            if name not in existing:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}")
                if (table, name) == ("phrases", "origin"):
                    # Unverified rows from older versions were written by the LLM.
                    conn.execute("UPDATE phrases SET origin = 'ai', topic = 'learned' WHERE is_verified = 0")

    conn.executescript(
        """
        CREATE INDEX IF NOT EXISTS idx_logs_user ON translation_logs(user_id, id);
        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
        """
    )

    # Data written by earlier versions that must not be served:
    # placeholder "translations" from the old offline fallback, and machine
    # TTS files that had been stored as if they were native recordings.
    conn.execute(
        """
        DELETE FROM phrases WHERE is_verified = 0 AND (
            hausa LIKE '[Fassara ta asibiti]%' OR hausa LIKE '[Pidgin translation]%'
            OR hausa LIKE '[Clinical translation]%' OR english LIKE '[Clinical translation]%'
        )
        """
    )
    conn.execute("UPDATE phrases SET audio_url = NULL WHERE audio_url LIKE '/static/audio/tts_%'")
    conn.execute("DELETE FROM sessions WHERE expires_at < CURRENT_TIMESTAMP")
    # v2.1 split the old 'admin' role into 'reviewer' and 'supervisor'.
    conn.execute("UPDATE users SET role = 'supervisor' WHERE role = 'admin'")


def _seed(conn: sqlite3.Connection) -> int:
    """Insert seed phrases that are missing; tag existing ones with their topic."""
    added = 0
    for seed in SEED_PHRASES:
        row = conn.execute(
            "SELECT id FROM phrases WHERE lower(english) = lower(?)", (seed.english,)
        ).fetchone()
        if row:
            conn.execute(
                """
                UPDATE phrases
                   SET topic  = CASE WHEN topic IS NULL OR topic IN ('general', 'learned') THEN ? ELSE topic END,
                       pidgin = COALESCE(pidgin, ?),
                       origin = 'seed'
                 WHERE id = ?
                """,
                (seed.topic, seed.pidgin, row["id"]),
            )
            continue
        conn.execute(
            """
            INSERT INTO phrases (english, hausa, pidgin, direction, category, topic, origin, is_verified)
            VALUES (?, ?, ?, ?, ?, ?, 'seed', ?)
            """,
            (
                seed.english,
                seed.hausa,
                seed.pidgin,
                seed.direction,
                "worker_to_household" if seed.direction == "en_to_ha" else "household_to_worker",
                seed.topic,
                int(seed.verified),
            ),
        )
        added += 1
    return added


def init_db() -> int:
    """Create/upgrade the schema and load seed phrases. Returns the phrase count."""
    config.DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with db() as conn:
        conn.executescript(SCHEMA)
        _migrate(conn)
        added = _seed(conn)
        total = conn.execute("SELECT COUNT(*) FROM phrases").fetchone()[0]
    if added:
        log.info("Seeded %d new phrases", added)
    return total
