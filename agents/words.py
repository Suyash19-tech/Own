"""Comparing what people and models wrote."""

import unicodedata


def same(a: str, b: str) -> bool:
    """The same words, whatever the capitals and punctuation. Hindi vowel signs count as part of a word."""

    def words(s: str) -> list[str]:
        return ''.join(c if unicodedata.category(c)[0] in 'LMN' else ' ' for c in s.lower()).split()

    return words(a) == words(b)
