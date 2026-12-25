import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GIF_CATEGORIES,
  CURATED_GIFS,
  searchGifs
} from './gifDirectory.js';

const ORIGINAL_GIPHY_IDS = [
  'artj92V8o75VPL7AeQ',
  '26ufdipQqU2lhNA4g',
  'gl0mkIZOW6Nwc',
  '10JhviFuU2gWD6',
  '3og0INyCmHlNylks9O',
  'jUwpNzg9IcyrK',
  '13HgwGsXF0aiGY',
  'DHqth0hVQoIzS',
  'l46CyJmS9KUbokzsI',
  'g9582DNuQppxC',
  'blSTtZehjAZ8I',
  'BPJmthQ3YRwD6QqcVD',
  'YQitE4YNQNahy',
  'ZVik7pBtu9dNS',
  'du3J3cXyzhj75IOgvA',
  'NTur7XlVDUdqM',
  '26xBI73gWquCBBCDe'
];

test('GIF_CATEGORIES exports 8 frozen JSON-safe category objects', () => {
  const expectedIds = ['trending', 'funny', 'study', 'celebrate', 'hype', 'code', 'cats', 'chill'];
  assert.equal(Object.isFrozen(GIF_CATEGORIES), true);
  assert.deepEqual(
    GIF_CATEGORIES.map((c) => c.id),
    expectedIds
  );

  for (const cat of GIF_CATEGORIES) {
    assert.equal(Object.isFrozen(cat), true);
    assert.deepEqual(Object.keys(cat).sort(), ['id', 'label']);
    assert.equal(typeof cat.id, 'string');
    assert.equal(typeof cat.label, 'string');
  }

  // Round-trips cleanly as JSON
  const roundTripped = JSON.parse(JSON.stringify(GIF_CATEGORIES));
  assert.deepEqual(roundTripped, GIF_CATEGORIES);
});

test('CURATED_GIFS has >= 28 reliable unique GIFs preserving all live original WhatsAppGifPicker IDs', () => {
  assert.equal(Object.isFrozen(CURATED_GIFS), true);
  assert.ok(CURATED_GIFS.length >= 28, `Expected >= 28 GIFs, got ${CURATED_GIFS.length}`);

  const ids = new Set();
  const urls = new Set();
  const validCategories = new Set(GIF_CATEGORIES.map((c) => c.id));
  const countsByCategory = Object.fromEntries([...validCategories].map((c) => [c, 0]));

  for (const gif of CURATED_GIFS) {
    assert.equal(Object.isFrozen(gif), true);
    assert.equal(Object.isFrozen(gif.tags), true);
    assert.equal(ids.has(gif.id), false, `Duplicate GIF id: ${gif.id}`);
    assert.equal(urls.has(gif.url), false, `Duplicate GIF url: ${gif.url}`);
    ids.add(gif.id);
    urls.add(gif.url);

    assert.ok(validCategories.has(gif.category), `Invalid category: ${gif.category}`);
    countsByCategory[gif.category] += 1;
    assert.ok(gif.url.startsWith('https://i.giphy.com/'), `Unexpected host in ${gif.url}`);
    assert.ok(gif.preview.startsWith('https://i.giphy.com/'), `Unexpected host in ${gif.preview}`);
    assert.ok(gif.title.length > 0);
    assert.ok(Array.isArray(gif.tags) && gif.tags.length > 0);
  }

  // Every category has at least 2 live curated GIFs
  for (const [catId, count] of Object.entries(countsByCategory)) {
    assert.ok(count >= 2, `Category ${catId} has only ${count} GIFs`);
  }

  // Every original ID from WhatsAppGifPicker.jsx is preserved
  for (const originalId of ORIGINAL_GIPHY_IDS) {
    assert.ok(
      urls.has(`https://i.giphy.com/${originalId}.gif`),
      `Missing preserved Giphy ID: ${originalId}`
    );
  }
});

test('searchGifs falls back to curated trending GIFs when no API keys are configured', async () => {
  let fetchCalled = false;
  const result = await searchGifs({
    env: {},
    fetchImpl: async () => {
      fetchCalled = true;
      throw new Error('Should not be called');
    }
  });

  assert.equal(fetchCalled, false);
  assert.equal(result.source, 'curated');
  assert.deepEqual(result.categories, GIF_CATEGORIES);
  assert.ok(result.gifs.length > 0);
  assert.ok(result.gifs.every((g) => g.category === 'trending'));
});

test('searchGifs ignores placeholder credentials like [SENSITIVE] and your_key', async () => {
  let fetchCalled = false;
  const result = await searchGifs({
    category: 'code',
    env: { TENOR_API_KEY: '[SENSITIVE]', GIPHY_API_KEY: 'your_giphy_key' },
    fetchImpl: async () => {
      fetchCalled = true;
      throw new Error('Should not be called');
    }
  });

  assert.equal(fetchCalled, false);
  assert.equal(result.source, 'curated');
  assert.ok(result.gifs.length >= 4);
  assert.ok(result.gifs.every((g) => g.category === 'code'));
});

test('searchGifs handles category normalization, "all", and unknown categories cleanly', async () => {
  const upperRes = await searchGifs({ category: '  STUDY  ', env: {} });
  assert.equal(upperRes.source, 'curated');
  assert.ok(upperRes.gifs.every((g) => g.category === 'study'));

  const allRes = await searchGifs({ category: 'ALL', limit: 48, env: {} });
  assert.equal(allRes.gifs.length, CURATED_GIFS.length);

  const unknownRes = await searchGifs({ category: 'does-not-exist', env: {} });
  assert.ok(unknownRes.gifs.length > 0);
  assert.ok(unknownRes.gifs.every((g) => g.category === 'trending'));
});

test('searchGifs matches query across title, tags, and category and sanitizes query length', async () => {
  const byTitle = await searchGifs({ q: '  mind  ', env: {} });
  assert.ok(byTitle.gifs.some((g) => g.title === 'Mind Blown'));

  const byTag = await searchGifs({ q: 'allnighter', env: {} });
  assert.ok(byTag.gifs.some((g) => g.id === 's2'));

  const byCategory = await searchGifs({ q: 'hype', env: {} });
  assert.ok(byCategory.gifs.some((g) => g.category === 'hype'));

  // Control chars stripped and max length 80 enforced
  const longQ = `  cat\u0000\n${'x'.repeat(120)}`;
  const longRes = await searchGifs({ q: longQ, env: {} });
  assert.equal(longRes.source, 'curated');
  assert.equal(longRes.gifs.length, 0);
});

test('searchGifs clamps limit strictly to [1, 48]', async () => {
  const zeroRes = await searchGifs({ category: 'all', limit: 0, env: {} });
  assert.equal(zeroRes.gifs.length, 1);

  const negRes = await searchGifs({ category: 'all', limit: -10, env: {} });
  assert.equal(negRes.gifs.length, 1);

  const hugeRes = await searchGifs({ category: 'all', limit: 999, env: {} });
  assert.equal(hugeRes.gifs.length, CURATED_GIFS.length);

  const exactRes = await searchGifs({ category: 'all', limit: 5, env: {} });
  assert.equal(exactRes.gifs.length, 5);

  const nanRes = await searchGifs({ category: 'all', limit: 'invalid', env: {} });
  assert.equal(nanRes.gifs.length, 24);
});

test('searchGifs queries Tenor v2, normalizes items, drops unsafe URLs, and caches results', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, init });
    return {
      ok: true,
      async json() {
        return {
          results: [
            {
              id: '12345',
              content_description: 'Campus Victory Dance',
              tags: ['Win', 'PARTY'],
              media_formats: {
                gif: { url: 'https://media.tenor.com/abc/full.gif' },
                tinygif: { url: 'https://media.tenor.com/abc/tiny.gif' }
              }
            },
            {
              id: 'bad-http',
              content_description: 'Insecure HTTP GIF',
              media_formats: {
                gif: { url: 'http://insecure.example/bad.gif' }
              }
            }
          ]
        };
      }
    };
  };

  const uniqueQ = 'tenor_cache_test_vitlife_1';
  const env = { TENOR_API_KEY: 'live_tenor_key_test' };

  const first = await searchGifs({ q: uniqueQ, category: 'celebrate', limit: 10, env, fetchImpl: mockFetch });
  assert.equal(first.source, 'tenor');
  assert.equal(first.gifs.length, 1);
  assert.deepEqual(first.gifs[0], {
    id: 'tenor_12345',
    title: 'Campus Victory Dance',
    category: 'celebrate',
    tags: ['win', 'party'],
    url: 'https://media.tenor.com/abc/full.gif',
    preview: 'https://media.tenor.com/abc/tiny.gif'
  });

  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.startsWith('https://tenor.googleapis.com/v2/search?'));
  assert.ok(calls[0].url.includes(`q=${uniqueQ}`));
  assert.ok(calls[0].init?.signal instanceof AbortSignal);

  // Second identical query must hit bounded LRU cache without invoking fetch
  const second = await searchGifs({ q: uniqueQ, category: 'celebrate', limit: 10, env, fetchImpl: mockFetch });
  assert.equal(second.source, 'tenor');
  assert.deepEqual(second.gifs, first.gifs);
  assert.equal(calls.length, 1);
});

test('searchGifs uses Tenor featured endpoint for trending with empty query', async () => {
  let capturedUrl = '';
  const mockFetch = async (url) => {
    capturedUrl = url;
    return {
      ok: true,
      async json() {
        return {
          results: [
            {
              id: 'feat1',
              content_description: 'Featured Trend',
              media_formats: {
                gif: { url: 'https://media.tenor.com/feat/full.gif' }
              }
            }
          ]
        };
      }
    };
  };

  const res = await searchGifs({
    q: '',
    category: 'trending',
    limit: 3,
    env: { TENOR_API_KEY: 'tenor_featured_key' },
    fetchImpl: mockFetch
  });

  assert.equal(res.source, 'tenor');
  assert.ok(capturedUrl.startsWith('https://tenor.googleapis.com/v2/featured?'));
  assert.equal(res.gifs[0].preview, 'https://media.tenor.com/feat/full.gif');
});

test('searchGifs queries Giphy v1 and fails over from Tenor errors to Giphy', async () => {
  const seenUrls = [];
  const mockFetch = async (url) => {
    seenUrls.push(url);
    if (url.includes('tenor.googleapis.com')) {
      return { ok: false, status: 503, async json() { return {}; } };
    }
    return {
      ok: true,
      async json() {
        return {
          data: [
            {
              id: 'gph99',
              title: 'Coding Late Night GIF',
              images: {
                downsized: { url: 'https://media.giphy.com/media/gph99/giphy-downsized.gif' },
                fixed_width_small: { url: 'https://media.giphy.com/media/gph99/100w.gif' }
              }
            }
          ]
        };
      }
    };
  };

  const res = await searchGifs({
    q: 'giphy_failover_unique_1',
    category: 'code',
    limit: 5,
    env: {
      TENOR_API_KEY: 'real_tenor_key_failover',
      GIPHY_API_KEY: 'real_giphy_key_failover'
    },
    fetchImpl: mockFetch
  });

  assert.equal(seenUrls.length, 2);
  assert.ok(seenUrls[0].includes('tenor.googleapis.com'));
  assert.ok(seenUrls[1].startsWith('https://api.giphy.com/v1/gifs/search?'));
  assert.equal(res.source, 'giphy');
  assert.equal(res.gifs.length, 1);
  assert.equal(res.gifs[0].id, 'giphy_gph99');
  assert.equal(res.gifs[0].url, 'https://media.giphy.com/media/gph99/giphy-downsized.gif');
  assert.equal(res.gifs[0].preview, 'https://media.giphy.com/media/gph99/100w.gif');
  assert.deepEqual(res.gifs[0].tags, ['coding', 'late', 'night']);
});

test('searchGifs falls back cleanly on timeout, network error, invalid JSON, and empty upstream result', async () => {
  const env = { TENOR_API_KEY: 'real_tenor_key_err_cases' };

  const timeoutRes = await searchGifs({
    q: 'cat',
    limit: 11,
    env,
    fetchImpl: async () => {
      const err = new Error('The operation timed out');
      err.name = 'TimeoutError';
      throw err;
    }
  });
  assert.equal(timeoutRes.source, 'curated');
  assert.ok(timeoutRes.gifs.length > 0);

  const networkRes = await searchGifs({
    q: 'cat',
    limit: 12,
    env,
    fetchImpl: async () => {
      throw new TypeError('fetch failed');
    }
  });
  assert.equal(networkRes.source, 'curated');
  assert.ok(networkRes.gifs.length > 0);

  const badJsonRes = await searchGifs({
    q: 'cat',
    limit: 13,
    env,
    fetchImpl: async () => ({
      ok: true,
      async json() {
        throw new SyntaxError('Unexpected token');
      }
    })
  });
  assert.equal(badJsonRes.source, 'curated');
  assert.ok(badJsonRes.gifs.length > 0);

  const emptyRes = await searchGifs({
    q: 'cat',
    limit: 14,
    env,
    fetchImpl: async () => ({
      ok: true,
      async json() {
        return { results: [] };
      }
    })
  });
  assert.equal(emptyRes.source, 'curated');
  assert.ok(emptyRes.gifs.length > 0);
});

test('searchGifs truncates overly long queries to 80 chars before sending upstream', async () => {
  let capturedUrl = '';
  const mockFetch = async (url) => {
    capturedUrl = url;
    return {
      ok: true,
      async json() {
        return { data: [] };
      }
    };
  };

  await searchGifs({
    q: 'a'.repeat(150),
    limit: 1,
    env: { GIPHY_API_KEY: 'giphy_long_query_key' },
    fetchImpl: mockFetch
  });

  const parsed = new URL(capturedUrl);
  assert.equal(parsed.searchParams.get('q')?.length, 80);
});
