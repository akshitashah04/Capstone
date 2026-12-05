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

The public [Hugging Face Space](https://huggingface.co/spaces/Tox1/violet-library-semantic-mcp) offers a Gradio test page and a read-only MCP book search at `https://tox1-violet-library-semantic-mcp.hf.space/mcp/`.

Search the pinned 18,534-book catalog by meaning. Choose E5 Base, E5 Small, or GTE Base; E5 Base is suggested, and an explicit “default” chooses it. Results include five books by default, up to ten, with source-based summaries, reading links, and relative scores. The tool has no profile storage or deliberate query logging. Catalog and model files are fetched only on the remote host.

The endpoint is verified over HTTPS. ChatGPT account-side installation remains to be checked. Free ZeroGPU has small daily quotas and cold starts, so this public research prototype is not a high-volume service. See the [deployment and peer setup guide](../Documentation/MCP/DEPLOYMENT.md).
