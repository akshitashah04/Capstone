# E5 model loading reliability — 2026-12-04

## Observed problem

The live site displayed “The semantic model stopped responding” during E5 Base search. That text comes from a 60-second inactivity timer in `frontend/src/main.ts`; it does not by itself prove a model crash.

## Code-level cause

`warmSearch()` or the search path can start model loading before the embedding request. The old worker cached the first loading promise, but it attached a progress callback only when that promise was first created. A warmup starts without that callback, so a later search receives no download progress while the same load continues. The main thread can terminate that still-active worker after 60 seconds of silence.

## Change

- Put encoder loading in `frontend/src/model-loader.ts`, which lets a search subscribe to a warmup already in progress and removes the listener when the load ends.
- Distinguish loading from question encoding in worker progress messages. The main thread now allows 180 seconds without progress while loading and 90 seconds while encoding, then shows a stage-specific error. These are inactivity limits, not promised total search times.
- Make E5 Base the desktop default; compact/mobile devices continue to use E5 Small. The model selector shows E5 Base first.
- Keep explicit user model selection and Google Books search available.

## Verification

The branch CI first failed on a regression test proving warmup progress was missing and on the old GTE default. It then runs the full frontend test suite and TypeScript/Vite production build after the fix. A live-browser E5 Base smoke test is required after GitHub Pages deploys the merge.

The regression test covers loader subscriptions and retry after a failed load. It does not simulate every browser network or memory failure; a stage-specific timeout remains the fallback for genuinely stalled loads.

## Team operation

To reproduce or inspect the fix without downloading any book data to a teammate's laptop, open the branch's GitHub Actions workflow `Verify E5 loading fix` and inspect the frontend test/build job. On the live site, choose E5 Base and submit a catalog query. The first search can still download the model from Hugging Face; later searches use browser cache where available. If the stage-specific error persists, record the query, browser, device, connection, and exact message.
