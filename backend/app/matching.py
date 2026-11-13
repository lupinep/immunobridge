"""Fuzzy lookup of a sentence in the phrase cache, with clinical safety guards."""

from __future__ import annotations

import re
import sqlite3

from . import config

try:
    from thefuzz import fuzz

    def similarity(a: str, b: str) -> int:
        return fuzz.ratio(a, b)

    def relatedness(a: str, b: str) -> int:
        """Word-overlap score, used to find helpful examples (not for cache hits)."""
        return fuzz.token_set_ratio(a, b)

except ImportError:  # pragma: no cover - thefuzz is in requirements.txt
    import difflib

    def similarity(a: str, b: str) -> int:
        return round(difflib.SequenceMatcher(None, a, b).ratio() * 100)

    def relatedness(a: str, b: str) -> int:
        wa, wb = set(a.split()), set(b.split())
        return round(200 * len(wa & wb) / (len(wa) + len(wb))) if wa and wb else 0


LANGUAGE_COLUMNS = {"en": "english", "ha": "hausa", "pcm": "pidgin"}

_PUNCTUATION = re.compile(r"[^\w\s]", re.UNICODE)
_SPACES = re.compile(r"\s+")

# Two sentences that differ only in a number ("two weeks" / "four weeks") or in
# negation ("do" / "do not") are near-identical as strings but clinically
# opposite. Those tokens must agree before a fuzzy match is accepted.
NUMBER_WORDS = {
    "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
    "eleven", "twelve", "twenty", "thirty", "forty", "fifty", "hundred", "first",
    "second", "third", "once", "twice", "half",
    "daya", "biyu", "uku", "hudu", "biyar", "shida", "bakwai", "takwas", "tara",
    "goma", "ashirin", "talatin", "dari",
}
NEGATION_WORDS = {
    "not", "no", "never", "dont", "cannot", "cant", "without", "wont", "nobody", "none",
    "kada", "babu", "ban", "ba", "bai", "bata",
}


def normalize(text: str) -> str:
    """Lowercase, drop punctuation and collapse whitespace."""
    return _SPACES.sub(" ", _PUNCTUATION.sub("", text.lower())).strip()


def clinical_signature(normalized: str) -> tuple[frozenset[str], bool]:
    tokens = normalized.split()
    numbers = frozenset(t for t in tokens if t.isdigit() or t in NUMBER_WORDS)
    negated = any(t in NEGATION_WORDS for t in tokens)
    return numbers, negated


# Words whose presence or absence does not change the clinical meaning.
FILLER_WORDS = {
    # English
    "a", "an", "the", "please", "kindly", "and", "so", "now", "just", "very", "really",
    "is", "are", "be", "it", "this", "that", "these", "those", "of", "to", "for", "with",
    # Hausa
    "da", "a", "na", "ta", "ne", "ce", "shin", "fa", "kuma", "don", "allah",
}


def _same_word(a: str, b: str) -> bool:
    """Same word allowing a small spelling slip in longer words (vacinate/vaccinate)."""
    return a == b or (min(len(a), len(b)) >= 5 and similarity(a, b) >= 85)


def meaning_preserved(query: str, candidate: str) -> bool:
    """
    A fuzzy match is only safe if the two sentences differ by spelling,
    punctuation or filler words. Any other word that differs (four days vs
    four weeks, high vs mild fever, arm vs thigh) means a different
    instruction, so the cached translation must not be reused.
    """
    if clinical_signature(query) != clinical_signature(candidate):
        return False
    q_words, c_words = query.split(), candidate.split()
    for words, others in ((q_words, c_words), (c_words, q_words)):
        for word in words:
            if word in FILLER_WORDS:
                continue
            if not any(_same_word(word, other) for other in others):
                return False
    return True


def find_best_match(conn: sqlite3.Connection, text: str, source_lang: str) -> tuple[dict | None, int]:
    """Return the closest cached phrase for `text` and its score, or (None, best_score)."""
    column = LANGUAGE_COLUMNS[source_lang]
    query = normalize(text)
    signature = clinical_signature(query)

    best: dict | None = None
    best_score = 0
    for row in conn.execute(f"SELECT * FROM phrases WHERE {column} IS NOT NULL"):  # noqa: S608
        candidate = normalize(row[column])
        score = similarity(query, candidate)
        if score < 100 and (score < config.FUZZY_THRESHOLD or not meaning_preserved(query, candidate)):
            continue
        if score > best_score:
            best, best_score = dict(row), score

    if best_score >= config.FUZZY_THRESHOLD:
        return best, best_score
    return None, best_score


def reviewed_examples(
    conn: sqlite3.Connection,
    text: str,
    source_lang: str,
    target_lang: str,
    limit: int = 3,
    exclude_id: int | None = None,
) -> list[tuple[str, str]]:
    """The reviewed phrase pairs most related to `text`, used to ground the LLM."""
    src, tgt = LANGUAGE_COLUMNS[source_lang], LANGUAGE_COLUMNS[target_lang]
    query = normalize(text)
    scored = []
    for row in conn.execute(
        f"SELECT id, {src} AS s, {tgt} AS t FROM phrases "  # noqa: S608
        f"WHERE is_verified = 1 AND {src} IS NOT NULL AND {tgt} IS NOT NULL"
    ):
        if row["id"] == exclude_id:
            continue
        score = relatedness(query, normalize(row["s"]))
        if score >= 40:
            scored.append((score, row["s"], row["t"]))
    scored.sort(key=lambda item: item[0], reverse=True)
    return [(s, t) for _, s, t in scored[:limit]]
