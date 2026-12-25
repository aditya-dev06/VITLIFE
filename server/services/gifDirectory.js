/**
 * Modular GIF Directory Service for VIT Life Chat
 *
 * Provides curated campus-friendly GIFs, safe query/category/limit normalization,
 * optional live Tenor v2 / Giphy v1 lookup with timeout and bounded LRU+TTL caching,
 * and guaranteed graceful fallback to the curated catalog.
 */

import { hasRealCredential } from '../pyqSyncUtils.js';
import { createBoundedLruMap } from '../securityUtils.js';

const LIVE_CACHE_MAX_SIZE = 200;
const LIVE_CACHE_TTL_MS = 10 * 60 * 1000;
const LIVE_FETCH_TIMEOUT_MS = 5000;
const MAX_QUERY_LENGTH = 80;
const MIN_LIMIT = 1;
const MAX_LIMIT = 48;
const DEFAULT_LIMIT = 24;

const freezeGif = (gif) =>
  Object.freeze({
    id: gif.id,
    title: gif.title,
    category: gif.category,
    tags: Object.freeze([...gif.tags]),
    url: gif.url,
    preview: gif.preview
  });

/**
 * JSON-safe GIF categories shared by backend API and frontend picker.
 */
export const GIF_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'trending', label: 'Trending' }),
  Object.freeze({ id: 'funny', label: 'Funny' }),
  Object.freeze({ id: 'study', label: 'Study' }),
  Object.freeze({ id: 'celebrate', label: 'Celebrate' }),
  Object.freeze({ id: 'hype', label: 'Hype' }),
  Object.freeze({ id: 'code', label: 'Coding' }),
  Object.freeze({ id: 'cats', label: 'Cats' }),
  Object.freeze({ id: 'chill', label: 'Chill' })
]);

const VALID_CATEGORY_IDS = new Set(GIF_CATEGORIES.map((c) => c.id));

const giphyItem = (id, category, tags, title, giphyId) => {
  const url = `https://i.giphy.com/${giphyId}.gif`;
  return freezeGif({ id, title, category, tags, url, preview: url });
};

/**
 * Curated campus-friendly GIF catalog (35 entries across all 8 categories).
 * Preserves all 22 original Giphy IDs from WhatsAppGifPicker.jsx.
 */
export const CURATED_GIFS = Object.freeze([
  // Trending (5)
  giphyItem('t1', 'trending', ['hype', 'yes', 'celebrate', 'dance'], 'Hype Dance', 'artj92V8o75VPL7AeQ'),
  giphyItem('t3', 'trending', ['mindblown', 'wow', 'shocked', 'genius'], 'Mind Blown', '26ufdipQqU2lhNA4g'),
  giphyItem('t4', 'trending', ['popcorn', 'watching', 'drama', 'tea'], 'Eating Popcorn', 'gl0mkIZOW6Nwc'),
  giphyItem('t5', 'trending', ['thumbs', 'up', 'nice', 'approved', 'ok'], 'Thumbs Up', '111ebonMs90YLu'),

  // Funny (5)
  giphyItem('f1', 'funny', ['laugh', 'lol', 'funny', 'haha', 'minion'], 'Minion Laugh', '10JhviFuU2gWD6'),
  giphyItem('f3', 'funny', ['facepalm', 'no', 'crying', 'bruh'], 'Facepalm', '3og0INyCmHlNylks9O'),
  giphyItem('f4', 'funny', ['awkward', 'homer', 'bushes', 'bye'], 'Homer Disappears', 'jUwpNzg9IcyrK'),
  giphyItem('f5', 'funny', ['confused', 'lost', 'where', 'travolta'], 'Confused Travolta', '3o7aTskHEUdgCQAXde'),

  // Study / Exam (3)
  giphyItem('s2', 'study', ['study', 'tired', 'sleepy', 'books', 'allnighter'], 'Overwhelmed Study', '13HgwGsXF0aiGY'),
  giphyItem('s3', 'study', ['math', 'confused', 'calculate', 'exam'], 'Math Lady Confusion', 'DHqth0hVQoIzS'),
  giphyItem('s4', 'study', ['exam', 'done', 'stress', 'grades', 'pat'], 'Exam Stress', 'l46CyJmS9KUbokzsI'),

  // Celebrate (5)
  giphyItem('c1', 'celebrate', ['celebrate', 'party', 'congrats', 'win'], 'Party Confetti', 'g9582DNuQppxC'),
  giphyItem('c2', 'celebrate', ['dance', 'happy', 'party', 'vibe'], 'Happy Dance', 'blSTtZehjAZ8I'),
  giphyItem('c3', 'celebrate', ['cheers', 'toast', 'leo', 'congrats'], 'Leo Cheers', 'BPJmthQ3YRwD6QqcVD'),
  giphyItem('c4', 'celebrate', ['office', 'party', 'dance', 'win', 'placed'], 'Office Celebration', 'l0MYt5jPR6QX5pnqM'),
  giphyItem('c5', 'celebrate', ['congrats', 'congratulations', 'confetti', 'yay'], 'Congratulations', '3o6fJ1BM7R2EBRDnxK'),

  // Hype (3)
  giphyItem('h2', 'hype', ['cheering', 'squad', 'minions', 'applause', 'hype'], 'Cheering Squad', '11sBLVxNs7v6WA'),
  giphyItem('h3', 'hype', ['yes', 'letsgo', 'hype', 'pump', 'energy'], "Yes! Let's Go", '3ohzdIuqJoo8QdKlnW'),
  giphyItem('h4', 'hype', ['hype', 'excited', 'energy', 'spongebob', 'ready'], 'Pure Hype', 'oF5oUYTOhvFnO'),

  // Coding (4)
  giphyItem('cd1', 'code', ['code', 'developer', 'hacker', 'matrix'], 'Hacker Fast Typing', 'YQitE4YNQNahy'),
  giphyItem('cd2', 'code', ['code', 'bug', 'working', 'magic', 'debug'], 'It Works Why', 'ZVik7pBtu9dNS'),
  giphyItem('cd3', 'code', ['code', 'git', 'push', 'coffee', 'commit'], 'Coffee & Code', 'du3J3cXyzhj75IOgvA'),
  giphyItem('cd4', 'code', ['code', 'matrix', 'programming', 'hackathon', 'terminal'], 'Matrix Code', '26tn33aiTi1jkl6H6'),

  // Cats (2)
  giphyItem('ct3', 'cats', ['cat', 'typing', 'fast', 'work', 'homework'], 'Cat Typing Fast', 'JIX9t2j0ZTN9S'),
  giphyItem('ct4', 'cats', ['cat', 'laptop', 'computer', 'coding', 'cute'], 'Laptop Cat', 'VbnUQpnihPSIgIXuZv'),

  // Chill / Coffee (4)
  giphyItem('ch1', 'chill', ['chill', 'coffee', 'fine', 'this is fine'], 'This is Fine', 'NTur7XlVDUdqM'),
  giphyItem('ch2', 'chill', ['chill', 'relax', 'sloth', 'weekend'], 'Sloth Chill', '26xBI73gWquCBBCDe'),
  giphyItem('ch3', 'chill', ['chill', 'unbothered', 'cat', 'mood', 'relax'], 'Unbothered Vibes', 'mlvseq9yvZhba'),
  giphyItem('ch4', 'chill', ['coffee', 'morning', 'chill', 'tea', 'break'], 'Morning Coffee', 'DrJm6F9poo4aA')
]);

const liveGifCache = createBoundedLruMap(LIVE_CACHE_MAX_SIZE, LIVE_CACHE_TTL_MS);

function clampLimit(rawLimit) {
  const parsed = Number.parseInt(rawLimit, 10);
  if (!Number.isFinite(parsed)) return DEFAULT_LIMIT;
  return Math.max(MIN_LIMIT, Math.min(MAX_LIMIT, parsed));
}

function sanitizeQuery(rawQuery) {
  if (typeof rawQuery !== 'string') return '';
  return rawQuery
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUERY_LENGTH);
}

function sanitizeCategory(rawCategory) {
  if (typeof rawCategory !== 'string') return 'trending';
  const cleaned = rawCategory.trim().toLowerCase().slice(0, 32);
  if (!cleaned) return 'trending';
  if (cleaned === 'all') return 'all';
  return cleaned;
}

function isSafeHttpsUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeTenorItem(item, fallbackCategory) {
  if (!item || typeof item !== 'object') return null;
  const formats = item.media_formats || {};
  const url = formats.gif?.url || formats.mediumgif?.url || formats.tinygif?.url || '';
  if (!isSafeHttpsUrl(url)) return null;
  const previewCandidate = formats.tinygif?.url || formats.nanogif?.url || url;
  const preview = isSafeHttpsUrl(previewCandidate) ? previewCandidate : url;
  const id = item.id ? `tenor_${String(item.id).trim().slice(0, 64)}` : `tenor_${url.slice(-16)}`;
  const rawTitle = item.content_description || item.title || 'GIF';
  const title = String(rawTitle).trim().slice(0, 120) || 'GIF';
  const tags = Array.isArray(item.tags)
    ? item.tags
        .filter((t) => typeof t === 'string' && t.trim())
        .map((t) => t.trim().toLowerCase().slice(0, 32))
        .slice(0, 10)
    : [];

  return freezeGif({
    id,
    title,
    category: fallbackCategory,
    tags,
    url: url.trim(),
    preview: preview.trim()
  });
}

function normalizeGiphyItem(item, fallbackCategory) {
  if (!item || typeof item !== 'object') return null;
  const images = item.images || {};
  const url =
    images.downsized?.url ||
    images.fixed_height?.url ||
    images.original?.url ||
    '';
  if (!isSafeHttpsUrl(url)) return null;
  const previewCandidate =
    images.fixed_width_small?.url ||
    images.fixed_height_small?.url ||
    images.fixed_height?.url ||
    url;
  const preview = isSafeHttpsUrl(previewCandidate) ? previewCandidate : url;
  const id = item.id ? `giphy_${String(item.id).trim().slice(0, 64)}` : `giphy_${url.slice(-16)}`;
  const title = String(item.title || 'GIF').trim().slice(0, 120) || 'GIF';
  const tags = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 2 && word !== 'gif')
    .slice(0, 8);

  return freezeGif({
    id,
    title,
    category: fallbackCategory,
    tags,
    url: url.trim(),
    preview: preview.trim()
  });
}

function filterCuratedGifs({ q, category, limit }) {
  if (q) {
    const needle = q.toLowerCase();
    return CURATED_GIFS.filter(
      (gif) =>
        gif.title.toLowerCase().includes(needle) ||
        gif.category.toLowerCase().includes(needle) ||
        gif.tags.some((tag) => tag.toLowerCase().includes(needle))
    ).slice(0, limit);
  }

  if (category === 'all') {
    return CURATED_GIFS.slice(0, limit);
  }

  const targetCategory = VALID_CATEGORY_IDS.has(category) ? category : 'trending';
  return CURATED_GIFS.filter((gif) => gif.category === targetCategory).slice(0, limit);
}

async function fetchTenorGifs({ apiKey, q, category, limit, fetchImpl }) {
  const searchTerm = q || (category !== 'trending' && category !== 'all' ? category : '');
  const endpoint = searchTerm ? 'https://tenor.googleapis.com/v2/search' : 'https://tenor.googleapis.com/v2/featured';
  const params = new URLSearchParams({
    key: apiKey.trim(),
    limit: String(limit),
    media_filter: 'gif,tinygif',
    contentfilter: 'medium'
  });
  if (searchTerm) {
    params.set('q', searchTerm);
  }

  const response = await fetchImpl(`${endpoint}?${params.toString()}`, {
    method: 'GET',
    signal: AbortSignal.timeout(LIVE_FETCH_TIMEOUT_MS)
  });
  if (!response?.ok) return [];

  const payload = await response.json();
  const rawResults = Array.isArray(payload?.results) ? payload.results : [];
  const fallbackCategory = category === 'all' ? 'trending' : category;
  return rawResults
    .map((item) => normalizeTenorItem(item, fallbackCategory))
    .filter(Boolean)
    .slice(0, limit);
}

async function fetchGiphyGifs({ apiKey, q, category, limit, fetchImpl }) {
  const searchTerm = q || (category !== 'trending' && category !== 'all' ? category : '');
  const endpoint = searchTerm
    ? 'https://api.giphy.com/v1/gifs/search'
    : 'https://api.giphy.com/v1/gifs/trending';
  const params = new URLSearchParams({
    api_key: apiKey.trim(),
    limit: String(limit),
    rating: 'pg-13'
  });
  if (searchTerm) {
    params.set('q', searchTerm);
  }

  const response = await fetchImpl(`${endpoint}?${params.toString()}`, {
    method: 'GET',
    signal: AbortSignal.timeout(LIVE_FETCH_TIMEOUT_MS)
  });
  if (!response?.ok) return [];

  const payload = await response.json();
  const rawResults = Array.isArray(payload?.data) ? payload.data : [];
  const fallbackCategory = category === 'all' ? 'trending' : category;
  return rawResults
    .map((item) => normalizeGiphyItem(item, fallbackCategory))
    .filter(Boolean)
    .slice(0, limit);
}

async function tryLiveProvider({ provider, apiKey, q, category, limit, fetchImpl }) {
  const cacheKey = `${provider}:${category}:${q.toLowerCase()}:${limit}`;
  const cached = liveGifCache.get(cacheKey);
  if (Array.isArray(cached) && cached.length > 0) {
    return cached.slice(0, limit);
  }

  const results =
    provider === 'tenor'
      ? await fetchTenorGifs({ apiKey, q, category, limit, fetchImpl })
      : await fetchGiphyGifs({ apiKey, q, category, limit, fetchImpl });

  if (results.length > 0) {
    liveGifCache.set(cacheKey, Object.freeze([...results]));
    return results.slice(0, limit);
  }
  return [];
}

/**
 * Searches GIFs using Tenor v2 or Giphy v1 when real API credentials are configured,
 * falling back cleanly to the curated campus catalog on missing keys, errors, timeouts,
 * or empty upstream responses.
 *
 * @param {object} [options]
 * @param {string} [options.q='']
 * @param {string} [options.category='trending']
 * @param {number} [options.limit=24]
 * @param {typeof fetch} [options.fetchImpl=fetch]
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} [options.env=process.env]
 * @returns {Promise<{ source: 'tenor' | 'giphy' | 'curated', categories: typeof GIF_CATEGORIES, gifs: ReadonlyArray<object> }>}
 */
export async function searchGifs({
  q = '',
  category = 'trending',
  limit = DEFAULT_LIMIT,
  fetchImpl = fetch,
  env = process.env
} = {}) {
  const safeQ = sanitizeQuery(q);
  const safeCategory = sanitizeCategory(category);
  const safeLimit = clampLimit(limit);
  const safeEnv = env && typeof env === 'object' ? env : {};
  const safeFetch = typeof fetchImpl === 'function' ? fetchImpl : null;

  const providers = [];
  if (safeFetch && hasRealCredential(safeEnv.TENOR_API_KEY)) {
    providers.push({ provider: 'tenor', apiKey: safeEnv.TENOR_API_KEY });
  }
  if (safeFetch && hasRealCredential(safeEnv.GIPHY_API_KEY)) {
    providers.push({ provider: 'giphy', apiKey: safeEnv.GIPHY_API_KEY });
  }

  for (const { provider, apiKey } of providers) {
    try {
      const liveGifs = await tryLiveProvider({
        provider,
        apiKey,
        q: safeQ,
        category: safeCategory,
        limit: safeLimit,
        fetchImpl: safeFetch
      });
      if (liveGifs.length > 0) {
        return {
          source: provider,
          categories: GIF_CATEGORIES,
          gifs: liveGifs
        };
      }
    } catch {
      // Fall through cleanly to next provider or curated catalog
    }
  }

  return {
    source: 'curated',
    categories: GIF_CATEGORIES,
    gifs: filterCuratedGifs({ q: safeQ, category: safeCategory, limit: safeLimit })
  };
}
