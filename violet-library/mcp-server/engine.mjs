import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import readline from 'node:readline';
import { createServer } from 'vite';

const dataRoot = new URL('./public/data/', import.meta.url);
const loadJson = async name => JSON.parse(await readFile(new URL(name, dataRoot), 'utf8'));
const manifest = await loadJson('manifest.json');
assert.equal(manifest.schema, 1);
assert.equal(manifest.requires_prepared_supplement, true);

async function checkedBytes(name, expected) {
  const bytes = await readFile(new URL(name, dataRoot));
  assert.equal(bytes.length, expected.bytes, `${name}: size mismatch`);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expected.sha256, `${name}: checksum mismatch`);
  return bytes;
}

const base = JSON.parse(await checkedBytes('catalog.json', manifest.files['catalog.json']));
const supplement = JSON.parse(await checkedBytes('multilingual.json', manifest.files['multilingual.json']));
assert.equal(base.length, manifest.books);
assert.equal(supplement.length, manifest.supplemental_books);

const vite = await createServer({ configFile: false, root: new URL('.', import.meta.url).pathname,
  server: { middlewareMode: true, ws: false } });
const load = name => vite.ssrLoadModule(new URL(`./src/${name}.ts`, import.meta.url).pathname);
const [catalog, passages, search, intent, text, semantic, embeddings, access] = await Promise.all(
  ['catalog', 'passages', 'search', 'query-intent', 'book-text', 'semantic-query', 'embedding', 'book-access'].map(load)
);
const books = [...base, ...supplement].map(book => ({
  ...book, description: text.cleanDescription(book.description),
}));
const index = search.buildSearchIndex(books, false);
let activeModel = null;
let encoder = null;
let vectors = null;

async function modelVectors(model) {
  const dimensions = manifest.models[model]?.dimensions;
  assert.ok(dimensions, 'Unknown model');
  const baseBytes = await checkedBytes(`${model}.f16`, manifest.files[`${model}.f16`]);
  assert.equal(baseBytes.length, manifest.books * dimensions * 2);
  const descriptor = await loadJson(`prepared/${model}.json`);
  const extraBytes = await checkedBytes(`prepared/${model}.f16`, descriptor);
  assert.equal(descriptor.catalog, manifest.catalog_sha256);
  assert.equal(descriptor.encoding, 'float16-le-row-major');
  assert.equal(extraBytes.length, supplement.length * dimensions * 2);
  const asArrayBuffer = bytes => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const result = passages.appendVectors(
    catalog.decodeHalfVectors(asArrayBuffer(baseBytes)),
    catalog.decodeHalfVectors(asArrayBuffer(extraBytes)),
  );
  assert.equal(result.length, books.length * dimensions);
  assert.ok(result.every(Number.isFinite));
  return result;
}

async function selectModel(model) {
  if (activeModel === model) return;
  await encoder?.dispose();
  encoder = null;
  vectors = null;
  vectors = await modelVectors(model);
  encoder = await embeddings.loadEncoder(model);
  activeModel = model;
}

function summary(book) {
  const description = text.cleanDescription(book.description);
  const source = description || (book.subjects?.length ? `Subjects: ${book.subjects.slice(0, 3).join(', ')}.` : 'No description supplied by the catalog.');
  if (source.length <= 330) return source;
  const cut = source.slice(0, 328);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 240 ? cut.lastIndexOf(' ') : 328)}…`;
}

function readingUrl(book) {
  const result = access.bookAccess(book);
  if (result.url.startsWith('/')) {
    return 'https://akshitashah04.github.io/Capstone/libraries/' + result.url.replace(/^\/+/, '').replace(/^libraries\//, '');
  }
  const gutenberg = /^gutenberg-(\d+)$/.exec(book.id);
  if (gutenberg) return 'https://www.gutenberg.org/ebooks/' + gutenberg[1];
  return result.url;
}

async function searchBooks(request) {
  await selectModel(request.model);
  const preparedQuery = intent.interpretQuery(request.query).embeddingText;
  const vector = await semantic.encodeSemanticQuery(encoder, preparedQuery, request.model);
  const hits = search.keepSemanticMatches(
    search.rankBooks(request.query, vector, vectors, index, 'semantic', 0,
      request.language === 'auto' ? undefined : request.language,
      request.full_text_only, request.published_since ?? 0, 10),
    request.query, request.model,
  ).slice(0, request.limit);
  return hits.map(hit => ({
    rank: hit.rank,
    book_id: hit.book.id,
    title: hit.book.title,
    authors: hit.book.authors,
    year: hit.book.year,
    language: hit.book.languages?.[0] ?? null,
    summary: summary(hit.book),
    url: readingUrl(hit.book),
    relative_score: Number(search.displayRelevance(hit.relevance)),
  }));
}

for await (const line of readline.createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  try {
    const request = JSON.parse(line);
    const results = await searchBooks(request);
    process.stdout.write(`__RESULT__${JSON.stringify({ results })}\n`);
  } catch (error) {
    process.stderr.write(`Search error: ${error?.message ?? 'unknown'}\n`);
    process.stdout.write(`__RESULT__${JSON.stringify({ error: 'Search is temporarily unavailable.' })}\n`);
  }
}
await encoder?.dispose();
await vite.close();
