import './style.css';
import { loadCatalog, loadPreparedSupplement, loadVectors } from './catalog';
import { COMPACT_MODEL, DEFAULT_MODEL, MODELS, needsCompactModel, selectSearchModel } from './model-config';
import { buildSearchIndex, displayRelevance, hasEligibleBooks, keepSemanticMatches, rankBooks } from './search';
import type { Catalog } from './catalog';
import type { Book, ModelKey, SearchHit } from './types';
import { appendVectors, passageText } from './passages';
import { cleanDescription } from './book-text';
import { citationText, loadReadingList, readingListRis, storeReadingList } from './reading-list';
import { bookAccess } from './book-access';
import { interpretQuery } from './query-intent';
import { languageCode, languageName, LIBRARY_LANGUAGES, libraryBookLanguages } from './languages';
import { createFeedbackWidget } from './feedback/widget';
import { fetchGoogleBooks } from './google-search';
import type { GoogleBook } from './google-books';
import type { FeedbackState } from './feedback/widget';
import type { FeedbackContext } from './feedback/client';

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing interface element: ${id}`);
  return element as T;
}

const form = byId<HTMLFormElement>('search-form');
const query = byId<HTMLTextAreaElement>('query');
const modelSelect = byId<HTMLSelectElement>('model');
const languageSelect = byId<HTMLSelectElement>('language');
const fullTextOnly = byId<HTMLInputElement>('full-text');
const publishedSince = byId<HTMLSelectElement>('published-since');
const savedCount = byId<HTMLSpanElement>('saved-count');
const readingItems = byId<HTMLUListElement>('reading-list-items');
const readingEmpty = byId<HTMLParagraphElement>('reading-list-empty');
const readingStatus = byId<HTMLParagraphElement>('reading-list-status');
const exportList = byId<HTMLButtonElement>('export-reading-list');
const submit = byId<HTMLButtonElement>('search-button');
const queryError = byId<HTMLParagraphElement>('query-error');
const count = byId<HTMLSpanElement>('query-count');
const badge = byId<HTMLSpanElement>('sample-badge');
const results = byId<HTMLElement>('results');
const status = byId<HTMLDivElement>('status');
const list = byId<HTMLDivElement>('results-list');
const subtitle = byId<HTMLParagraphElement>('results-subtitle');
const scoreHelp = byId<HTMLDetailsElement>('score-help');
const scoreMethod = byId<HTMLParagraphElement>('score-method');
const modelLabel = byId<HTMLDivElement>('results-model');
const googleViews = byId<HTMLDivElement>('google-views');
const ourOrder = byId<HTMLButtonElement>('our-order');
const googleOrder = byId<HTMLButtonElement>('google-order');
const catalogFallback = byId<HTMLButtonElement>('catalog-fallback');
const more = byId<HTMLButtonElement>('more-button');
const listFeedback = byId<HTMLDivElement>('list-feedback');
const voice = byId<HTMLButtonElement>('voice-button');
const params = new URLSearchParams(window.location.search);
const shelves = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-shelf-language]'));
const exampleSearches = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-query]'));
const compactSearch = needsCompactModel(navigator);
const modelInactivityMs = { loading: 180_000, encoding: 90_000 } as const;

let catalog: Catalog | null = null;
let rankedVectors: { checksum: string; model: ModelKey; vectors: Float32Array } | null = null;
let searchIndex: ReturnType<typeof buildSearchIndex> | null = null;
let worker: Worker | null = null;
let workerModel: ModelKey | null = null;
let warmTimer: number | undefined;
let nextId = 1;
let currentHits: SearchHit[] = [];
let visibleCount = 5;
let activeQuery = '';
let activeModel: ModelKey = DEFAULT_MODEL;
let activeSource: 'catalog' | 'google' = 'catalog';
let googleView: 'ours' | 'google' = 'google';
let googleRankingIndex: ReturnType<typeof buildSearchIndex> | null = null;
let ourGoogleHits: SearchHit[] | null = null;
let originalGoogleHits: SearchHit[] = [];
let googleSearchToken = '';
let activeLanguage = '';
let activeFullText = false;
let activeYear = 0;
const savedIds = loadReadingList();
let feedbackStates = new Map<string, FeedbackState>();

function feedbackContext(): FeedbackContext {
  if (activeSource === 'catalog' && !catalog) throw new Error('The book catalog is unavailable.');
  return {
    query: activeQuery,
    model: activeSource === 'google' ? 'google-books' : activeModel,
    mode: activeSource === 'google' ? (googleView === 'ours' ? 'google-reranked' : 'google-order') : 'semantic',
    language: activeLanguage || undefined,
    release: import.meta.env.VITE_RELEASE_ID ?? 'local',
    catalogSha256: activeSource === 'google' ? 'google-books-live-v1' : catalog!.checksum,
    ...(activeSource === 'google' ? { googleSearchToken } : {}),
    shownBooks: currentHits.slice(0, visibleCount).map(hit => ({ bookId: hit.book.id, rank: hit.rank })),
  };
}

function feedbackState(key: string): FeedbackState {
  let state = feedbackStates.get(key);
  if (!state) {
    state = {};
    feedbackStates.set(key, state);
  }
  return state;
}

function setStatus(message: string, error = false): void {
  status.hidden = !message;
  if (status.textContent !== message) status.textContent = message;
  status.classList.toggle('error', error);
}

function setBusy(busy: boolean): void {
  submit.disabled = busy;
  modelSelect.disabled = busy;
  languageSelect.disabled = busy;
  fullTextOnly.disabled = busy;
  publishedSince.disabled = busy;
  for (const shelf of shelves) shelf.disabled = busy;
  for (const example of exampleSearches) example.disabled = busy;
  form.setAttribute('aria-busy', String(busy));
  submit.querySelector('span')!.textContent = busy ? 'Searching…' : 'Find books';
}

function setCatalog(loaded: Catalog): Catalog {
  catalog = loaded;
  const totals = { en: 0, zh: 0, hi: 0 };
  let count = 0;
  for (const book of loaded.books) {
    const languages = libraryBookLanguages(book);
    if (languages.length) count += 1;
    for (const language of languages) totals[language] += 1;
  }
  badge.textContent = `${count.toLocaleString()} open-access books`;
  for (const language of LIBRARY_LANGUAGES) {
    const total = totals[language];
    const label = document.querySelector<HTMLElement>(`[data-library-count="${language}"]`);
    if (label) {
      label.textContent = `${total.toLocaleString()} ${total === 1 ? 'book' : 'books'}`;
      label.hidden = false;
    }
  }
  renderReadingList();
  return loaded;
}

function workerFor(model: ModelKey): Worker {
  if (worker && model === workerModel) return worker;
  worker?.terminate();
  workerModel = model;
  const selected = new Worker(new URL('./model-worker.ts', import.meta.url), { type: 'module' });
  selected.addEventListener('error', () => {
    if (worker === selected) worker = null;
    selected.terminate();
  }, { once: true });
  worker = selected;
  return selected;
}

function embed(text: string, model: ModelKey,
  source: Pick<Catalog, 'books' | 'checksum'> & { manifest: Pick<Catalog['manifest'], 'books'> },
  prepared: boolean): Promise<{
  vector: Float32Array;
  supplement: Float32Array;
}> {
  const selected = workerFor(model);
  const id = nextId++;
  return new Promise((resolve, reject) => {
    let timer: number;
    let stage: keyof typeof modelInactivityMs = 'loading';
    const clean = () => {
      window.clearTimeout(timer);
      selected.removeEventListener('message', onMessage);
      selected.removeEventListener('error', onWorkerError);
      selected.removeEventListener('messageerror', onWorkerError);
    };
    const fail = (message: string) => {
      clean();
      if (worker === selected) worker = null;
      selected.terminate();
      reject(new Error(message));
    };
    const onWorkerError = () => fail('The semantic model stopped unexpectedly.');
    const waitForProgress = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => fail(stage === 'loading'
        ? 'The semantic model did not finish loading.'
        : 'The semantic model did not finish processing the question.'), modelInactivityMs[stage]);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.data?.id !== id) return;
      if (event.data.type === 'progress') {
        if (event.data.stage === 'loading' || event.data.stage === 'encoding') stage = event.data.stage;
        waitForProgress();
        setStatus(event.data.message);
      }
      if (event.data.type === 'embedding' || event.data.type === 'error') {
        clean();
        if (event.data.type === 'embedding') resolve({ vector: event.data.vector, supplement: event.data.supplement });
        else reject(new Error(event.data.message as string));
      }
    };
    selected.addEventListener('message', onMessage);
    selected.addEventListener('error', onWorkerError);
    selected.addEventListener('messageerror', onWorkerError);
    waitForProgress();
    selected.postMessage({
      id, text, model, prepared, catalog: source.checksum,
      passages: prepared ? [] : source.books.slice(source.manifest.books).map(passageText),
    });
  });
}

function warmSearch(): void {
  window.clearTimeout(warmTimer);
  if (compactSearch || modelSelect.value === 'google-books') return;
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  if (connection?.saveData || (connection?.effectiveType && connection.effectiveType !== '4g') ||
      !navigator.onLine || submit.disabled || query.value.trim().length < 3) return;
  warmTimer = window.setTimeout(() => {
    const model = selectSearchModel(modelSelect.value, compactSearch);
    workerFor(model).postMessage({ type: 'warm', model });
  }, 350);
}

function displaySummary(description: string): string {
  const clean = cleanDescription(description);
  if (!clean) return 'The publisher has not supplied a description for this book.';
  if (clean.length <= 320) return clean;
  const excerpt = clean.slice(0, 320);
  const lastSpace = excerpt.lastIndexOf(' ');
  return `${excerpt.slice(0, lastSpace > 250 ? lastSpace : 320).trim()}…`;
}

function savedBooks(): Book[] {
  return (catalog?.books ?? []).filter(book => savedIds.has(book.id));
}

function citationControl(book: Book): HTMLElement {
  const group = document.createElement('div');
  group.className = 'citation-control';
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'secondary-button';
  copy.textContent = 'Copy citation';
  copy.setAttribute('aria-label', `Copy citation for ${book.title}`);
  const feedback = document.createElement('span');
  feedback.className = 'citation-feedback';
  feedback.setAttribute('role', 'status');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(citationText(book));
      feedback.textContent = 'Citation copied';
    } catch {
      const previous = group.querySelector('textarea');
      if (previous) {
        previous.focus();
        previous.select();
        return;
      }
      const field = document.createElement('textarea');
      field.readOnly = true;
      field.rows = 2;
      field.value = citationText(book);
      field.setAttribute('aria-label', `Citation for ${book.title}`);
      group.append(field);
      field.focus();
      field.select();
      feedback.textContent = 'Citation selected for copying';
    }
  });
  group.append(copy, feedback);
  return group;
}

function toggleSaved(book: Book): void {
  const removed = savedIds.delete(book.id);
  if (!removed) savedIds.add(book.id);
  const persisted = storeReadingList(savedIds);
  renderReadingList();
  for (const button of Array.from(list.querySelectorAll<HTMLButtonElement>('[data-save-book]'))) {
    if (button.dataset.saveBook !== book.id) continue;
    button.textContent = removed ? 'Save to reading list' : 'Saved';
    button.setAttribute('aria-pressed', String(!removed));
  }
  readingStatus.textContent = persisted
    ? `${removed ? 'Removed' : 'Saved'} ${book.title}`
    : 'This browser cannot keep the reading list after you leave.';
}

function renderReadingList(): void {
  const books = savedBooks();
  savedCount.textContent = String(books.length);
  readingEmpty.hidden = books.length > 0;
  exportList.disabled = books.length === 0;
  readingItems.replaceChildren(...books.map(book => {
    const item = document.createElement('li');
    const title = document.createElement('a');
    title.href = bookAccess(book).url;
    title.referrerPolicy = 'no-referrer';
    title.textContent = book.title;
    const remove = document.createElement('button');
    remove.className = 'secondary-button';
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', `Remove ${book.title} from reading list`);
    remove.addEventListener('click', () => {
      toggleSaved(book);
      readingItems.querySelector<HTMLButtonElement>('button')?.focus();
      if (!readingItems.hasChildNodes()) byId<HTMLElement>('reading-list-title').focus();
    });
    const buttons = document.createElement('div');
    buttons.className = 'reading-actions';
    buttons.append(citationControl(book), remove);
    item.append(title, buttons);
    return item;
  }));
}

exportList.addEventListener('click', () => {
  const books = savedBooks();
  if (!books.length) return;
  const url = URL.createObjectURL(new Blob([readingListRis(books)], { type: 'application/x-research-info-systems' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'violet-library-reading-list.ris';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
});

function renderCard(hit: SearchHit): HTMLElement {
  const card = document.createElement('article');
  card.className = 'book-card';

  const content = document.createElement('div');
  const title = document.createElement('h3');
  title.className = 'book-title';
  title.textContent = hit.book.title;
  const meta = document.createElement('p');
  meta.className = 'book-meta';
  const languages = libraryBookLanguages(hit.book);
  if (hit.book.aliases && languages.length === 1) title.lang = languages[0];
  meta.textContent = [hit.book.authors.slice(0, 2).join(', ') || hit.book.publisher || 'Author not listed',
    hit.book.year, hit.book.format, languages.map(languageName).join(', ')].filter(Boolean).join(' · ');
  const summary = document.createElement('p');
  summary.className = 'book-summary';
  if (title.lang) summary.lang = title.lang;
  summary.textContent = displaySummary(hit.book.description);
  const tags = document.createElement('div');
  tags.className = 'book-tags';
  for (const subject of hit.book.subjects.slice(0, 2)) {
    const tag = document.createElement('span');
    tag.className = 'book-tag';
    tag.textContent = subject.length > 45 ? `${subject.slice(0, 42)}…` : subject;
    tags.append(tag);
  }
  content.append(title, meta, summary, tags);

  const access = bookAccess(hit.book);
  const link = document.createElement('a');
  link.className = 'book-link';
  link.href = access.url;
  link.referrerPolicy = 'no-referrer';
  const label = access.type === 'pdf' ? 'Read PDF' : access.type === 'web' ? 'Read online' : 'View catalog record';
  link.textContent = label;
  link.setAttribute('aria-label', `${label}: ${hit.book.title}`);
  const actions = document.createElement('div');
  actions.className = 'book-actions';
  actions.append(link);
  const score = document.createElement('div');
  score.className = 'book-score';
  const scoreLabel = document.createElement('span');
  scoreLabel.textContent = 'Relevance';
  const scoreValue = document.createElement('strong');
  scoreValue.textContent = activeSource === 'google' && googleView === 'google'
    ? `Google rank #${(hit.book as GoogleBook).providerRank}`
    : `${displayRelevance(hit.relevance)} / 100`;
  if (activeSource === 'google' && googleView === 'google') scoreLabel.textContent = 'Original order';
  score.append(scoreLabel, scoreValue);
  const save = document.createElement('button');
  save.className = 'secondary-button';
  save.type = 'button';
  save.dataset.saveBook = hit.book.id;
  save.textContent = savedIds.has(hit.book.id) ? 'Saved' : 'Save to reading list';
  save.setAttribute('aria-pressed', String(savedIds.has(hit.book.id)));
  save.addEventListener('click', () => toggleSaved(hit.book));
  if (activeSource !== 'google') actions.append(save);
  actions.append(citationControl(hit.book));
  if (access.sourceUrl && access.sourceUrl !== access.url) {
    const source = document.createElement('a');
    source.className = 'book-source';
    source.href = access.sourceUrl;
    source.referrerPolicy = 'no-referrer';
    source.textContent = 'Source page';
    source.setAttribute('aria-label', `Source page: ${hit.book.title}`);
    actions.append(source);
  }
  card.append(content, score, actions, createFeedbackWidget(hit.book.id, feedbackState(hit.book.id), feedbackContext));
  return card;
}

function renderHits(): void {
  list.replaceChildren(...currentHits.slice(0, visibleCount).map(renderCard));
  listFeedback.replaceChildren(...(currentHits.length
    ? [createFeedbackWidget(null, feedbackState('whole-list'), feedbackContext)] : []));
  more.hidden = currentHits.length <= visibleCount;
  const refinements = [activeLanguage ? languageName(activeLanguage) : '', activeYear ? `Since ${activeYear}` : '',
    activeFullText ? 'Direct full text' : ''].filter(Boolean).map(label => ` · ${label}`).join('');
  const visibleResults = Math.min(visibleCount, currentHits.length);
  subtitle.textContent = visibleResults
    ? `Showing ${visibleResults} ${visibleResults === 1 ? 'result' : 'results'}${refinements}`
    : '';
  scoreHelp.hidden = !currentHits.length;
  scoreMethod.textContent = activeSource === 'google'
    ? googleView === 'ours'
      ? 'Our score compares your question with the metadata of books Google returned. It is a relative search signal, not a confidence percentage.'
      : 'Google lists these books in its original order. Its API does not provide a numeric relevance score.'
    : 'The model compares the meaning of your question and each book’s metadata using cosine similarity. Use the displayed score to compare results within the same search.';
  catalogFallback.hidden = activeSource !== 'google' || currentHits.length > 0;
  if (currentHits.length) {
    setStatus('');
    return;
  }
  const languageNameSuffix = activeLanguage ? ` in ${languageName(activeLanguage)}` : '';
  if (activeSource === 'google') {
    setStatus(originalGoogleHits.length && googleView === 'ours'
      ? 'No books matched our ranking. Try Google’s order to see the books Google returned.'
      : `No matching ${activeFullText ? 'direct full-text ' : ''}Google eBooks${languageNameSuffix}. Try another question or book language.`);
    return;
  }
  const intent = interpretQuery(activeQuery);
  const message = intent.usStudentVisa
    ? `No books in this catalog${languageNameSuffix} directly cover the requested U.S. student visa topic.`
    : `No matching books in this catalog${languageNameSuffix}. Try a different search or book language.`;
  setStatus(activeFullText && !intent.usStudentVisa
    ? `No direct full-text matches in this catalog${languageNameSuffix}. Clear the full-text filter to include catalog records.`
    : message);
}

async function searchGoogle(text: string): Promise<void> {
  const { books, searchToken } = await fetchGoogleBooks(text, activeLanguage);
  googleSearchToken = searchToken;
  const eligible = books.filter(book => {
    const languages = libraryBookLanguages(book);
    return (activeLanguage ? languages.some(language => language === activeLanguage) : languages.length > 0) &&
      (!activeYear || (book.year !== null && book.year >= activeYear)) && (!activeFullText || book.access === 'web');
  });
  originalGoogleHits = eligible.slice(0, 15).map((book, index) => ({
    book, rank: index + 1, relevance: 0, semanticSimilarity: 0,
  }));
  googleRankingIndex = buildSearchIndex(eligible, false);
  ourOrder.disabled = !hasEligibleBooks(text, googleRankingIndex, activeLanguage, activeFullText, activeYear);
  googleViews.hidden = !originalGoogleHits.length;
  showGoogleView('google');
}

async function rerankGoogle(): Promise<void> {
  if (activeSource !== 'google' || submit.disabled || ourOrder.disabled || !googleRankingIndex) return;
  if (ourGoogleHits) {
    showGoogleView('ours');
    return;
  }

  const index = googleRankingIndex;
  const text = activeQuery;
  const model = activeModel;
  const source = {
    books: index.books,
    checksum: `google:${index.books.map(book => book.id).join(',')}`,
    manifest: { books: 0 },
  };
  ourOrder.disabled = true;
  setBusy(true);
  setStatus(`Comparing Google eBooks with ${MODELS[model].label}…`);
  try {
    const { vector, supplement } = await embed(interpretQuery(text).embeddingText, model, source, false);
    ourGoogleHits = rankBooks(text, vector, supplement, index, 'semantic', 0,
      activeLanguage, activeFullText, activeYear, 15);
    showGoogleView('ours');
  } catch {
    showGoogleView('google');
    setStatus('Semantic ranking could not finish. You can still open books in Google’s order.', true);
  } finally {
    setBusy(false);
    ourOrder.disabled = false;
  }
}

async function search(): Promise<void> {
  if (submit.disabled) return;
  const text = query.value.trim();
  queryError.hidden = true;
  if (text.length < 3 && !/\p{Script=Han}{2}/u.test(text)) {
    queryError.textContent = 'Write at least a few words about the book you need.';
    queryError.hidden = false;
    query.focus();
    return;
  }
  if (!navigator.onLine) {
    results.hidden = false;
    setStatus('You are offline. Connect to load the selected model and book sample.', true);
    return;
  }
  window.clearTimeout(warmTimer);
  const googleSelected = modelSelect.value === 'google-books';
  const model = googleSelected ? (compactSearch ? COMPACT_MODEL : DEFAULT_MODEL)
    : selectSearchModel(modelSelect.value, compactSearch);
  activeSource = googleSelected ? 'google' : 'catalog';
  activeQuery = text;
  activeModel = model;
  activeLanguage = languageSelect.value;
  activeFullText = fullTextOnly.checked;
  activeYear = Number(publishedSince.value);
  subtitle.textContent = '';
  scoreHelp.hidden = true;
  scoreHelp.open = false;
  feedbackStates = new Map();
  googleViews.hidden = true;
  catalogFallback.hidden = true;
  googleSearchToken = '';
  ourGoogleHits = null;
  googleRankingIndex = null;
  originalGoogleHits = [];
  results.hidden = false;
  currentHits = [];
  list.replaceChildren();
  listFeedback.replaceChildren();
  more.hidden = true;
  setBusy(true);
  setStatus(googleSelected ? 'Searching free Google eBooks…'
    : `Preparing ${MODELS[model].label}. First use may download about ${MODELS[model].downloadMb} MB.`);
  modelLabel.textContent = googleSelected ? 'Google Books · Live search' : `${MODELS[model].label} · Semantic search`;
  results.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const url = new URL(window.location.href);
  url.searchParams.set('q', text);
  url.searchParams.set('model', googleSelected ? 'google-books' : model);
  url.searchParams.set('mode', googleSelected ? 'google-order' : 'semantic');
  if (activeLanguage) url.searchParams.set('lang', activeLanguage);
  else url.searchParams.delete('lang');
  if (activeFullText) url.searchParams.set('access', 'full');
  else url.searchParams.delete('access');
  if (activeYear) url.searchParams.set('year', String(activeYear));
  else url.searchParams.delete('year');
  history.replaceState(null, '', url);
  try {
    if (googleSelected) {
      await searchGoogle(text);
      return;
    }
    catalog ??= setCatalog(await loadCatalog());
    searchIndex ??= buildSearchIndex(catalog.books, false);
    if (!hasEligibleBooks(text, searchIndex, activeLanguage, activeFullText, activeYear)) {
      modelLabel.textContent = 'Catalog coverage';
      renderHits();
      return;
    }
    const source = catalog;
    const bookVectors = loadVectors(model, source);
    // Desktop can overlap model warmup with the catalog. Compact search starts one load with progress reporting.
    if (!compactSearch) workerFor(model).postMessage({ type: 'warm', model });
    const prepared = loadPreparedSupplement(model, source);
    const [baseVectors, precomputed, { vector, supplement }] = await Promise.all([
      bookVectors, prepared,
      prepared.then(vectors => {
        if (!vectors && source.manifest.requires_prepared_supplement) {
          throw new Error('The search index could not load.');
        }
        return embed(interpretQuery(text).embeddingText, model, source, vectors !== null);
      }),
    ]);
    if (rankedVectors?.model !== model || rankedVectors.checksum !== source.checksum) {
      rankedVectors = { model, checksum: source.checksum, vectors: appendVectors(baseVectors, precomputed ?? supplement) };
    }
    const hits = rankBooks(text, vector, rankedVectors.vectors,
      searchIndex, 'semantic', 0, activeLanguage, activeFullText, activeYear);
    currentHits = keepSemanticMatches(hits, text, model);
    visibleCount = 5;
    setStatus('');
    renderHits();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Search could not finish.';
    if (googleSelected) {
      setStatus(message, true);
      catalogFallback.hidden = false;
      return;
    }
    const downloadInterrupted = /network error|failed to fetch/i.test(message);
    const retry = compactSearch && model !== COMPACT_MODEL
      ? 'Tap Find books to retry, or choose E5 Small for a smaller download.'
      : 'Try again or choose another model.';
    const guidance = downloadInterrupted
      ? `A download was interrupted. Check your connection. ${retry}`
      : `Search could not finish. ${message} ${retry}`;
    setStatus(guidance, true);

  } finally {
    setBusy(false);
  }
}

form.addEventListener('submit', event => { event.preventDefault(); void search(); });
query.addEventListener('input', () => {
  count.textContent = `${query.value.length} / 500`;
  warmSearch();
});
modelSelect.addEventListener('change', warmSearch);
function showGoogleView(view: 'ours' | 'google'): void {
  if (activeSource !== 'google') return;
  googleView = view;
  currentHits = view === 'ours' ? ourGoogleHits ?? [] : originalGoogleHits;
  ourOrder.setAttribute('aria-pressed', String(view === 'ours'));
  googleOrder.setAttribute('aria-pressed', String(view === 'google'));
  visibleCount = 10;
  modelLabel.textContent = view === 'ours'
    ? `Google Books · Our ranking (${MODELS[activeModel].label})`
    : 'Google Books · Original order';
  const url = new URL(window.location.href);
  url.searchParams.set('mode', view === 'ours' ? 'google-reranked' : 'google-order');
  history.replaceState(null, '', url);
  renderHits();
}
ourOrder.addEventListener('click', () => { void rerankGoogle(); });
catalogFallback.addEventListener('click', () => {
  modelSelect.value = selectSearchModel(null, compactSearch);
  form.requestSubmit();
});
googleOrder.addEventListener('click', () => showGoogleView('google'));
query.addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault(); form.requestSubmit();
  }
});
more.addEventListener('click', () => {
  visibleCount = activeSource === 'google' ? 15 : 10;
  renderHits();
  more.hidden = true;
});
function updateShelves(): void {
  for (const shelf of shelves) shelf.setAttribute('aria-pressed', String(shelf.dataset.shelfLanguage === languageSelect.value));
}

languageSelect.addEventListener('change', updateShelves);
for (const shelf of shelves) {
  shelf.addEventListener('click', () => {
    languageSelect.value = shelf.getAttribute('aria-pressed') === 'true' ? '' : shelf.dataset.shelfLanguage ?? '';
    updateShelves();
    query.focus();
  });
}

for (const button of exampleSearches) {
  button.addEventListener('click', () => {
    languageSelect.value = button.dataset.language ?? '';
    if (modelSelect.value === 'google-books') modelSelect.value = selectSearchModel(null, compactSearch);
    publishedSince.value = '';
    fullTextOnly.checked = false;
    updateShelves();
    query.value = button.dataset.query ?? '';
    query.dispatchEvent(new Event('input'));
    form.requestSubmit();
  });
}

interface SpeechResultEvent { results: ArrayLike<ArrayLike<{ transcript: string }>>; }
interface SpeechRecognizer {
  lang: string;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
}
type SpeechConstructor = new () => SpeechRecognizer;
const speech = (window as unknown as {
  SpeechRecognition?: SpeechConstructor;
  webkitSpeechRecognition?: SpeechConstructor;
}).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: SpeechConstructor }).webkitSpeechRecognition;
if (speech) {
  voice.hidden = false;
  voice.addEventListener('click', () => {
    const recognition = new speech();
    recognition.lang = navigator.language;
    voice.classList.add('listening');
    voice.setAttribute('aria-label', 'Listening for your question');
    recognition.onresult = event => {
      query.value = event.results[0][0].transcript;
      query.dispatchEvent(new Event('input'));
      query.focus();
    };
    recognition.onerror = () => { queryError.textContent = 'Voice input did not work. Please type your question.'; queryError.hidden = false; };
    recognition.onend = () => { voice.classList.remove('listening'); voice.setAttribute('aria-label', 'Use voice input'); };
    recognition.start();
  });
}

void loadCatalog().then(setCatalog).catch(() => {
  badge.textContent = 'Collection unavailable. Search to retry.';
});

const initialLanguage = languageCode(params.get('lang') ?? '');
languageSelect.value = LIBRARY_LANGUAGES.find(language => language === initialLanguage) ?? '';
updateShelves();
fullTextOnly.checked = params.get('access') === 'full';
const initialYear = params.get('year');
if (initialYear && Array.from(publishedSince.options).some(option => option.value === initialYear)) {
  publishedSince.value = initialYear;
}
modelSelect.value = params.get('model') === 'google-books'
  ? 'google-books' : selectSearchModel(params.get('model'), compactSearch);
if (compactSearch) {
  for (const option of Array.from(modelSelect.options)) {
    if (option.value === COMPACT_MODEL) option.textContent = 'E5 Small (recommended for phones)';
    if (option.value === 'e5-base') option.textContent = `E5 Base (about ${MODELS['e5-base'].downloadMb} MB on first use)`;
    if (option.value === 'gte-base') option.textContent = `GTE Base (about ${MODELS['gte-base'].downloadMb} MB on first use)`;
  }
}
const initialQuery = params.get('q');
if (initialQuery) {
  query.value = initialQuery.slice(0, 500);
  query.dispatchEvent(new Event('input'));
}
