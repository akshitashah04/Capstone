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

Read-only semantic book recommendations from the public Capstone catalog. Select E5 Base, E5 Small, or GTE Base. E5 Base is suggested but never silently selected. Data and model files are fetched on the remote Space, not on a team laptop.

MCP endpoint: `https://tox1-violet-library-semantic-mcp.hf.space/gradio_api/mcp/`

This service runs the same pinned TypeScript query encoder and ranking modules as the browser prototype. It returns five books by default, up to ten, with source-grounded summaries and relative relevance scores. It has no profile storage or query logging. Free Space cold starts and public resource limits apply.
