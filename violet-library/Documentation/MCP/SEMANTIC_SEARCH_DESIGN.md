# Semantic Search MCP Design

**Status:** Design for review, 2026-12-04. No MCP service is deployed by this document.

## Goal

Let a ChatGPT Pro user search Violet Library's own open-access catalog in a conversation and receive the same semantic recommendations the website would show for the same query, selected model, and filters. Keep book data and model files off team laptops. The connection is read-only.

## Scope

The first release searches the Violet Library catalog only. A student must choose E5 Base (the suggested default), E5 Small, or GTE Base before a search runs, and may ask for English, Chinese, or Hindi books, direct full text, and a publication-year floor. The tool returns 5 ranked books by default and up to 10 when requested, matching the website's current result limit. Keyword search, hybrid search, Google Books, student login, profiles, feedback submission, and book full-text ingestion are outside this release.

In ChatGPT, model and filters are chosen in ordinary language, such as “Using E5 Base, find Hindi novels about village life.” If no model was named, ChatGPT should first ask the student to choose one, with E5 Base shown first as the suggested default. Saying “use the default” counts as choosing E5 Base. The MCP tool also exposes explicit parameters, and the server refuses to run a search without a model.

## Current implementation and constraint

The website at `/libraries/` runs semantic query encoding and ranking in a Web Worker in each visitor's browser. Its catalog manifest declares 1,884 base records plus 16,650 supplemental records. It loads precomputed book vectors for all three models from GitHub Pages assets. The existing feedback service never runs catalog search. GitHub Pages cannot answer remote MCP tool calls or execute these models. A remote process must therefore load the pinned catalog, vectors, and compatible query encoder.

The website currently has a 60-second worker inactivity timer. A warmup can start model loading without a progress listener, so an active download can appear silent to a later search. Repair and regression-test that behavior before using the website as a parity reference.

## Approaches considered

| Approach | Fit | Constraint |
| --- | --- | --- |
| Hugging Face ZeroGPU Gradio Space | Recommended: remote model compute and a native MCP endpoint, with no book files on laptops | Free personal account must qualify; cold starts and daily quota must be measured |
| Render free Node service | Can reuse more TypeScript directly | 512 MB memory and idle spin-down make three model serving uncertain |
| Cloudflare Workers AI plus Vectorize | Managed embedding and vector search | Uses a different model and free vector storage is below the full 18,534-book, 384/768-dimension index; cannot promise website parity |

The recommendation is conditional: verify the owner's Hugging Face account can create a free ZeroGPU Space, and run a deployed parity test before connecting it to ChatGPT. Do not claim identical rankings until that test passes.

## Components and data flow

```text
Student asks in ChatGPT, optionally naming model and filters
  -> if model is missing, ask student to choose E5 Base (suggested default), E5 Small, or GTE Base
  -> read-only search_books MCP tool
  -> remote Gradio Space
  -> pinned Violet Library manifest + catalog + matching vectors
  -> encode the question with the selected model and matching query rules
  -> apply catalog filters, cosine ranking, deduplication, and display rules
  -> 5 ranked books (up to 10), each with summary, link, and relative score
  -> ChatGPT presents the returned books and source links
```

The Space will fetch version-pinned release assets directly from the repository or a hosted artifact during deployment/startup. Its model cache and catalog stay on the remote host. The Space will never pull the book corpus to the user's laptop. The existing website can remain on GitHub Pages; a release manifest identifies the same data snapshot used by both paths.

The server-side ranking implementation must match the website's query interpretation, model revision, pooling, vector normalization, eligibility rules, cosine calculation, GTE focus handling, gap cutoff, duplicate suppression, and score formatting. If different runtime libraries produce small floating-point differences, use deterministic tie handling and test the ranked IDs and displayed scores before release. Any logic that cannot be kept in sync should be moved into a shared versioned component or validated by cross-runtime contract tests.

## Tool contract

`search_books(query, model?, language?, full_text_only?, published_since?, limit?)`

- `query`: nonempty natural-language request, maximum 500 characters.
- `model`: `e5-base`, `e5-small`, or `gte-base`; `default` explicitly maps to `e5-base`. When absent, return `model_selection_required` with E5 Base listed first and do not search.
- `language`: `auto` by default, `en`, `zh`, or `hi`; this filters book language, not the language of the question.
- `full_text_only`: false by default.
- `published_since`: optional valid year supported by the website.
- `limit`: 5 by default; integer from 1 to 10.

Once a model has been selected, return a structured payload with query, model, catalog revision, applied filters, result count, and an ordered results array. Each result has rank, stable book ID, title, authors, year, language, a short source-grounded description, reading URL, and the same displayed relative score used by the website. Scores must be described as relative search signals, never confidence percentages. Return a clear empty result when the catalog has no suitable match; never invent a book or substitute Google results.

## Reliability and privacy

Validate all inputs and cap query length and result count. A missing or invalid model must return the three allowed choices, with E5 Base suggested, without silently choosing it. Limit concurrent inference, return a retryable error when a model is still loading or the free host is unavailable, and surface quota exhaustion honestly. Add health and release-version checks. Treat catalog descriptions as untrusted content; return them as data, not instructions. Do not store chat questions, student profiles, or personal identifiers in the MCP service. Log only operational errors and non-identifying timing metrics. Publish no model or API credentials in GitHub.

The account owner must create or authorize the Space and give its deployment workflow a narrowly scoped secret. The existing fine-grained dataset token may not grant write access to a new Space. ChatGPT Pro's custom MCP connection is read-only, which fits this tool.

## Peer testing

After deployment, share the public HTTPS MCP endpoint and a short test guide with teammates. Each tester adds the endpoint as a read-only custom MCP connection in their own ChatGPT Pro account, then tries an unspecified-model query, an explicit E5 Base query, and another model. A personal connection is not automatically installed for teammates. If a private Space or authenticated quota is used, each tester configures their own Hugging Face credential through the connection's authentication setting; no token belongs in the repository or chat. Record test results without storing private student questions. Free Space quota and cold-start delays can limit a group test.

## Verification and acceptance

1. Verify the owner account is eligible for a free ZeroGPU Space and that ChatGPT Pro can discover the deployed tool over HTTPS.
2. Test tool schema, bounds, malformed input, empty results, source URLs, and no-data-on-laptop setup.
3. For each model, compare at least 10 fixed queries across English, Chinese, Hindi, direct full text, and no-match cases against the browser at the same catalog revision. Require the same ranked book IDs through rank 10 when 10 exist and displayed scores within 0.1 point. Investigate any mismatch before release.
4. Measure warm and cold response times, the first-use queue, and quota behavior on the free host. Record actual measurements; do not assert a production SLA from the free tier.
5. Connect the read-only MCP tool in ChatGPT Pro. Verify an unspecified model leads to a student-facing choice prompt and no search; an explicit “use the default” selects E5 Base; and an explicitly named model searches immediately. Run prompts for each model and book-language filter. Verify ChatGPT shows the returned titles, scores, summaries, and links without changing their order.
6. Document connection steps, deployment ownership, release/update procedure, rollback, and free-tier limits in the repository.

## Known release dependency

A free personal Hugging Face account must be verified, in good standing, and older than 30 days to host a ZeroGPU Space. If the account does not qualify or parity cannot be achieved on that host, stop before claiming a live MCP integration and choose another remote host with the user's consent. The repository branch and tests remain useful regardless of host.
