import { describe, expect, it } from 'vitest';
import { buildSearchIndex, displayRelevance, hasEligibleBooks, keepSemanticMatches, rankBooks, rankKeywordBooks, tokens } from './search';
import type { Book } from './types';
import { citationText, readingListRis } from './reading-list';
import { bookAccess } from './book-access';
import { cleanDescription } from './book-text';
import base from '../public/data/catalog.json';
import supplementalRecords from '../public/data/multilingual.json';
import { appendVectors } from './passages';
import { interpretQuery } from './query-intent';
import { libraryBookLanguages } from './languages';

const supplement = supplementalRecords as Book[];

function book(id: string, title: string, description: string): Book {
  return { id, title, description, authors: [], subjects: [], languages: ['en'], year: 2024,
    url: `https://example.org/${id}` };
}

describe('browser ranking', () => {
  it('returns fifteen Google candidates in descending score order when requested', () => {
    const books = Array.from({ length: 20 }, (_, i) => book(String(i), 'Business AI ' + i, 'Business examples'));
    const vectors = new Float32Array(books.flatMap((_, i) => [20 - i, i + 1]));
    const hits = rankBooks('business AI', new Float32Array([1, 0]), vectors,
      buildSearchIndex(books), 'semantic', 0, undefined, false, 0, 15);
    expect(hits).toHaveLength(15);
    expect(hits.every((hit, i) => i === 0 || hits[i - 1].relevance >= hit.relevance)).toBe(true);
    expect(hits.map(hit => hit.rank)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
  });

  it('keeps useful words from natural-language queries', () => {
    expect(tokens('I want a beginner book about AI for business')).toEqual(['beginner', 'ai', 'business']);
  });

  it('matches Han bigrams and intact Devanagari words in supplemental records', () => {
    const examples = [
      ['论语', 'gutenberg-23839'], ['道德經', 'gutenberg-7337'],
      ['ग्रामीण जीवन के उपन्यास', 'wikisource-hi-godan'], ['निर्मला दहेज', 'wikisource-hi-nirmala'],
    ];
    const ids = new Set(examples.map(([, id]) => id));
    const index = buildSearchIndex(supplement.filter(book => ids.has(book.id)));
    expect(tokens('निर्मला दहेज')).toEqual(['निर्मला', 'दहेज']);
    for (const [query, id] of examples) {
      expect(rankKeywordBooks(query, index)[0]?.book.id).toBe(id);
    }
  });

  it('retrieves the additional titles across subjects and book languages', () => {
    const index = buildSearchIndex([...base, ...supplement]);
    for (const [query, language, id] of [
      ['introduction to python programming', 'en', 'openstax-introduction-python-programming'],
      ['principles of finance', 'en', 'openstax-principles-finance'],
      ['introduction to philosophy', 'en', 'openstax-introduction-philosophy'],
      ['天工开物', 'zh', 'gutenberg-25273'],
      ['प्रेमाश्रम', 'hi', 'wikisource-hi-premashram'],
    ]) {
      expect(rankKeywordBooks(query, index, language).slice(0, 5).map(hit => hit.book.id)).toContain(id);
    }
  });

  it('ranks appended vectors against the matching supplemental book rows', () => {
    const index = buildSearchIndex([book('base', 'Ocean', 'Marine life'), supplement[4]]);
    const vectors = appendVectors(new Float32Array([1, 0]), new Float32Array([0, 1]));
    expect(rankBooks('गोदान', new Float32Array([0, 1]), vectors, index, 'semantic')[0].book.id)
      .toBe('wikisource-hi-godan');
  });

  it('ranks by meaning even when a weaker book contains the exact query terms', () => {
    const books = [book('a', 'Entry-level machine learning', 'Case studies for company leaders'),
      book('b', 'Business AI engineering', 'Technical algorithms and programming')];
    const index = buildSearchIndex(books);
    const vectors = new Float32Array([1, 0, 0.8, 0.6]);
    const query = new Float32Array([1, 0]);
    const meaning = rankBooks('Business AI', query, vectors, index, 'semantic');
    const hybrid = rankBooks('Business AI', query, vectors, index, 'hybrid', 2);
    expect(meaning[0].book.id).toBe('a');
    expect(hybrid[0].book.id).toBe('a');
    expect(hybrid[1].relevance).toBeCloseTo(0.85);
    expect(rankKeywordBooks('Business AI', index)[0].book.id).toBe('b');
  });

  it('computes cosine similarity regardless of vector norm and formats relevance by mode', () => {
    const index = buildSearchIndex([book('a', 'Aligned', 'Description'), book('b', 'Partial', 'Description')]);
    const hits = rankBooks('question', new Float32Array([2, 0]),
      new Float32Array([0.5, 0, 3, 4]), index, 'semantic');
    expect(hits.map(hit => displayRelevance(hit.relevance))).toEqual(['100.0', '60.0']);
    expect(displayRelevance(-0.1)).toBe('0.0');
    expect(displayRelevance(1.025)).toBe('100.0');
    expect(displayRelevance(4, 5)).toBe('80.0');
  });

  it('requires evidence for a specific visa even when broad migration has higher cosine similarity', () => {
    const index = buildSearchIndex([
      book('migration', 'Innovative Concepts for Alternative Migration Policies', 'Immigration research and policy'),
      book('tourist', 'Visitor visa handbook', 'B-2 visa rules'),
      book('race', 'F1 racing', 'Racing strategies and the status of the championship'),
      book('student', 'International academic study', 'A guide to U.S. student visas for academic study'),
    ]);
    const query = 'looking for F‑1 visa related books';
    expect(interpretQuery(query).embeddingText).toContain('U.S. student visa for academic study');
    const queryVector = new Float32Array([1, 0]);
    const vectors = new Float32Array([1, 0, 1, 0, 1, 0, 0.6, 0.8]);
    for (const mode of ['semantic', 'hybrid'] as const) {
      expect(rankBooks(query, queryVector, vectors, index, mode).map(hit => hit.book.id)).toEqual(['student']);
    }
    expect(rankKeywordBooks(query, index).map(hit => hit.book.id)).toEqual(['student']);
    expect(hasEligibleBooks('books about "housing policy"', index)).toBe(false);
    expect(rankBooks('books about "migration policies"', queryVector, vectors, index, 'semantic')
      .map(hit => hit.book.id)).toEqual(['migration']);
    expect(rankBooks('F1 racing status', queryVector, vectors, index, 'semantic').length).toBe(4);
    expect(hasEligibleBooks('Can you find books on F-2 visas?', index)).toBe(false);
    expect(interpretQuery('美国F-1签证相关书籍').visaClasses).toEqual(['f1']);
  });

  it('finds the curated full-text entries for the original F-1 visa query', () => {
    const books = [...base, ...supplement];
    const index = buildSearchIndex(books);
    const query = 'looking for f-1 visa related books';
    expect(hasEligibleBooks(query, buildSearchIndex(base), 'en')).toBe(false);
    const vectors = new Float32Array(books.length * 2);
    books.forEach((_, i) => {
      // Give the broad catalog higher scores to catch a regression in the intent check.
      vectors[i * 2] = i < base.length ? 1 : 0.6;
      vectors[i * 2 + 1] = i < base.length ? 0 : 0.8;
    });
    const expected = [
      'educationusa-undergraduate-study', 'kit-johnson-open-immigration-casebook-4',
      'unlv-international-student-handbook', 'uc-merced-new-international-student-handbook',
      'newman-f1-international-student-handbook', 'cgc-f1-student-handbook',
    ];
    for (const text of [query, 'a book about the U.S. student visa']) {
      const hits = rankBooks(text, new Float32Array([1, 0]), vectors, index, 'semantic', 1, 'en');
      expect(hits.map(hit => hit.book.id)).toEqual(expected);
    }
    expect(hasEligibleBooks(query, index, 'hi')).toBe(false);
  });

  it('withholds generic books when the requested product manual is missing', () => {
    const index = buildSearchIndex([
      book('water', 'Water Treatment Engineering', 'A reference on pumps and water supplies'),
      book('toyota', 'Toyota Corolla Workshop Manual', 'Toyota Corolla repair and parts'),
    ]);
    const query = 'I need a repair manual for the 2017 Toyota Corolla water pump.';
    expect(rankBooks(query, new Float32Array([1, 0]), new Float32Array([1, 0, 0.6, 0.8]),
      index, 'semantic').map(hit => hit.book.id)).toEqual(['toyota']);
    expect(hasEligibleBooks(query, buildSearchIndex([index.books[0]]))).toBe(false);
  });

  it('drops the weaker GTE cluster while keeping direct matches on constrained queries', () => {
    const index = buildSearchIndex([
      book('a', 'First', 'A description'), book('b', 'Second', 'A different description'),
      book('c', 'Third', 'Another description'),
    ]);
    const hits = rankBooks('cars', new Float32Array([1, 0]),
      new Float32Array([1, 0, 0.98, 0.2, 0.6, 0.8]), index, 'semantic');
    expect(keepSemanticMatches(hits, 'cars', 'gte-base').map(hit => hit.book.id)).toEqual(['a', 'b']);
    expect(keepSemanticMatches(hits, 'cars', 'e5-small')).toEqual(hits);
    expect(keepSemanticMatches(hits, 'F-1 visa', 'gte-base')).toEqual(hits);
  });

  it('distinguishes a confirmed PDF from a catalog record and filters before ranking', () => {
    const making = base.find(item => item.id === '3907773b-6336-4d2c-9a7b-3b4a377f22a9')!;
    const unknown = { ...book('record', 'Similar text', 'A relevant abstract'), url: 'https://admin.directory.doabooks.org/handle/example' };
    expect(bookAccess(making)).toMatchObject({ type: 'pdf', sourceUrl: 'https://doi.org/10.1017/9781108625227' });
    expect(bookAccess(unknown)).toEqual({ type: 'record', url: 'https://directory.doabooks.org/handle/example' });
    const index = buildSearchIndex([unknown, making]);
    expect(rankBooks('history', new Float32Array([1, 0]), new Float32Array([1, 0, 0.6, 0.8]),
      index, 'semantic', 0, 'en', true).map(hit => hit.book.id)).toEqual([making.id]);
  });

  it('requires New York City coverage rather than general history or New York State', () => {
    const index = buildSearchIndex([
      book('empire', 'The Making of an Imperial Polity', 'Early English colonial history'),
      book('state', 'History of New York State', 'Statewide politics and rural regions'),
      book('city', 'The Story of Manhattan', 'History of New York City and New Amsterdam'),
    ]);
    const hits = rankBooks('NYC and its history', new Float32Array([1, 0]),
      new Float32Array([1, 0, 1, 0, 0.6, 0.8]), index, 'semantic');
    expect(hits.map(hit => hit.book.id)).toEqual(['city']);
  });

  it('filters by publication year before semantic scoring, including undated entries only by default', () => {
    const index = buildSearchIndex([
      { ...book('old', 'Old edition', 'A relevant text'), year: 2001 },
      { ...book('new', 'New edition', 'A relevant updated text'), year: 2024 },
      { ...book('unknown', 'Undated text', 'A relevant text'), year: null },
    ], false);
    const vector = new Float32Array([1, 0]);
    const books = new Float32Array([1, 0, 0.6, 0.8, 1, 0]);
    expect(rankBooks('a question', vector, books, index, 'semantic', 0, 'en', false, 2020)
      .map(hit => hit.book.id)).toEqual(['new']);
    expect(rankBooks('a question', vector, books, index, 'semantic').length).toBe(3);
  });

  it('exports citations with the original reading source', () => {
    const record = {
      ...book('one', 'Example Book', 'A description'), authors: ['Ng, Alex'],
      publisher: 'Example Press', year: 2025, sourceUrl: 'https://example.org/source',
    };
    expect(citationText(record)).toContain('Ng, Alex. Example Book. Example Press. 2025.');
    expect(readingListRis([record])).toContain('AU  - Ng, Alex\r\nPY  - 2025\r\nPB  - Example Press');
    expect(readingListRis([record])).toContain('UR  - https://example.org/source');
  });

  it('uses key terms to resolve a close semantic match', () => {
    const index = buildSearchIndex([book('a', 'Classical ethics', 'Teachings and sayings'),
      book('b', 'The Analects', 'Early Chinese philosophy')]);
    const vectors = new Float32Array([1, 0, 0.99, 0.14]);
    const query = new Float32Array([1, 0]);
    expect(rankBooks('The Analects', query, vectors, index, 'semantic')[0].book.id).toBe('a');
    expect(rankBooks('The Analects', query, vectors, index, 'hybrid')[0].book.id).toBe('b');
  });

  it('filters the full catalog before ranking, including multilingual and lower-scoring books', () => {
    const books = Array.from({ length: 501 }, (_, i) => book(String(i), 'Rural fiction', 'Farming'));
    books.push({ ...book('hi', 'गोदान', 'Struggles of farmers'), languages: ['hin', 'eng'] });
    const index = buildSearchIndex(books);
    const vectors = new Float32Array([...Array(501).fill(1), 0.5]);
    expect(rankBooks('Farming', new Float32Array([1]), vectors, index, 'semantic', 1, 'hi')
      .map(hit => hit.book.id)).toEqual(['hi']);
    expect(rankKeywordBooks('Farming farmers', index, 'hi').map(hit => hit.book.id)).toEqual(['hi']);
    expect(rankKeywordBooks('Farming', index, 'zh')).toEqual([]);
  });

  it('limits all-language results to the three book collections before scoring', () => {
    const books = [
      { ...book('french', 'Histoire', 'French record'), languages: ['fra'] },
      { ...book('undated-language', 'Unknown language', 'No assigned language'), languages: [] },
      { ...book('chinese', '東京夢華錄', '宋代城市生活'), languages: ['zho', 'zh-Hans', 'fre'] },
      { ...book('hindi', 'गोदान', 'A Hindi novel'), languages: ['hin-IN'] },
      book('english', 'New York history', 'An English record'),
    ];
    const index = buildSearchIndex(books, false);
    const query = new Float32Array([1, 0]);
    const vectors = new Float32Array([1, 0, 1, 0, 0.8, 0.6, 0.6, 0.8, 0.5, 0.5]);
    expect(libraryBookLanguages(books[2])).toEqual(['zh']);
    expect(rankBooks('Historical books', query, vectors, index, 'semantic')
      .map(hit => hit.book.id)).toEqual(['chinese', 'english', 'hindi']);
    expect(rankBooks('Historical books', query, vectors, index, 'semantic', 0, 'hi')
      .map(hit => hit.book.id)).toEqual(['hindi']);
    expect(hasEligibleBooks('Historical books', index, 'fr')).toBe(false);
  });

  it('shows only one copy of a repeated title and rejects mismatched vectors', () => {
    const books = [book('a', 'Repeated title', 'A useful first edition.'),
      book('b', 'Repeated title', 'A useful second edition.'),
      book('c', 'Different title', 'Another useful text.')];
    const index = buildSearchIndex(books);
    const hits = rankBooks('repeated title', new Float32Array([1, 0]),
      new Float32Array([1, 0, 0.9, 0.1, 0, 1]), index, 'semantic');
    expect(hits.map(hit => hit.book.id)).toEqual(['a', 'c']);
    expect(() => rankBooks('query', new Float32Array([1]), new Float32Array(2), index,
      'semantic')).toThrow('different dimensions');
  });

  it('maintains the keyword baseline for offline evaluation', () => {
    const index = buildSearchIndex([book('a', 'Ocean science', 'marine biology'),
      book('b', 'AI for business', 'A guide for managers')]);
    expect(rankKeywordBooks('I study business and need AI without coding', index)
      .map(hit => hit.book.id)).toEqual(['b']);
  });

  it('searches full-text books with useful source metadata and no abstract', () => {
    const title = 'A History of the Railways';
    const sourceBook = { ...book('railways', title, ''), access: 'web' as const, subjects: ['Railroad history'] };
    const index = buildSearchIndex([sourceBook, book('record', 'Railroad Journal', '')], false);
    const hits = rankBooks('railroad history', new Float32Array([1, 0]),
      new Float32Array([1, 0, 1, 0]), index, 'semantic');
    expect(hits.map(hit => hit.book.title)).toEqual([title]);
  });

  it('removes source placeholder descriptions from displayed recommendations', () => {
    expect(cleanDescription('  undefined  ')).toBe('');
    expect(cleanDescription('A real summary')).toBe('A real summary');
    const books = [book('a', 'Chinese Romanization Self-Study Guide', 'undefined'),
      book('b', 'Chinese history', 'A book about the history of China.')];
    const index = buildSearchIndex(books);
    const semantic = rankBooks('chinese culture', new Float32Array([1, 0]),
      new Float32Array([1, 0, 0.9, 0.1]), index, 'semantic');
    expect(semantic.map(hit => hit.book.id)).toEqual(['b']);
    expect(rankKeywordBooks('chinese culture', index).map(hit => hit.book.id)).toEqual(['b']);
  });
});
