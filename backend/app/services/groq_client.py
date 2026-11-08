"""Groq: an LLM for translation (cache misses) and Whisper for speech-to-text."""

from __future__ import annotations

import logging
from functools import lru_cache

from .. import config

log = logging.getLogger(__name__)

LANGUAGE_NAMES = {
    "en": "clear, simple English",
    "ha": "natural, conversational Hausa as spoken in Northern Nigeria (Nasarawa State)",
    "pcm": "natural Nigerian Pidgin English",
}

SYSTEM_PROMPT = (
    "You are a medical interpreter for immunization campaigns in Nasarawa State, Nigeria. "
    "Translate the user's message from {source} into {target}. "
    "Use everyday words a rural caregiver understands. "
    "Keep every number, dose, age, date and negation exactly as in the original. "
    "Do not add advice, explanations or quotation marks. Reply with the translation only."
)

WHISPER_PROMPTS = {
    "en": "Polio, measles, vaccine, immunization, injection, fever, dose, health worker.",
    "ha": "Allurar rigakafi, zazzabi, yaro, shan inna, bakon dauro, ma'aikacin lafiya.",
}


@lru_cache(maxsize=1)
def _client():
    from groq import Groq

    return Groq(api_key=config.GROQ_API_KEY, timeout=25.0)


def build_prompt(
    source_lang: str,
    target_lang: str,
    glossary: list[tuple[str, str]] | None = None,
    examples: list[tuple[str, str]] | None = None,
) -> str:
    """System prompt grounded in approved terminology and reviewed example sentences."""
    prompt = SYSTEM_PROMPT.format(source=LANGUAGE_NAMES[source_lang], target=LANGUAGE_NAMES[target_lang])
    if glossary:
        prompt += "\n\nRequired terminology (always use these exact translations):\n"
        prompt += "\n".join(f"- {src} → {tgt}" for src, tgt in glossary)
    if examples:
        prompt += "\n\nReviewed translations from this programme, for style and vocabulary:\n"
        prompt += "\n".join(f"- {src}\n  → {tgt}" for src, tgt in examples)
    return prompt


def translate(
    text: str,
    source_lang: str,
    target_lang: str,
    *,
    glossary: list[tuple[str, str]] | None = None,
    examples: list[tuple[str, str]] | None = None,
) -> str | None:
    """Translate with the LLM. Returns None when unavailable or on any error."""
    if not config.groq_ready():
        return None
    model = config.GROQ_TRANSLATION_MODEL
    try:
        response = _client().chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": build_prompt(source_lang, target_lang, glossary, examples)},
                {"role": "user", "content": text},
            ],
            temperature=0.2,
            max_tokens=1024,
            # gpt-oss models "think" before answering; keep that short for latency.
            extra_body={"reasoning_effort": "low"} if model.startswith("openai/gpt-oss") else None,
        )
        output = (response.choices[0].message.content or "").strip().strip('"“”').strip()
        return output or None
    except Exception as exc:  # noqa: BLE001 - network/API errors fall back to offline paths
        log.warning("Groq translation failed: %s", exc)
        return None


def transcribe(audio: bytes, filename: str, language: str | None = None) -> str | None:
    """Speech-to-text with Whisper. `language` is 'en' or 'ha' when known."""
    if not config.groq_ready():
        return None
    options = {}
    if language in WHISPER_PROMPTS:
        options = {"language": language, "prompt": WHISPER_PROMPTS[language]}
    try:
        result = _client().audio.transcriptions.create(
            file=(filename, audio),
            model=config.GROQ_WHISPER_MODEL,
            response_format="json",
            **options,
        )
        return (result.text or "").strip()
    except Exception as exc:  # noqa: BLE001
        log.warning("Groq transcription failed: %s", exc)
        return None
