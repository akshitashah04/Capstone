# Semantic Search MCP Implementation Plan

> Implementation checklist for the read-only Violet Library MCP release. Work runs in GitHub Actions and a remote Hugging Face Space; no book or model files are stored on a team laptop.

**Goal:** Make the current semantic catalog searchable from ChatGPT Pro with an explicit choice of E5 Base, E5 Small, or GTE Base, and ranked results that match the website.

**Architecture:** A Gradio MCP endpoint on a free eligible ZeroGPU Space accepts a validated query. A remote encoder creates the query vector; the existing Violet Library ranking rules and pinned precomputed book vectors produce the results. The Space returns structured records and no visitor data is persisted.

**Tech stack:** Python 3.10/3.12, Gradio with MCP, PyTorch/Transformers on ZeroGPU, Node 22 for the existing TypeScript ranking modules, GitHub Actions, Hugging Face Hub.

## Global constraints

- Catalog source: pinned Capstone manifest, 1,884 base plus 16,650 supplemental records; reject a mismatched checksum.
- Semantic catalog search only; no Google Books, keyword, or hybrid mode in this release.
- Model choice must be explicit. If omitted, return the three choices with E5 Base first; an explicit “default” means E5 Base.
- Five results by default, at most ten; relative scores are not confidence percentages.
- No book data, vectors, model files, or raw query logs on a team laptop.
- The public demo must use only free hosting; stop before release if eligibility or quota makes the selected host unworkable.
- Do not expose a credential in Git, chat, logs, or the client response.

## Task 1 — Validate the host before deployment

- [ ] Sign in to the intended Hugging Face account and verify that it can create a free ZeroGPU Gradio Space.
- [ ] Create a public Space named for Violet Library semantic search with ZeroGPU hardware. Record its permanent `/gradio_api/mcp/` URL.
- [ ] Confirm that a small read-only Gradio MCP tool can be discovered from ChatGPT Pro before spending model-compute time.
- [ ] Record account eligibility, selected hardware, and the observed unauthenticated/authenticated quota in `Documentation/MCP/DEPLOYMENT.md`.

**Gate:** A public HTTPS MCP endpoint is discoverable; otherwise choose a different free host before proceeding.

## Task 2 — Implement and test the tool contract

**Files:** `violet-library/mcp-server/app.py`, `service.py`, `tests/test_contract.py`.

- [ ] Write failing tests for missing-model selection, explicit `default` mapping to `e5-base`, invalid model and language, empty/long query, invalid year, result-limit bounds, and no logging of query text.
- [ ] Add input validation and structured `model_selection_required`, `results`, `empty`, and `retryable_error` responses.
- [ ] Expose a single read-only `search_books` tool with query, model, language, direct-full-text, publication-year, and limit inputs.
- [ ] Run `python -m pytest violet-library/mcp-server/tests/test_contract.py` in GitHub Actions.

**Gate:** The tool never searches without an explicit model and never returns more than ten results.

## Task 3 — Reuse website ranking on the remote host

**Files:** `violet-library/mcp-server/rank.mjs`, `catalog.py`, `encoder.py`, `tests/test_parity.py`.

- [ ] Fetch only the pinned catalog, manifest, and vector files on the remote Space or GitHub runner; verify byte counts and SHA-256 values before loading.
- [ ] Use the repository's existing `query-intent.ts`, `semantic-query.ts`, `search.ts`, `languages.ts`, and `book-access.ts` ranking/format rules through a remote Node adapter, rather than duplicating them by hand.
- [ ] Produce query embeddings on the remote GPU with the exact pinned model revisions, query prefixes, pooling, and normalization documented in `model-config.ts`.
- [ ] Run at least ten fixed queries per model across English, Chinese, Hindi, direct full text, and no-match cases. Compare the ranked book IDs to the current browser/Node reference and require displayed scores within 0.1 points.
- [ ] Investigate every parity failure before releasing the endpoint. Keep the test vectors and expected IDs in Git; do not store full books on a laptop.

**Gate:** All three models pass the parity test at the same catalog revision.

## Task 4 — Package, deploy, and operate

**Files:** `violet-library/mcp-server/README.md`, `requirements.txt`, `space/README.md`, `.github/workflows/semantic-mcp.yml`, `Documentation/MCP/DEPLOYMENT.md`.

- [ ] Pin Python, Gradio, Transformers, PyTorch, Node, and model revisions. Keep the Space source small; fetch model and catalog assets on the remote host.
- [ ] Add remote tests, production packaging, and a health/revision check to GitHub Actions.
- [ ] Add a new GitHub Actions secret scoped to the Space, `HF_MCP_TOKEN`, with write access only to that Space. The earlier dataset-scoped token must not be broadened.
- [ ] Deploy from the tested commit, check `/gradio_api/mcp/schema`, then call `search_books` over HTTPS with a real E5 Base query.
- [ ] Document cold start, quota exhaustion, retry behavior, monitoring, and rollback to the previous Space revision.

**Gate:** The public endpoint returns actual catalog books and stable source links.

## Task 5 — Connect and test in ChatGPT

- [ ] Add the Space HTTPS MCP URL as a read-only custom MCP connection in ChatGPT Pro.
- [ ] Ask for books without naming a model; verify ChatGPT asks the student to choose and does not silently search.
- [ ] Test an explicit E5 Base query, E5 Small query, GTE Base query, language filter, and “show more” request.
- [ ] Share the endpoint and test guide with peers; each tester connects it in their own supported account.
- [ ] Update `violet-library/README.md`, `Documentation/README.md`, and the MCP handover with the live URL, catalog revision, test results, and limits.

**Done when:** The user can search in ChatGPT and see the same ranked books, summaries, links, and relative scores as the Violet Library site, without storing the corpus on their laptop.
