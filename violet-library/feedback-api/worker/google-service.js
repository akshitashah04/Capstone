const endpoint = 'https://www.googleapis.com/books/v1/volumes';
const textEncoder = new TextEncoder();

function json(body, status, origin) {
  return new Response(JSON.stringify(body), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': origin,
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
  } });
}

async function digest(value, secret) {
  const data = textEncoder.encode(value);
  const bytes = secret === undefined
    ? await crypto.subtle.digest('SHA-256', data)
    : await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw',
      textEncoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), data);
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

function encode(value) {
  return btoa(String.fromCharCode(...textEncoder.encode(JSON.stringify(value))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decode(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(base64), c => c.charCodeAt(0))));
}

function same(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

export function googleUrl(query, language = '', key = '') {
  const q = query.trim();
  if ((q.length < 3 && !/\p{Script=Han}{2}/u.test(q)) || q.length > 500 ||
      (language && !/^[a-z]{2}$/i.test(language))) {
    throw new Error('invalid_search');
  }
  const url = new URL(endpoint);
  url.searchParams.set('q', q);
  url.searchParams.set('printType', 'books');
  url.searchParams.set('filter', 'free-ebooks');
  url.searchParams.set('orderBy', 'relevance');
  url.searchParams.set('maxResults', '40');
  if (language) url.searchParams.set('langRestrict', language.toLowerCase());
  if (key) url.searchParams.set('key', key);
  return url;
}

function proxyUrl(endpoint, query, language) {
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('invalid_google_books_proxy');
  }
  url.searchParams.set('q', query.trim());
  url.searchParams.set('access', 'free-ebooks');
  if (language) url.searchParams.set('language', language.toLowerCase());
  return url;
}

export async function issueGoogleSearchToken(query, ids, secret, now = Date.now()) {
  const payload = encode({ q: await digest(query.trim()), ids, exp: now + 30 * 60_000 });
  return payload + '.' + await digest(payload, secret);
}

export async function verifiedGoogleIds(token, query, secret, now = Date.now()) {
  try {
    const [payload, signature, extra] = token.split('.');
    if (!payload || !signature || extra || !same(await digest(payload, secret), signature)) return null;
    const decoded = decode(payload);
    if (decoded.q !== await digest(query.trim()) || typeof decoded.exp !== 'number' || decoded.exp < now ||
        decoded.exp > now + 30 * 60_000 || !Array.isArray(decoded.ids) || decoded.ids.length > 40 ||
        decoded.ids.some(id => typeof id !== 'string' || !/^google:[A-Za-z0-9_-]{1,80}$/.test(id))) return null;
    return new Set(decoded.ids);
  } catch {
    return null;
  }
}

export async function searchGoogleVolumes(request, env, origin, fetcher = fetch) {
  const useProxy = !env.GOOGLE_BOOKS_API_KEY && Boolean(env.GOOGLE_BOOKS_PROXY_URL);
  if (!env.GOOGLE_BOOKS_API_KEY && !useProxy) return json({ code: 'API_KEY_REQUIRED' }, 503, origin);
  if (!env.RATE_PEPPER || !env.DB) return json({ code: 'SEARCH_UNAVAILABLE' }, 503, origin);
  const url = new URL(request.url);
  const query = url.searchParams.get('q') ?? '';
  const language = url.searchParams.get('language') ?? '';
  let target;
  try { target = googleUrl(query, language, env.GOOGLE_BOOKS_API_KEY); }
  catch { return json({ code: 'INVALID_QUERY' }, 400, origin); }
  if (useProxy) {
    try { target = proxyUrl(env.GOOGLE_BOOKS_PROXY_URL, query, language); }
    catch { return json({ code: 'SEARCH_UNAVAILABLE' }, 503, origin); }
  }
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return json({ code: 'SEARCH_UNAVAILABLE' }, 503, origin);
  const day = new Date().toISOString().slice(0, 10);
  const key = await digest('google:' + day + ':' + ip, env.RATE_PEPPER);
  const result = await env.DB.prepare('INSERT INTO rate_counters (key, count, updated_at) VALUES (?, 1, ?) ' +
    'ON CONFLICT(key) DO UPDATE SET count = count + 1, updated_at = excluded.updated_at WHERE count < 60')
    .bind(key, Date.now()).run();
  if (result.meta?.changes !== 1) return json({ code: 'SEARCH_LIMIT' }, 429, origin);
  try {
    const response = await fetcher(target, {
      headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(useProxy ? 15000 : 12000),
    });
    if (!response.ok) {
      const proxyError = useProxy && response.status === 503 ? await response.json().catch(() => null) : null;
      const limited = response.status === 429 || proxyError?.code === 'QUOTA';
      return json({ code: limited ? 'SEARCH_LIMIT' : 'PROVIDER_UNAVAILABLE' }, limited ? 429 : 503, origin);
    }
    const data = await response.json();
    const items = Array.isArray(data.items) ? data.items.slice(0, 40) : [];
    const ids = items.flatMap(item =>
      typeof item?.id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(item.id) &&
      typeof item?.volumeInfo?.title === 'string' ? ['google:' + item.id] : []);
    const searchToken = await issueGoogleSearchToken(query, ids, env.RATE_PEPPER);
    return json({ items, searchToken }, 200, origin);
  } catch {
    return json({ code: 'PROVIDER_UNAVAILABLE' }, 503, origin);
  }
}
