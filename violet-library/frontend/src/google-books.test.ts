import { describe, expect, it } from 'vitest';
import { buildGoogleBooksUrl, normalizeGoogleBooks } from './google-books';

describe('Google Books adapter', () => {
  it('requests one page of free books without exposing a whole-catalog operation', () => {
    const url = buildGoogleBooksUrl('AI for business beginners', 'en');
    expect(url.origin + url.pathname).toBe('https://www.googleapis.com/books/v1/volumes');
    expect(url.searchParams.get('q')).toBe('AI for business beginners');
    expect(url.searchParams.get('filter')).toBe('free-ebooks');
    expect(url.searchParams.get('printType')).toBe('books');
    expect(url.searchParams.get('maxResults')).toBe('40');
    expect(url.searchParams.get('langRestrict')).toBe('en');
  });

  it('keeps provider order and maps available metadata into book records', () => {
    const items = [
      { id: 'first', volumeInfo: { title: 'Business AI', authors: ['A. Writer'], description: '<p>Plain language.</p>', categories: ['Business'], language: 'en', publishedDate: '2024-03-01', infoLink: 'https://books.google.com/a' }, accessInfo: { webReaderLink: 'https://books.google.com/read/a' } },
      { id: 'second', volumeInfo: { title: 'An Introduction', searchInfo: 'ignored' }, searchInfo: { textSnippet: 'A brief preview.' } },
      { id: 'first', volumeInfo: { title: 'Duplicate edition' } },
      { id: 'unsafe', volumeInfo: { title: 'Bad URL', infoLink: 'javascript:alert(1)' } },
    ];
    const books = normalizeGoogleBooks(items);
    expect(books.map(book => book.id)).toEqual(['google:first', 'google:second', 'google:unsafe']);
    expect(books[0]).toMatchObject({ title: 'Business AI', description: 'Plain language.', year: 2024, languages: ['en'], providerRank: 1, access: 'web' });
    expect(books[1]).toMatchObject({ description: 'A brief preview.', providerRank: 2 });
    expect(books[2].url).toBe('https://books.google.com/books?id=unsafe');
  });

  it('rejects empty queries and invalid book records', () => {
    expect(() => buildGoogleBooksUrl('  ')).toThrow();
    expect(normalizeGoogleBooks([{ id: 'x' }, { volumeInfo: { title: 'No id' } }])).toEqual([]);
  });
});
