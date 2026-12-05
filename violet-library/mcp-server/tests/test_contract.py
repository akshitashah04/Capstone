from __future__ import annotations

import pytest

from service import search_books


class StubEngine:
    def __init__(self):
        self.calls = []

    def search(self, **kwargs):
        self.calls.append(kwargs)
        return [
            {
                "rank": 1,
                "book_id": "book-1",
                "title": "Sample book",
                "authors": ["A. Author"],
                "year": 2020,
                "language": "en",
                "summary": "About the topic.",
                "url": "https://example.org/book-1",
                "relative_score": 87.2,
            }
        ]


def test_missing_model_asks_for_choice_without_search():
    engine = StubEngine()
    result = search_books("I want a book about cities", model=None, engine=engine)
    assert result["status"] == "model_selection_required"
    assert [choice["key"] for choice in result["choices"]] == [
        "e5-base", "e5-small", "gte-base"
    ]
    assert result["choices"][0]["recommended"] is True
    assert engine.calls == []


def test_explicit_default_uses_e5_base_and_returns_ranked_books():
    engine = StubEngine()
    result = search_books("I want a book about cities", model="default", engine=engine)
    assert result["status"] == "results"
    assert result["model"] == "e5-base"
    assert result["results"][0]["title"] == "Sample book"
    assert engine.calls[0]["model"] == "e5-base"
    assert engine.calls[0]["limit"] == 5


@pytest.mark.parametrize("value", ["other-model", "GTE"])
def test_invalid_model_does_not_search(value):
    engine = StubEngine()
    result = search_books("Books about cities", model=value, engine=engine)
    assert result["status"] == "model_selection_required"
    assert engine.calls == []


@pytest.mark.parametrize(
    "kwargs",
    [
        {"query": ""},
        {"query": "x" * 501},
        {"query": "books", "language": "de"},
        {"query": "books", "limit": 0},
        {"query": "books", "limit": 11},
        {"query": "books", "published_since": 1899},
        {"query": "books", "full_text_only": "yes"},
    ],
)
def test_invalid_inputs_are_rejected(kwargs):
    engine = StubEngine()
    with pytest.raises(ValueError):
        search_books(model="e5-base", engine=engine, **kwargs)
    assert engine.calls == []


def test_empty_catalog_result_is_explicit():
    class EmptyEngine:
        def search(self, **kwargs):
            return []

    result = search_books("books about the moon", model="e5-small", engine=EmptyEngine())
    assert result["status"] == "empty"
    assert result["results"] == []


def test_gradio_empty_year_means_no_year_filter():
    engine = StubEngine()
    result = search_books("books about cities", model="e5-base", published_since=0, engine=engine)
    assert result["status"] == "results"
    assert engine.calls[0]["published_since"] is None
