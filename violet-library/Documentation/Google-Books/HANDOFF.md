# Google Books integration: owner handoff

**Status:** Google setup and code are ready; the live release is pending. **Date:** 1 December 2026 (New York).  
**Repo:** [akshitashah04/Capstone](https://github.com/akshitashah04/Capstone) | **Branch:** `Vedant-Google-modification` | [Draft PR #1](https://github.com/akshitashah04/Capstone/pull/1)

> **Why the handoff is needed.** The ChatGPT/Sites account connected to this work has no owner or editor role on the existing **Violet Library Capstone Feedback** Site. It can update the Capstone GitHub branch and the signed-in Google Cloud project, but it cannot add a secret or deploy code to that Site. GitHub collaborator access and Google Cloud access do not grant Sites access. The Site owner must add the key. The owner can deploy the service, or invite this connected account as an editor to let me deploy it. No ownership transfer is required.

## Current status

| Area | State | Evidence or location |
| --- | --- | --- |
| Google Cloud project | Created under No organization | [`nyu-library-books-prototype`](https://console.cloud.google.com/apis/credentials?project=nyu-library-books-prototype) |
| Books API | Enabled | `books.googleapis.com` in that project |
| API key | Created; restricted to Books API | [Key entry in Google Cloud](https://console.cloud.google.com/apis/credentials?project=nyu-library-books-prototype) |
| Payment | No payment details entered; free trial not started | Check billing and quota again before public use |
| Capstone code | Ready on work branch; PR remains draft | [Pull request #1](https://github.com/akshitashah04/Capstone/pull/1) |
| Automated checks | Passed for latest branch commit | [Verify Google Books branch](https://github.com/akshitashah04/Capstone/actions/runs/46807180814) |
| Capstone feedback Site | Existing service is live; Google update is not deployed | [Violet Library Capstone Feedback](https://violet-library-capstone-feedback.sound-park-7168.chatgpt.site) |
| Public Capstone UI | Existing UI is live; Google selector is not published | [Violet Library](https://akshitashah04.github.io/Capstone/libraries/) |

## What has been built

- The browser app has a **Google Books (live free eBooks)** search choice and two views: **Our ranking** and **Google's order**.
- The service asks Google's Volumes API for up to 40 free eBooks. Google selects this first group; our browser model then reranks the usable books. Google's original order remains available for comparison.
- Our ranking shows 10 books first and up to 5 more when requested, in descending relative score. Google's view keeps its original order and does not invent a Google score.
- Desktop uses GTE Base for this reranking; compact devices use E5 Small. The displayed score is a relative search signal, not a confidence percentage.
- The updated feedback service adds `GET /v1/google-books`, daily request limits, a short-lived signed list of returned book IDs, and validation for feedback on Google results.
- The key is not in the repository, browser bundle, chat, or a local file. No Google book dataset was downloaded or stored locally.

**Request path:** Student browser > Capstone GitHub Pages > Capstone feedback Site > Google Books API. The metadata returns to the browser for display and reranking. Ratings go back to the feedback Site's private database.

**Main files:** `violet-library/frontend/src/google-books.ts`, `google-search.ts`, `main.ts`, `search.ts`; `violet-library/feedback-api/worker/google-service.js`, `index.js`, `validation.js`; and the [Google Books runbook](https://github.com/akshitashah04/Capstone/blob/Vedant-Google-modification/violet-library/Documentation/Google-Books/README.md).

## Site owner's steps

1. **Confirm the Site.** Sign in to the ChatGPT account that owns **Violet Library Capstone Feedback**. Confirm its Site ID is `appgprj_6b062f9c41948191855ddcc32c2accd8` and its public URL matches the one above. The GitHub repository owner is not automatically the Site owner.
2. **Check the Google project.** In [Google Cloud Credentials](https://console.cloud.google.com/apis/credentials?project=nyu-library-books-prototype), use the Books API key created in this project. Confirm Books API is enabled, review the available quota, and stop if a payment method is requested. No payment setup was performed in this handoff.
3. **Move the key securely.** If the Site owner cannot access that Google Cloud project, the Google account holder must provide the key through an approved secret manager or enter it while the owner is in Site settings. Do not send it in chat, email, GitHub, a pull request, or a frontend environment variable.
4. **Add the runtime secret.** In the existing Site's Settings, add `GOOGLE_BOOKS_API_KEY` as a **secret** with the Google key value. Keep the existing `RATE_PEPPER` secret and `DB` database binding. Do not change Site access or create a new feedback database.
5. **Deploy the updated service.** Publish `violet-library/feedback-api` from `Vedant-Google-modification` to the **same** Site. Use the Site's source repository and its save/deploy workflow. The deployable worker is built with `bash scripts/build.sh` and checked with `node scripts/validate-artifact.mjs`. The owner can do this, or invite the connected ChatGPT account as an editor after adding the secret so I can deploy it. Adding the key alone does not publish the new route.
6. **Confirm the service.** Check `/health`, then call `/v1/google-books?q=business%20AI` with the allowed browser Origin `https://akshitashah04.github.io`. A healthy response has `items` and `searchToken`; the key must never appear in it. A direct browser visit without an Origin header can return 403 by design.
7. **Send only the completion details.** Tell me the Site deployment or version link and whether the checks passed. Do not send the key value.

<!-- pagebreak -->

## Release steps after the Site is ready

1. Recheck [branch CI](https://github.com/akshitashah04/Capstone/actions/runs/46807180814) and verify the live service returns book metadata and a signed token. Stop if it returns `API_KEY_REQUIRED`, `SEARCH_UNAVAILABLE`, or an unexpected 403.
2. Confirm `.github/workflows/pages.yml` still points `VITE_FEEDBACK_API_URL` to the existing Capstone feedback Site. Keep that URL and the current database binding unchanged.
3. Merge [draft pull request #1](https://github.com/akshitashah04/Capstone/pull/1) into `main` when the service check passes. GitHub Pages then runs `.github/workflows/pages.yml` and publishes `/Capstone/libraries/`.
4. On the public page, search with a natural question, select Google Books, compare both views, check descending relative scores in Our ranking, open **More options**, and verify that at most 15 books appear. Test a language filter, a book link, a rating, and one existing catalog model.
5. Watch the Pages workflow and Site logs after release. If the service fails, leave the PR unmerged or revert the UI merge; the Site owner can redeploy the prior Site version. Keep the key until rollback is complete.

## Release checks and limits

| Check | Pass condition |
| --- | --- |
| Service | Google route responds with `items` and `searchToken`; no key in response or logs |
| Security | Secret stored only in Sites; Books-only API restriction remains; current `RATE_PEPPER` and `DB` work |
| UI | Ten initial books, at most five more, source links, and a clear empty/error state |
| Ranking | Our view is sorted by displayed relative score; Google's view preserves provider order and shows no fabricated Google score |
| Feedback | A rating on a returned Google book is accepted; ordinary catalog feedback still works |
| Free-use guard | Quota and billing status checked; usage monitored during the demo |

Google chooses the initial candidate set, so our reranker cannot recover a book Google did not return. The free-eBook filter and missing descriptions can leave fewer than 15 useful books. The service currently limits Google searches to 60 per visitor IP per UTC day. The key has a Books API restriction but no website or fixed-IP application restriction; keep it server-side and monitor its usage. The worker currently sends the key in Google's URL parameter, following the Books API example. Before wider release, test whether Books API accepts `x-goog-api-key` and move the key to that header if supported, in line with [Google's key guidance](https://docs.cloud.google.com/docs/authentication/api-keys-best-practices).

## Reference links

- [Capstone draft PR and code diff](https://github.com/akshitashah04/Capstone/pull/1)
- [Google Books branch checks](https://github.com/akshitashah04/Capstone/actions/runs/46807180814)
- [Google Books API use and search limits](https://developers.google.com/books/docs/v1/using)
- [Google API key guidance](https://docs.cloud.google.com/docs/authentication/api-keys-best-practices)
- [Google Cloud credentials for this project](https://console.cloud.google.com/apis/credentials?project=nyu-library-books-prototype)
