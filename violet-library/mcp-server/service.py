from __future__ import annotations

from datetime import datetime
from typing import Any, Protocol

MODEL_CHOICES = (
    {"key": "e5-base", "label": "E5 Base", "recommended": True},
    {"key": "e5-small", "label": "E5 Small", "recommended": False},
    {"key": "gte-base", "label": "GTE Base", "recommended": False},
)
LANGUAGES = {"auto", "en", "zh", "hi"}


class SearchEngine(Protocol):
    def search(self, **kwargs: Any) -> list[dict[str, Any]]: ...


def search_books(
    query: str,
    model: str | None = None,
    language: str = "auto",
    full_text_only: bool = False,
    published_since: int | None = None,
    limit: int = 5,
    *,
    engine: SearchEngine,
) -> dict[str, Any]:
    """Search the pinned Violet Library catalog after the reader selects a model.

    E5 Base is suggested, but is only selected when the caller explicitly says
    "default" or "e5-base". Relative scores are search signals, not probabilities.
    """
    if not isinstance(query, str) or not query.strip() or len(query) > 500:
        raise ValueError("query must contain 1 to 500 characters")
    if not isinstance(language, str) or language not in LANGUAGES:
        raise ValueError("language must be auto, en, zh, or hi")
    if type(full_text_only) is not bool:
        raise ValueError("full_text_only must be a boolean")
    if type(limit) is not int or not 1 <= limit <= 10:
        raise ValueError("limit must be an integer from 1 to 10")
    if isinstance(published_since, float) and published_since.is_integer():
        published_since = int(published_since)
    if type(published_since) is int and published_since == 0:
        published_since = None
    if published_since is not None and (
        type(published_since) is not int
        or not 1900 <= published_since <= datetime.now().year + 1
    ):
        raise ValueError("published_since must be a valid year from 1900 onward")

    if model == "default":
        model = "e5-base"
    if model not in {choice["key"] for choice in MODEL_CHOICES}:
        return {
            "status": "model_selection_required",
            "message": "Choose a semantic model before searching. E5 Base is suggested.",
            "choices": list(MODEL_CHOICES),
        }

    results = engine.search(
        query=query.strip(),
        model=model,
        language=language,
        full_text_only=full_text_only,
        published_since=published_since,
        limit=limit,
    )
    return {
        "status": "results" if results else "empty",
        "query": query.strip(),
        "model": model,
        "filters": {
            "language": language,
            "full_text_only": full_text_only,
            "published_since": published_since,
        },
        "score_note": "Relative semantic relevance score; not a confidence percentage.",
        "results": results,
    }
