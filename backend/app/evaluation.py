"""Evaluation metrics from the thesis (section 3.5): BLEU and word error rate."""

from __future__ import annotations

import math
from collections import Counter

from .matching import normalize


def _tokens(text: str) -> list[str]:
    return normalize(text).split()


def _ngrams(tokens: list[str], n: int) -> Counter:
    return Counter(tuple(tokens[i : i + n]) for i in range(len(tokens) - n + 1))


def corpus_bleu(references: list[str], hypotheses: list[str], max_n: int = 4) -> float:
    """Corpus-level BLEU-4 in [0, 1], add-one smoothing for n > 1, with brevity penalty."""
    matches = [0] * max_n
    totals = [0] * max_n
    hyp_len = ref_len = 0

    for reference, hypothesis in zip(references, hypotheses):
        ref, hyp = _tokens(reference), _tokens(hypothesis)
        hyp_len += len(hyp)
        ref_len += len(ref)
        for n in range(1, max_n + 1):
            hyp_grams, ref_grams = _ngrams(hyp, n), _ngrams(ref, n)
            matches[n - 1] += sum(min(count, ref_grams[g]) for g, count in hyp_grams.items())
            totals[n - 1] += max(len(hyp) - n + 1, 0)

    if hyp_len == 0 or matches[0] == 0:
        return 0.0

    log_precision = math.log(matches[0] / totals[0])
    for n in range(1, max_n):
        log_precision += math.log((matches[n] + 1) / (totals[n] + 1))
    log_precision /= max_n

    brevity = 1.0 if hyp_len > ref_len else math.exp(1 - ref_len / hyp_len)
    return brevity * math.exp(log_precision)


def word_errors(reference: str, hypothesis: str) -> tuple[int, int]:
    """Word-level edit distance. Returns (errors, number of reference words)."""
    ref, hyp = _tokens(reference), _tokens(hypothesis)
    previous = list(range(len(hyp) + 1))
    for i, ref_word in enumerate(ref, 1):
        current = [i]
        for j, hyp_word in enumerate(hyp, 1):
            current.append(min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (ref_word != hyp_word)))
        previous = current
    return previous[-1], len(ref)
