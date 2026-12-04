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
