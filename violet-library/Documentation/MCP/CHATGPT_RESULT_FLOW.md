# ChatGPT model choice and ranked results design

## Evidence and decision

The first live ChatGPT search connected successfully, but a plain request selected E5 Base without asking. ChatGPT also displayed ranks 6–8 in a different order than the server returned, producing scores 76.8, 76.8, then 77.5. Replaying ChatGPT's exact expanded query against the MCP endpoint confirmed that the server returned ranks 6–8 as 77.5, 76.8, 76.8. The gap is in ChatGPT's tool use and answer formatting, not the search engine.

Two lighter options were considered: stronger tool prose and a stricter optional `model` field. Neither can guarantee a reader choice or preserve presentation order because ChatGPT can still choose arguments and rewrite a text answer. The selected approach is a small in-chat MCP Apps panel whose book list is rendered directly from the server response.

## Interaction

1. A reader mentions `@Violet Library Search` and writes a natural-language book request.
2. ChatGPT calls model-visible `open_book_search(query)`. This opens the panel immediately and does not run a search or consume ZeroGPU search time.
3. The panel shows the exact query it received in an editable field. It offers E5 Base (suggested), E5 Small, and GTE Base. None is selected automatically.
4. When the reader chooses a model and presses Search, the panel calls app-visible `search_books` with the displayed query, selected model, and a limit of ten.
5. The panel renders the first five books in the server's array order. More options reveals up to five more without a second search. Each card shows the server's rank, title, author, short summary, source link, and relative score.
6. A new query or model choice starts another search only after the reader presses Search.

## Boundaries

- The search tool stays read-only and retains validation, the three models, and the pinned 18,534-book catalog.
- The model can open the panel but cannot call the app-visible search tool directly in ChatGPT. The panel owns model selection and displays the authoritative order.
- The panel treats book metadata as untrusted text, allows only HTTPS links, and never executes content from the catalog.
- The panel shows loading, empty, invalid-request, and temporary-unavailable states. It shows the measured search-call duration, while ChatGPT's own reasoning time remains outside that number.
- No catalog or model files are stored on team laptops.

## Acceptance checks

- A plain ChatGPT request opens a model picker before any search.
- No model call occurs until the reader chooses one.
- The displayed ten ranks, titles, links, and scores equal the MCP response in order; the first five appear initially.
- E5 Base, E5 Small, and GTE Base remain selectable.
- The live Free-account test works after refreshing the plugin; the Pro-account test follows separately.
- GitHub Actions tests and the remote Space rebuild pass.

## MCP Apps initialization and live test

The first deployed panel opened but stayed blank in ChatGPT Free. Its console reported `MCP app initialization timed out`. The UI had used ChatGPT's older `window.openai.callTool` alias without performing the required MCP Apps iframe handshake. The corrected panel sends `ui/initialize`, waits for the host reply, sends `ui/notifications/initialized`, receives the tool input notification, and calls the app-only search through `tools/call`. The search button remains disabled until initialization finishes and a model is chosen. A contract test guards the handshake messages. The browser test must still confirm rendering and search after deployment.
