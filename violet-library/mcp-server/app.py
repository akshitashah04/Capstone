from __future__ import annotations

import gradio as gr
import spaces

from runtime import NodeSearchEngine
from service import search_books as validated_search

ENGINE = NodeSearchEngine()


@spaces.GPU(duration=120)
def search_books(
    query: str,
    model: str | None = None,
    language: str = "auto",
    full_text_only: bool = False,
    published_since: int | None = None,
    limit: int = 5,
) -> dict:
    """Search Violet Library's 18,534-book catalog by meaning.

    Choose a model first: e5-base (suggested), e5-small, or gte-base.
    Say "default" to explicitly choose e5-base. If no model is chosen, this
    tool returns model choices without searching. Language filters book
    language, not query language: auto, en, zh, or hi. Returns five ranked
    books by default and at most ten. Relative scores are not probabilities.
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
    description="Search by meaning across English, Chinese, and Hindi books. Select a model; E5 Base is suggested. Results and scores are drawn from the same catalog and search logic as the website.",
    api_name="search_books",
    flagging_mode="never",
    analytics_enabled=False,
)
demo.launch(mcp_server=True)
