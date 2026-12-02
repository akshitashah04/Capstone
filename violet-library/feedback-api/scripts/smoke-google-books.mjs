import assert from 'node:assert/strict';

const stage = process.env.LIVE_STAGE;
assert.ok(['proposal', 'feedback', 'pages'].includes(stage), 'Set LIVE_STAGE to proposal, feedback, or pages.');
const origin = 'https://akshitashah04.github.io';
const proposal = 'https://nyu-library-next-capstone.sound-park-7168.chatgpt.site';
const feedback = 'https://violet-library-capstone-feedback.sound-park-7168.chatgpt.site';
const query = 'Pride and Prejudice';
const idPattern = /^[A-Za-z0-9_-]{1,80}$/u;

async function request(url, options = {}) {
  return fetch(url, { ...options, signal: AbortSignal.timeout(25000) });
}

async function json(url, label, options = {}, expected = 200) {
  const result = await request(url, options);
  const data = await result.json().catch(() => null);
  const code = /^[A-Z_]{1,40}$/.test(data?.code ?? '') ? ' ' + data.code : '';
  assert.equal(result.status, expected, label + ' returned HTTP ' + result.status + code + '.');
  return data;
}

function sampleBook(items) {
  assert.ok(Array.isArray(items) && items.length > 0 && items.length <= 40, 'Expected 1–40 Google Books items.');
  const book = items.find(item => idPattern.test(item?.id ?? '') && typeof item?.volumeInfo?.title === 'string');
  assert.ok(book, 'Expected a Google Books title and ID.');
  return book;
}

const status = await json(proposal + '/api/status', 'Proposal status');
assert.equal(status?.apiKeyConfigured, true, 'The proposal must have a Google Books key configured.');
const providerSearch = new URL(proposal + '/api/books');
providerSearch.search = new URLSearchParams({ q: query, access: 'free-ebooks', language: 'en' });
const provider = await json(providerSearch, 'Existing Google Books connection');
sampleBook(provider?.items);
console.log('The existing proposal key successfully returned Google Books results.');

if (stage !== 'proposal') {
  const health = await json(feedback + '/health', 'Feedback health');
  assert.equal(health?.status, 'ok');
  const url = new URL(feedback + '/v1/google-books');
  url.search = new URLSearchParams({ q: query, language: 'en' });
  const live = await json(url, 'Violet Library Google Books route', { headers: { Origin: origin } });
  const book = sampleBook(live?.items);
  assert.ok(typeof live.searchToken === 'string' && /^[A-Za-z0-9_-]+\.[a-f0-9]{64}$/u.test(live.searchToken),
    'Expected a signed result token.');
  const submissionId = crypto.randomUUID();
  const bookId = 'google:' + book.id;
  const entry = await json(feedback + '/v1/feedback', 'Synthetic Google Books rating', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ submissionId, query, results: [{ bookId, rank: 1 }], targetBookId: bookId,
      rating: 'useful', model: 'google-books', mode: 'google-reranked', release: 'release-smoke',
      catalogSha256: 'google-books-live-v1', language: 'en', googleSearchToken: live.searchToken }),
  }, 201);
  assert.ok(typeof entry?.receipt === 'string' && entry.receipt.length > 0, 'Expected a feedback receipt.');
  const removed = await request(feedback + '/v1/feedback/' + submissionId, {
    method: 'DELETE', headers: { Origin: origin, 'X-Feedback-Receipt': entry.receipt },
  });
  assert.equal(removed.status, 204, 'Could not remove the synthetic rating.');
  console.log('Violet Library returned live books and a signed token. The synthetic rating was accepted and deleted.');
}

if (stage === 'pages') {
  const result = await request(origin + '/Capstone/libraries/');
  assert.ok(result.ok, 'The public library did not load.');
  assert.ok((await result.text()).includes('value="google-books"'), 'Google Books is missing from the public search form.');
  console.log('Google Books is visible on the public GitHub Pages site.');
}
