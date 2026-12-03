import type { Book } from './types';
import { languageCode } from './languages';

export interface GoogleBook extends Book {
  providerRank: number;
}

interface GoogleVolume {
  id?: unknown;
  volumeInfo?: {
    title?: unknown;
    authors?: unknown;
    description?: unknown;
    categories?: unknown;
    language?: unknown;
    publishedDate?: unknown;
    publisher?: unknown;
    infoLink?: unknown;
  };
  accessInfo?: { webReaderLink?: unknown };
  searchInfo?: { textSnippet?: unknown };
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.replace(/<[^>]*>/g, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim() : '';
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.map(text).filter(Boolean) : [];
}

function httpsUrl(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  try {
    const url = new URL(value);
    // The Books API can still give us HTTP links to its own HTTPS readers.
    if (url.protocol === 'http:' && ['books.google.com', 'play.google.com'].includes(url.hostname)) {
      url.protocol = 'https:';
    }
    return url.protocol === 'https:' ? url.href : fallback;
  } catch {
    return fallback;
  }
}

export function buildGoogleBooksUrl(query: string, language = ''): URL {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length > 500) throw new Error('Enter a shorter book search.');
  const url = new URL('https://www.googleapis.com/books/v1/volumes');
  url.searchParams.set('q', trimmed);
  url.searchParams.set('printType', 'books');
  url.searchParams.set('filter', 'free-ebooks');
  url.searchParams.set('maxResults', '40');
  url.searchParams.set('orderBy', 'relevance');
  if (language && /^[a-z]{2}$/i.test(language)) url.searchParams.set('langRestrict', language.toLowerCase());
  return url;
}

export function normalizeGoogleBooks(items: unknown): GoogleBook[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const books: GoogleBook[] = [];
  items.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') return;
    const item = raw as GoogleVolume;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const title = text(item.volumeInfo?.title);
    if (!id || !title || seen.has(id)) return;
    seen.add(id);
    const canonical = `https://books.google.com/books?id=${encodeURIComponent(id)}`;
    const reader = httpsUrl(item.accessInfo?.webReaderLink, '');
    const info = httpsUrl(item.volumeInfo?.infoLink, canonical);
    const yearMatch = text(item.volumeInfo?.publishedDate).match(/^\d{4}/);
    const language = languageCode(text(item.volumeInfo?.language));
    books.push({
      id: `google:${id}`,
      providerRank: index + 1,
      title,
      authors: strings(item.volumeInfo?.authors),
      subjects: strings(item.volumeInfo?.categories),
      description: text(item.volumeInfo?.description) || text(item.searchInfo?.textSnippet),
      languages: language ? [language] : [],
      year: yearMatch ? Number(yearMatch[0]) : null,
      publisher: text(item.volumeInfo?.publisher) || undefined,
      url: reader || info,
      sourceUrl: info,
      ...(reader ? { access: 'web' as const } : {}),
    });
  });
  return books;
}
