import { buildGoogleBooksUrl, normalizeGoogleBooks } from './google-books';
import type { GoogleBook } from './google-books';

export interface GoogleSearchResult {
  books: GoogleBook[];
  searchToken: string;
}

const base = import.meta.env.VITE_FEEDBACK_API_URL?.trim() ?? '';

export async function fetchGoogleBooks(query: string, language = ''): Promise<GoogleSearchResult> {
  if (!base.startsWith('https://')) throw new Error('Google Books search is not configured.');
  const validated = buildGoogleBooksUrl(query, language);
  const url = new URL('/v1/google-books', base);
  url.searchParams.set('q', validated.searchParams.get('q') ?? '');
  const restrictedLanguage = validated.searchParams.get('langRestrict');
  if (restrictedLanguage) url.searchParams.set('language', restrictedLanguage);
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(22000) });
  } catch {
    throw new Error('Google Books could not connect. Please try again.');
  }
  if (response.status === 429) throw new Error('Google Books search limit reached. Please try tomorrow.');
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { code?: string };
    if (body.code === 'API_KEY_REQUIRED') throw new Error('Google Books is awaiting its API key.');
    throw new Error('Google Books is temporarily unavailable. Please try again.');
  }
  const body = await response.json() as { items?: unknown; searchToken?: unknown };
  if (typeof body.searchToken !== 'string') throw new Error('Google Books returned an incomplete response.');
  return { books: normalizeGoogleBooks(body.items), searchToken: body.searchToken };
}
