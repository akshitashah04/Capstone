import test from 'node:test';
import assert from 'node:assert/strict';
import { googleUrl, issueGoogleSearchToken, verifiedGoogleIds, searchGoogleVolumes } from '../worker/google-service.js';
import { validateSubmission } from '../worker/validation.js';

test('Google request stays bounded to free eBooks', () => {
  const url = googleUrl('business AI', 'en', 'test-key');
  assert.equal(url.searchParams.get('maxResults'), '40');
  assert.equal(url.searchParams.get('filter'), 'free-ebooks');
  assert.equal(url.searchParams.get('printType'), 'books');
  assert.equal(url.searchParams.get('langRestrict'), 'en');
  assert.equal(url.searchParams.get('key'), 'test-key');
  assert.throws(() => googleUrl('x'));
  assert.equal(googleUrl('论语').searchParams.get('q'), '论语');
});

test('Google search returns signed provider results without leaking the key', async () => {
  const db = { prepare: () => ({ bind: () => ({ run: async () => ({ meta: { changes: 1 } }) }) }) };
  const request = new Request('https://api.example/v1/google-books?q=business%20AI', {
    headers: { Origin: 'https://akshitashah04.github.io', 'CF-Connecting-IP': '192.0.2.1' },
  });
  let requestedUrl;
  const result = await searchGoogleVolumes(request, {
    GOOGLE_BOOKS_API_KEY: 'private-key', RATE_PEPPER: 'test-pepper', DB: db,
  }, 'https://akshitashah04.github.io', async url => {
    requestedUrl = url;
    return new Response(JSON.stringify({ items: [
      { id: 'volume1', volumeInfo: { title: 'AI for Business' } },
    ] }), { status: 200 });
  });
  assert.equal(result.status, 200);
  assert.equal(requestedUrl.searchParams.get('maxResults'), '40');
  const body = await result.json();
  assert.equal(body.items.length, 1);
  assert.equal(JSON.stringify(body).includes('private-key'), false);
  assert.deepEqual([...await verifiedGoogleIds(body.searchToken, 'business AI', 'test-pepper')], ['google:volume1']);
  assert.equal(await verifiedGoogleIds(body.searchToken, 'different query', 'test-pepper'), null);
});

test('Google search reuses the proposal proxy and still signs free eBook results', async () => {
  const db = { prepare: () => ({ bind: () => ({ run: async () => ({ meta: { changes: 1 } }) }) }) };
  const origin = 'https://akshitashah04.github.io';
  const request = new Request('https://api.example/v1/google-books?q=business%20AI&language=EN', {
    headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.1' },
  });
  const result = await searchGoogleVolumes(request, {
    GOOGLE_BOOKS_PROXY_URL: 'https://proposal.example/api/books', RATE_PEPPER: 'test-pepper', DB: db,
  }, origin, async url => {
    assert.equal(url.origin + url.pathname, 'https://proposal.example/api/books');
    assert.equal(url.searchParams.get('access'), 'free-ebooks');
    assert.equal(url.searchParams.get('q'), 'business AI');
    assert.equal(url.searchParams.get('language'), 'en');
    assert.equal(url.searchParams.has('key'), false);
    return Response.json({ items: [{ id: 'volume1', volumeInfo: { title: 'AI for Business' } }] });
  });
  assert.equal(result.status, 200);
  const { searchToken } = await result.json();
  assert.deepEqual([...await verifiedGoogleIds(searchToken, 'business AI', 'test-pepper')], ['google:volume1']);
});

test('Google feedback accepts fifteen signed IDs and rejects a sixteenth', async () => {
  const ids = Array.from({ length: 15 }, (_, i) => 'google:volume' + i);
  const token = await issueGoogleSearchToken('AI books', ids, 'secret');
  const knownBookIds = await verifiedGoogleIds(token, 'AI books', 'secret');
  const raw = {
    submissionId: '88a008f0-9a12-4a03-8d1d-d2dfb876c1b5',
    query: 'AI books',
    results: ids.map((bookId, index) => ({ bookId, rank: index + 1 })),
    targetBookId: ids[0], rating: 'useful', reason: null,
    model: 'google-books', mode: 'google-reranked', release: 'branch',
    catalogSha256: 'google-books-live-v1', googleSearchToken: token,
  };
  assert.equal(validateSubmission(raw, { catalogSha256: raw.catalogSha256, knownBookIds }).results.length, 15);
  assert.throws(() => validateSubmission({ ...raw, results: [
    ...raw.results, { bookId: 'google:volume15', rank: 16 },
  ] }, { catalogSha256: raw.catalogSha256, knownBookIds }));
});
