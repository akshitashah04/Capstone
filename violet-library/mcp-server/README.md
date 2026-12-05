---
title: Violet Library Semantic MCP
emoji: 📚
colorFrom: purple
colorTo: indigo
sdk: gradio
app_file: app.py
pinned: false
---

# Violet Library semantic MCP

The public [Hugging Face Space](https://huggingface.co/spaces/Tox1/violet-library-semantic-mcp) offers a Gradio test page and a read-only MCP endpoint at `https://tox1-violet-library-semantic-mcp.hf.space/mcp/`.

## Reader flow in ChatGPT

1. Mention the connected Violet Library app and write a natural-language book request, such as “I study business and want a gentle introduction to AI.”
2. The `open_book_search` tool opens a small panel. It does not run a search. Check or edit the displayed query, then choose E5 Base, E5 Small, or GTE Base. E5 Base is suggested but not preselected.
3. Press **Search books**. The panel calls the app-only `search_books` tool against the pinned 18,534-book catalog. It shows five books in server rank order, with their source summaries, links, and relative scores. **More options** reveals up to five more from the same response.
4. The panel reports the time spent on its search call. ChatGPT's time to open the panel and free-host queue or cold-start delays can add to the total time.

The model-visible picker and app-only search split prevents ChatGPT from silently choosing a model or rewriting the displayed ranking. Search remains read-only. The catalog and model files are fetched only on the remote host, not on team laptops. No profile storage or deliberate raw-query logging is included. Scores are relative relevance signals, not confidence percentages.

A live ChatGPT Free test on 2026-12-05 opened the picker and completed an E5 Base search for New York City history. The panel reported 26.8 seconds for that one search call; five results appeared initially and More options displayed all ten in descending score order. [See the test chat](https://chatgpt.com/c/6b1472ab-9740-83ea-be6a-5b1781a3a5f8). The tool supports all three models in CI, but the other two have not been clicked through in ChatGPT. The test also showed some weak topical matches, so the scores should not be read as quality guarantees.

This is a free research prototype. ZeroGPU has small shared quotas and cold starts, so repeated searches may be delayed or temporarily unavailable. See the [deployment guide](../Documentation/MCP/DEPLOYMENT.md), [result-flow design](../Documentation/MCP/CHATGPT_RESULT_FLOW.md), and [OpenAI's MCP UI guide](https://developers.openai.com/plugins/build/chatgpt-ui).
