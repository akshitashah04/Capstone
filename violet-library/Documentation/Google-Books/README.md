# Google Books search integration

This branch adds a Google Books option to Violet Library. The API supplies the first page of up to 40 free eBooks. Google chooses that candidate pool. Violet Library can show Google's order or rerank those candidates with its existing browser encoder and a small keyword signal. No bulk Google catalog is copied into Git or onto a teammate's laptop.

## Visitor flow

1. Choose **Google Books (live free eBooks)** in Search method and enter a natural question.
2. The existing remote feedback service calls Google's Volumes API with `filter=free-ebooks`, `printType=books`, and `maxResults=40`.
3. The browser receives only the returned metadata. It preserves the provider order and computes a separate ranking over books with descriptions. Desktop uses GTE Base; compact devices use E5 Small.
4. **Our ranking** shows ten descending relevance scores, then five more on request. **Google's order** shows ten original provider positions, then five more. Google does not return a numeric relevance score.
5. A signed, short-lived list of returned Google IDs permits feedback on up to 15 displayed results. The token is checked by the service; it is not a book dataset.
6. Google results offer source links and citation copy. They are not added to the local catalog reading list in this first release.

The existing catalog models keep their five-then-ten display and current ranking path. Google search can return fewer than 15 usable books. The interface must show only real returned books.

## Code map

| File | Responsibility |
| --- | --- |
| `frontend/src/google-books.ts` | Build bounded query and normalize Google metadata |
| `frontend/src/google-search.ts` | Call the remote service and handle safe API errors |
| `frontend/src/main.ts` | Search method, two result views, score and paging |
| `frontend/src/search.ts` | Optional 15-hit limit for Google reranking |
| `feedback-api/worker/google-service.js` | Google request, rate limit, and signed result proof |
| `feedback-api/worker/index.js` | Service route and feedback token verification |
| `feedback-api/worker/validation.js` | Google mode and 15-book feedback validation |

## Setup record — 1 December 2026

- Created the dedicated Google Cloud project `nyu-library-books-prototype` under No organization.
- Enabled `books.googleapis.com` in that project.
- Created `NYU Libraries Prototype – Books API`, restricted to Books API. The key value is not in this repository.
- No payment details were entered during setup. The free trial was not started.
- The existing Capstone feedback Site currently reports no owner or editor access for this connected account. Its owner must add `GOOGLE_BOOKS_API_KEY` as a secret in that Site and deploy the updated feedback service before this branch is merged.
- Google Books results have not yet been tested through the public Capstone app; the branch remains a draft until the service is configured and verified.

For the Site owner and release engineer, use the [step-by-step handoff](HANDOFF.md) or its [PDF copy](HANDOFF.pdf).

## Remote setup and release order

Violet Library can reuse the existing NYU Library Next Google Books connection by setting `GOOGLE_BOOKS_PROXY_URL` on the feedback Site to `https://nyu-library-next-capstone.sound-park-7168.chatgpt.site/api/books`. The proposal Site's `GOOGLE_BOOKS_API_KEY` remains a runtime secret there. The proposal proxy must support `access=free-ebooks`. For a standalone feedback deployment, configure a Books API–restricted `GOOGLE_BOOKS_API_KEY` directly in its remote secret configuration. Review the chosen Google Cloud project's quota and billing conditions before public use. The service omits provider error bodies and credentials from visitor responses.

1. Run `Verify Google Books branch` in GitHub Actions; it tests and builds on a temporary runner.
2. Deploy the proposal worker first when using the shared connection. Run the branch workflow with `live=proposal` to verify it. Deploy the feedback worker using its existing Site and database. Run `live=feedback` and confirm it returns a signed result and accepts a synthetic rating.
3. Merge the branch only when the service is ready. The Capstone Pages workflow then builds the new selector and site.
4. Test a natural question, language filter, both orders, 10-plus-5 paging, book links, and feedback on the public `/Capstone/libraries/` route.

If the key or service is unavailable, the Google method reports an error. The existing catalog methods continue working. The current Google reranker is a baseline; compare it with a compact pairwise reranker on a frozen question set before changing the default. Score values are search signals, not confidence probabilities.

Sources: [Google Books API use](https://developers.google.com/books/docs/v1/using), [Volumes search reference](https://developers.google.com/books/docs/v1/reference/volumes/list), and `proposal/src/discovery.js` for the team's earlier Google mapping.
