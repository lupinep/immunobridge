"""
Last-resort offline dictionary for single clinical terms.

Only an exact single term is answered ("fever" -> "zazzabi"). A sentence that
merely contains a term is never answered with that one word, because a partial
translation of a clinical sentence is worse than none.
"""

from __future__ import annotations

from ..matching import normalize

# english: (hausa, pidgin)
TERMS: dict[str, tuple[str, str]] = {
    "vaccine": ("allurar rigakafi", "vaccine"),
    "vaccination": ("rigakafi", "vaccine"),
    "immunization": ("rigakafi", "immunization"),
    "immunization card": ("katin rigakafi", "immunization card"),
    "injection": ("allura", "injection"),
    "dose": ("kashi na magani", "dose"),
    "next dose": ("allura ta gaba", "next dose"),
    "drops": ("digo", "drops"),
    "polio": ("shan inna", "polio"),
    "measles": ("bakon dauro", "measles"),
    "yellow fever": ("zazzabin shawara", "yellow fever"),
    "tuberculosis": ("tarin fuka", "TB"),
    "meningitis": ("sankarau", "meningitis"),
    "pneumonia": ("ciwon huhu", "pneumonia"),
    "malaria": ("zazzabin cizon sauro", "malaria"),
    "fever": ("zazzabi", "fever / hot body"),
    "high fever": ("zazzabi mai zafi", "high fever"),
    "cough": ("tari", "cough"),
    "diarrhoea": ("gudawa", "running stomach"),
    "diarrhea": ("gudawa", "running stomach"),
    "vomiting": ("amai", "vomit"),
    "rash": ("kuraje", "rash"),
    "swelling": ("kumburi", "swelling"),
    "pain": ("ciwo", "pain"),
    "seizure": ("farfadiya", "convulsion"),
    "convulsion": ("farfadiya", "convulsion"),
    "difficulty breathing": ("wahalar numfashi", "struggle to breathe"),
    "weakness": ("rauni", "weakness"),
    "allergy": ("rashin jituwa da magani", "allergy"),
    "paracetamol": ("maganin zazzabi (paracetamol)", "paracetamol for fever"),
    "child": ("yaro", "pikin"),
    "baby": ("jariri", "baby"),
    "mother": ("uwa", "mama"),
    "father": ("uba", "papa"),
    "pregnant": ("mai ciki", "get belle"),
    "breastfeeding": ("shayarwa", "breastfeeding"),
    "health worker": ("ma'aikacin lafiya", "health worker"),
    "clinic": ("asibiti", "clinic"),
    "hospital": ("asibiti", "hospital"),
    "arm": ("hannu", "arm"),
    "thigh": ("cinya", "thigh"),
    "mouth": ("baki", "mouth"),
    "safe": ("ba shi da illa", "e dey safe"),
    "free": ("kyauta", "free"),
    "today": ("yau", "today"),
    "tomorrow": ("gobe", "tomorrow"),
    "next week": ("mako mai zuwa", "next week"),
    "four weeks": ("sati hudu", "four weeks"),
    "yes": ("eh", "yes"),
    "no": ("a'a", "no"),
    "thank you": ("na gode", "thank you"),
    "good morning": ("ina kwana", "good morning"),
    "good afternoon": ("barka da rana", "good afternoon"),
    "good evening": ("barka da yamma", "good evening"),
    "please": ("don Allah", "abeg"),
    "wait": ("ku jira", "wait"),
    "sit down": ("ku zauna", "sit down"),
}

_BY_HAUSA = {normalize(ha): en for en, (ha, _) in TERMS.items()}


def lookup(text: str, source_lang: str, target_lang: str) -> str | None:
    term = normalize(text)
    if source_lang == "en" and term in TERMS:
        hausa, pidgin = TERMS[term]
        return {"ha": hausa, "pcm": pidgin}.get(target_lang)
    if source_lang == "ha" and target_lang == "en":
        return _BY_HAUSA.get(term)
    return None


# Words too generic to be useful as "required terminology" in a sentence.
_NOT_GLOSSARY = {"yes", "no", "please", "wait", "today", "tomorrow", "thank you", "free", "safe", "pain"}


def glossary_for(text: str, source_lang: str, target_lang: str, limit: int = 8) -> list[tuple[str, str]]:
    """Approved clinical terms that occur in `text`, as (source, target) pairs."""
    words = f" {normalize(text)} "
    pairs: list[tuple[str, str]] = []
    if source_lang == "en" and target_lang in ("ha", "pcm"):
        index = 0 if target_lang == "ha" else 1
        for english in sorted(TERMS, key=len, reverse=True):
            if english not in _NOT_GLOSSARY and f" {english} " in words:
                pairs.append((english, TERMS[english][index]))
    elif source_lang == "ha" and target_lang == "en":
        for hausa in sorted(_BY_HAUSA, key=len, reverse=True):
            if _BY_HAUSA[hausa] not in _NOT_GLOSSARY and f" {hausa} " in words:
                pairs.append((hausa, _BY_HAUSA[hausa]))
    return pairs[:limit]
