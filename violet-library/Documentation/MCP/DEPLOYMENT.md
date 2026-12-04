# Violet Library semantic MCP deployment

**Release state (2026-12-04):** Public Hugging Face Space created at [Tox1/violet-library-semantic-mcp](https://huggingface.co/spaces/Tox1/violet-library-semantic-mcp). The read-only MCP endpoint is `https://tox1-violet-library-semantic-mcp.hf.space/gradio_api/mcp/`. The hosted launcher pins a tested Capstone commit. Live endpoint and three-model checks are part of the release gate below.

## Why this host

GitHub Pages runs the Violet Library website, but cannot answer MCP calls or run the models for ChatGPT. The selected Hugging Face account offered a free public ZeroGPU Gradio Space. The website remains on Pages. This Space holds temporary catalog/model files remotely and exposes one `search_books` tool. There is no dataset or model installation on team laptops.

ZeroGPU requires a `@spaces.GPU` function to start. The published Gradio search function has that marker. This allocates shared GPU quota even though the pinned Transformers.js query encoder currently runs on the Space CPU. It is a practical free prototype host, not a cost or capacity guarantee. A later production host should move encoding to an actual GPU path or choose a suitable CPU service.

## Search path

```text
ChatGPT MCP call / Space test form
  → Python input validation and explicit model choice
  → remote Node process
  → pinned website TypeScript query interpretation and encoder
  → SHA-256 checked 18,534-book catalog and prepared book vectors
  → website eligibility filters, cosine ranking, duplicate handling
  → five results by default, up to ten, with links and relative scores
```

The Space fetches only the frontend subtree from Capstone commit `436bbff91d0c9b8f138ae4193ddf695491501319` into its own temporary filesystem. It uses the frontend's locked npm dependencies, pinned model revisions, and checked catalog manifest. On a cold restart it may take longer to fetch and install the remote runtime. Queries and student identifiers are not deliberately logged or stored by our code. Hugging Face and ChatGPT may retain standard service logs subject to their own policies. Do not submit private student information to the public prototype.

## Version control and release

1. Make changes on an objective-named branch in `akshitashah04/Capstone`.
2. Run `.github/workflows/semantic-mcp-check.yml`; the contract and all three real-model searches must pass.
3. Compare at least ten fixed queries per model against the website before any claim of exact cross-platform parity. The current remote Node implementation imports the website modules directly, but browser and Node execution can differ slightly.
4. Merge the reviewed branch to `main` after checks.
5. Update only the `RELEASE` commit in the Space's root `app.py` to the tested Capstone commit, then wait for the Space to show **Running**.
6. Check `/gradio_api/mcp/schema` for one `search_books` tool and its parameter types.
7. Run a missing-model request and a real search for each model. Confirm book IDs, ordering, scores, and HTTPS reading URLs.
8. To roll back, set the Space launcher `RELEASE` to the previous tested Capstone commit and recheck the endpoint. Hugging Face's Space commit history also preserves the prior launcher.

No Hugging Face write token is stored in Capstone. The Space owner updates the small launcher in the Space UI. If automated deployment is added later, use a dedicated secret scoped only to this Space.

## ChatGPT Pro connection

1. In ChatGPT, open **Settings → Apps & Connectors** (the exact menu wording may vary), enable developer mode if prompted, and add a custom MCP connector.
2. Enter `https://tox1-violet-library-semantic-mcp.hf.space/gradio_api/mcp/` as the server URL; choose read-only access.
3. Ask: “Find books about New York City history.” The tool should request a model choice.
4. Reply: “Use E5 Base” or “Use the default.” Then test E5 Small and GTE Base explicitly.
5. Ask for up to ten books or specify `en`, `zh`, or `hi` as the book language.

Each teammate connects the public endpoint in their own supported ChatGPT account. A link to the Space does not install a personal ChatGPT connector for others.

## Limits and operations

- The public Space and catalog are a prototype; no real NYU sign-in or student profiles.
- Only semantic catalog search is offered. Google Books, keyword, hybrid, and feedback write actions are outside this MCP release.
- E5 Base is suggested, but the service will not silently search when the model is missing. `default` explicitly means E5 Base.
- Scores are relative search signals, not calibrated confidence values.
- Input is limited to 500 characters and at most ten results. The remote worker handles one inference at a time and returns a retry message if it times out.
- A free Space can sleep, queue, or exhaust shared usage. Check the Space **App** and **Logs** tabs before diagnosing a search failure.
- No book corpus or model weights are saved on a team laptop. GitHub Actions runners and Hugging Face hold temporary copies.
