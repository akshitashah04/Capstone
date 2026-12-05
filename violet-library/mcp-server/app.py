from __future__ import annotations

from contextlib import asynccontextmanager
import os

from fastapi import FastAPI
import gradio as gr
from mcp.server.fastmcp import FastMCP
from mcp.types import ToolAnnotations
import spaces
import uvicorn

from runtime import NodeSearchEngine
from service import search_books as validated_search

ENGINE = NodeSearchEngine()


@spaces.GPU(duration=60)
def search_books(
    query: str,
    model: str | None = None,
    language: str = "auto",
    full_text_only: bool = False,
    published_since: int | None = None,
    limit: int = 5,
) -> dict:
    """Search Violet Library's 18,534-book catalog by meaning.

    Ask the reader to choose e5-base (suggested), e5-small, or gte-base.
    "default" explicitly selects e5-base. A missing model returns the choices
    without searching. Book language can be auto, en, zh, or hi. Five books are
    returned by default, at most ten. Scores are relative, not probabilities.
    """
    try:
        return validated_search(
            query=query,
            model=model,
            language=language,
            full_text_only=full_text_only,
            published_since=published_since,
            limit=limit,
            engine=ENGINE,
        )
    except ValueError as error:
        return {"status": "invalid_request", "message": str(error)}
    except Exception:
        return {
            "status": "temporarily_unavailable",
            "message": "The semantic model could not answer right now. Please retry.",
        }


mcp_server = FastMCP(
    "Violet Library semantic search",
    host="0.0.0.0",
    streamable_http_path="/",
    stateless_http=True,
    json_response=True,
)
mcp_server.tool(
    name="search_books",
    title="Search Violet Library books",
    annotations=ToolAnnotations(
        readOnlyHint=True,
        destructiveHint=False,
        idempotentHint=True,
        openWorldHint=False,
    ),
)(search_books)


@asynccontextmanager
async def lifespan(_: FastAPI):
    async with mcp_server.session_manager.run():
        yield


app = FastAPI(lifespan=lifespan)
app.mount("/mcp", mcp_server.streamable_http_app())

demo = gr.Interface(
    fn=search_books,
    inputs=[
        gr.Textbox(label="Book request", placeholder="I study business and want a gentle introduction to AI"),
        gr.Dropdown(
            choices=["e5-base", "e5-small", "gte-base", "default"],
            value=None, label="Semantic model",
        ),
        gr.Dropdown(choices=["auto", "en", "zh", "hi"], value="auto", label="Book language"),
        gr.Checkbox(value=False, label="Direct full-text access only"),
        gr.Number(value=0, precision=0, minimum=0, label="Published since (0 = any year)"),
        gr.Number(value=5, precision=0, minimum=1, maximum=10, label="Books to return"),
    ],
    outputs=gr.JSON(label="Ranked books"),
    title="Violet Library semantic search",
    description="Search by meaning across English, Chinese, and Hindi books. Select a model; E5 Base is suggested. Results and scores use the same pinned catalog and search modules as the website.",
    api_name="search_books",
    flagging_mode="never",
    analytics_enabled=False,
)
app = gr.mount_gradio_app(app, demo, path="/", run_history=False, ssr_mode=False)


def run() -> None:
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("APP_PORT", "7860")))


if __name__ == "__main__":
    run()
