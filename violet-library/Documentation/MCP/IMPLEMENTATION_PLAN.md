# Semantic Search MCP implementation record

## Objective

Let a reader ask ChatGPT for Violet Library books using the existing semantic search, choose among E5 Base, E5 Small, and GTE Base, and receive five ranked books by default with summaries, links, and relative scores. No book catalog or model files are installed on a team laptop.

## Design decisions and reasons

| Decision | Reason |
| --- | --- |
| Pin the frontend at `436bbff91d0c9b8f138ae4193ddf695491501319` | Catalog, vector files, model revisions, and ranking rules must agree. |
| Run the website's TypeScript search modules in a remote Node process | Avoid a second, drifting implementation of query interpretation and ranking. |
| Verify catalog/vector sizes and SHA-256 hashes before search | Reject incomplete or mismatched remote assets. |
| Use an explicit model choice, with E5 Base suggested | Preserve reader control while giving a sensible starting point. |
| Use a separate FastMCP endpoint next to the Gradio test page | Gradio's generated MCP tool omitted a read-only annotation; ChatGPT Pro supports read/fetch connections. |
| Mark the MCP tool read-only, non-destructive, and closed-catalog | Accurately describe what the tool does to MCP clients. |
| Use the official Gutenberg landing page for Gutenberg records without a bundled reader | Some inherited metadata pointed to an unrelated mirror domain. |
| Use free Hugging Face ZeroGPU | The eligible account could create this compute Space without a payment method. Its daily quota is a prototype constraint. |

## Files and roles

| Path | Purpose |
| --- | --- |
| `mcp-server/service.py` | Validate query, model, language, year, access, and result limit; return model choices or structured results. |
| `mcp-server/runtime.py` | Fetch the pinned frontend only on the remote host, install its locked Node dependencies, and serialize model requests. |
| `mcp-server/engine.mjs` | Load checked catalog/vector files, call the website's semantic modules, prepare summaries and trusted reading links. |
| `mcp-server/app.py` | Serve the public read-only MCP tool and Gradio test page on one ASGI app. |
| `mcp-server/tests/` | Contract checks for model selection, validation, MCP metadata, and ZeroGPU startup settings. |
| `.github/workflows/semantic-mcp-check.yml` | Run contract checks and real searches with all three models on temporary GitHub runners. |
| `Documentation/MCP/DEPLOYMENT.md` | Current URL, account connection guide, live checks, free-host limits, operations, rollback. |

## Work completed

1. Created objective-named branch `build-semantic-search-mcp` in `akshitashah04/Capstone`.
2. Built a remote search worker using the 18,534-book pinned catalog, prepared vectors, and website search modules.
3. Added model-choice, input-validation, error, and result contracts. Missing model returns choices without ranking.
4. Added GitHub Actions contract and three-model smoke checks. Final code check: [run 47450878152](https://github.com/akshitashah04/Capstone/actions/runs/47450878152), both jobs passed.
5. Created public Space `Tox1/violet-library-semantic-mcp` and pinned release code `f62eac0603435b30e4da7bf261364a4667fbca45`. Space commit `edd3629a542b9896baaa71c4c6e14b62ba2047fe` was observed Running.
6. Tested the public `/mcp/` endpoint. Tool metadata declares read-only search, missing-model call returned choices, and a live E5 Base query returned five ranked books.
7. Replaced inherited mirror URLs for Gutenberg records with official Gutenberg pages while retaining the project's bundled reading pages.

## Verification still required

- Connect the public endpoint in the user's ChatGPT Pro account and make an actual ChatGPT tool call. The MCP protocol and search have been tested over HTTPS, but account-side installation has not.
- Have at least one peer connect in their own supported account. Anonymous ZeroGPU quota may block repeated calls.
- Compare a larger fixed query set in the browser and MCP endpoint before claiming exact score or order parity across environments.
- Evaluate recommendation quality with student and librarian judgments. The release reuses the current ranker; it does not cure weak matches.
- Decide on a more reliable host or OAuth path if the project needs sustained peer traffic. The free ZeroGPU quota is too small for production use.

The current [deployment runbook](DEPLOYMENT.md) is the source of truth for connection and rollback.
