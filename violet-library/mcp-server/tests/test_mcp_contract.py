"""The ChatGPT connector must show a model picker before any search."""

from mcp.types import ToolAnnotations


def test_chatgpt_tools_separate_picker_from_search():
    from app import mcp_server

    tools = {tool.name: tool for tool in mcp_server._tool_manager.list_tools()}
    assert set(tools) == {"open_book_search", "search_books"}

    picker = tools["open_book_search"]
    search = tools["search_books"]
    for tool in (picker, search):
        assert isinstance(tool.annotations, ToolAnnotations)
        assert tool.annotations.readOnlyHint is True
        assert tool.annotations.destructiveHint is False
        assert tool.annotations.openWorldHint is False

    assert picker.meta["ui"]["resourceUri"] == "ui://violet-library/search-v2.html"
    assert picker.meta["ui"]["visibility"] == ["model"]
    assert search.meta["ui"]["visibility"] == ["app"]
    assert picker.parameters["required"] == ["query"]


def test_picker_returns_choices_without_running_search(monkeypatch):
    import app

    def unexpected_search(**kwargs):
        raise AssertionError("The picker must not run a model")

    monkeypatch.setattr(app.ENGINE, "search", unexpected_search)
    result = app.open_book_search("books about New York City history")
    assert result["status"] == "choose_model"
    assert result["query"] == "books about New York City history"
    assert [choice["key"] for choice in result["choices"]] == [
        "e5-base", "e5-small", "gte-base"
    ]
    assert result["choices"][0]["recommended"] is True


def test_widget_contains_model_controls_and_ranked_results():
    from app import search_widget_html

    html = search_widget_html()
    assert 'id="model-options"' in html
    assert 'id="book-results"' in html
    assert 'requestHost("tools/call"' in html
    assert 'name: "search_books"' in html
    assert "results.map" in html
    assert "results.sort" not in html
    assert '"ui/initialize"' in html
    assert '"ui/notifications/initialized"' in html
    assert '"ui/notifications/tool-input"' in html
    assert '"tools/call"' in html


def test_space_backend_ignores_reserved_port(monkeypatch):
    import app

    seen = {}
    monkeypatch.setenv("PORT", "7861")
    monkeypatch.delenv("APP_PORT", raising=False)
    monkeypatch.setattr(app.uvicorn, "run", lambda _, **kwargs: seen.update(kwargs))
    app.run()
    assert seen["port"] == 7860


def test_gradio_ui_does_not_take_mcp_port():
    from app import demo

    assert demo.ssr_mode is False
