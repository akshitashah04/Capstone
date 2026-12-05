"""The ChatGPT endpoint must advertise a truly read-only search tool."""

from mcp.types import ToolAnnotations


def test_chatgpt_tool_is_read_only():
    from app import mcp_server

    tools = mcp_server._tool_manager.list_tools()
    assert len(tools) == 1
    tool = tools[0]
    assert tool.name == "search_books"
    assert isinstance(tool.annotations, ToolAnnotations)
    assert tool.annotations.readOnlyHint is True
    assert tool.annotations.destructiveHint is False
    assert tool.annotations.openWorldHint is False


def test_chatgpt_model_choice_is_optional():
    from app import mcp_server

    tool = mcp_server._tool_manager.list_tools()[0]
    assert "query" in tool.parameters["required"]
    assert "model" not in tool.parameters["required"]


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
