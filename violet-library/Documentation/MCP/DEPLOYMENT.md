# Violet Library semantic MCP deployment

**Live release, 2026-12-04:** [Hugging Face Space](https://huggingface.co/spaces/Tox1/violet-library-semantic-mcp) is running. The read-only MCP endpoint is **`https://tox1-violet-library-semantic-mcp.hf.space/mcp/`**. Space launcher commit `edd3629a542b9896baaa71c4c6e14b62ba2047fe` pins Capstone code commit `f62eac0603435b30e4da7bf261364a4667fbca45`. The catalog/search frontend is pinned separately at `436bbff91d0c9b8f138ae4193ddf695491501319`.

## What is live

- One `search_books` MCP tool advertises `readOnlyHint: true`. It accepts a natural-language request plus optional model, language, direct-full-text, year, and result-limit inputs.
- Missing model returns `model_selection_required` and the three choices. E5 Base is suggested; the caller can explicitly choose `default` to use it. E5 Small and GTE Base remain selectable.
- Results use the website's pinned TypeScript query interpretation, model configuration, book vectors, eligibility rules, and ranking modules. Five books are returned by default and at most ten. Scores are relative search signals, not confidence probabilities.
- The 18,534-book snapshot combines 1,884 base records and 16,650 supplemental records. Checksums and sizes are verified before loading. Project Gutenberg records link to its official catalog unless this project hosts a bundled reading page.
- Book/vector/model files are fetched only by GitHub Actions and the remote Space. Team laptops do not need the corpus, vectors, or model weights.

## Verification completed

1. [GitHub Actions run 47450878152](https://github.com/akshitashah04/Capstone/actions/runs/47450878152) passed Python contract tests and real E5 Base, E5 Small, and GTE Base search smoke checks. The extra New York City search verifies trusted links for Gutenberg records.
2. The public MCP endpoint returned one `search_books` tool with `readOnlyHint: true`, `destructiveHint: false`, and only `query` required.
3. A live call without a model returned the three choices without searching.
4. A live E5 Base call for “books on New York City history” returned five ranked records, summaries, scores, and Project Gutenberg/project reading links. The ranking still includes some weak matches; this release does not claim improved relevance.
5. The Space root page returned HTTP 200. **A ChatGPT Pro account-side connection and peer test have not yet been verified.** Do that before telling a stakeholder the ChatGPT integration works end to end.

## Connect in ChatGPT Pro

Open ChatGPT on the web, then use **Plugins → + → Add custom MCP server**, if this option appears for the account. Name it “Violet Library Semantic Search,” set the server URL to `https://tox1-violet-library-semantic-mcp.hf.space/mcp/`, and select no authentication. Review and accept ChatGPT's connection warning. Install the resulting personal plugin.

Start a new chat and select or @mention the plugin. Try “Find books about New York City history.” The tool should return the model choices. Reply “Use E5 Base,” “Use E5 Small,” “Use GTE Base,” or “Use the default.” Then request five books and check titles, summaries, links, and relative scores. Each peer must add the public endpoint to their own supported ChatGPT account; publishing the Space does not install it for them.

[OpenAI's current help page](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) says Pro users can connect custom MCP servers for read/fetch actions; full MCP and workspace publishing are Business/Enterprise/Edu features. Availability can still vary by account or workspace. The live tool is explicitly marked read-only, but ChatGPT acceptance has not been tested in this account.

## Free-host limits

The Space uses an eligible personal ZeroGPU allocation because creating a new CPU compute Space requires a paid Hugging Face plan. Its `@spaces.GPU` function consumes shared GPU quota even though the current Transformers.js query encoder runs on CPU. [Hugging Face's ZeroGPU documentation](https://huggingface.co/docs/hub/spaces-zerogpu) lists **2 minutes per 24 hours for unauthenticated use** and **5 minutes for a signed-in free account**. Queue delays, cold starts, and quota errors are expected. A test call was rejected after anonymous quota ran out. ChatGPT's no-auth connection does not pass a reader's Hugging Face token, so peer use through ChatGPT may hit anonymous limits quickly. Do not promise uninterrupted or high-volume search on this free host.

Do not paste a Hugging Face token into chat or a public repository. ChatGPT's plugin authentication choices are OAuth or no authentication; it cannot present a custom static API key in the connection, according to [OpenAI's authentication guide](https://developers.openai.com/plugins/build/auth). Per-user Hugging Face quota would require a properly tested OAuth connection or a different host. This is a future hosting task, not part of the verified release.

## Operations and rollback

1. Develop on an objective-named Capstone branch. Run `.github/workflows/semantic-mcp-check.yml` and inspect both jobs before release.
2. Update the small launcher in the Space's root `app.py` to the tested Capstone commit SHA. Its dependencies are in the Space's root `requirements.txt`; the implementation lives under `violet-library/mcp-server/`.
3. Wait for the Space to show **Running**. Confirm `/mcp/` returns a tool list with the read-only annotation, then call it with no model and with one explicit model.
4. For a startup failure, read the Space **Container logs**. The mounted Gradio UI must set `ssr_mode=False` so it does not occupy the MCP server port. The backend listens on 7860, not the Space's reserved `PORT` value.
5. To roll back search code, change only the launcher `RELEASE` to the prior tested `e539f5bf79261e8b6789daf2fbf1b8d93b274ceb` and repeat the checks. That release has the read-only endpoint but lacks the Gutenberg link correction.
6. No Hugging Face write token is stored in Capstone. The Space owner updates the launcher through the Space UI.

This public prototype has no NYU login or student profiles. It deliberately does not log raw queries, but Hugging Face and ChatGPT may retain normal service logs under their own policies. Do not send private student information. The MCP release covers semantic catalog search only; Google Books, keyword/hybrid search, and feedback write actions are outside its scope.
