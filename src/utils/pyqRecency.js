/**
 * Client-side PYQ recency tracker & 3-tier course group sorter.
 * Stores recently opened course codes and searched queries in localStorage
 * under `vitlife_pyq_recent_v1` so the PYQ Hub surfaces relevant papers first.
 */

export const PYQ_RECENCY_KEY = 'vitlife_pyq_recent_v1';
export const PYQ_RECENCY_EVENT = 'vitlife-pyq-recency-updated';

const MAX_CODES = 24;
const MAX_QUERIES = 12;

function getDefaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function notifyUpdated() {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(PYQ_RECENCY_EVENT));
    }
  } catch {
    /* ignore */
  }
}

/**
 * Safely read and normalize recency state.
 * @returns {{ codes: Array<{code: string, ts: number}>, queries: Array<{q: string, ts: number}> }}
 */
export function readPyqRecency(storage = getDefaultStorage()) {
  const empty = { codes: [], queries: [] };
  if (!storage) return empty;
  try {
    const raw = storage.getItem(PYQ_RECENCY_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    const codes = Array.isArray(parsed?.codes)
      ? parsed.codes
          .filter((item) => item && typeof item.code === 'string' && item.code.trim())
          .map((item) => ({ code: item.code.trim().toUpperCase(), ts: Number(item.ts) || 0 }))
          .slice(0, MAX_CODES)
      : [];
    const queries = Array.isArray(parsed?.queries)
      ? parsed.queries
          .filter((item) => item && typeof item.q === 'string' && item.q.trim().length >= 2)
          .map((item) => ({ q: item.q.trim(), ts: Number(item.ts) || 0 }))
          .slice(0, MAX_QUERIES)
      : [];
    return { codes, queries };
  } catch {
    return empty;
  }
}

function writePyqRecency(nextState, storage = getDefaultStorage()) {
  if (!storage) return nextState;
  try {
    storage.setItem(PYQ_RECENCY_KEY, JSON.stringify(nextState));
    notifyUpdated();
  } catch {
    /* ignore quota/privacy errors */
  }
  return nextState;
}

export function recordPyqCourseOpen(courseCode, storage = getDefaultStorage(), now = Date.now()) {
  const code = String(courseCode || '').trim().toUpperCase();
  if (!code) return readPyqRecency(storage);
  const current = readPyqRecency(storage);
  const nextCodes = [{ code, ts: now }, ...current.codes.filter((item) => item.code !== code)].slice(0, MAX_CODES);
  return writePyqRecency({ codes: nextCodes, queries: current.queries }, storage);
}

export function recordPyqSearch(query, storage = getDefaultStorage(), now = Date.now()) {
  const q = String(query || '').trim();
  if (q.length < 2) return readPyqRecency(storage);
  const qLower = q.toLowerCase();
  const current = readPyqRecency(storage);
  const nextQueries = [{ q, ts: now }, ...current.queries.filter((item) => item.q.toLowerCase() !== qLower)].slice(
    0,
    MAX_QUERIES
  );
  return writePyqRecency({ codes: current.codes, queries: nextQueries }, storage);
}

export function clearPyqRecency(storage = getDefaultStorage()) {
  if (storage) {
    try {
      storage.removeItem(PYQ_RECENCY_KEY);
      notifyUpdated();
    } catch {
      /* ignore */
    }
  }
  return { codes: [], queries: [] };
}

export function getRecentCodeSet(recency) {
  const list = Array.isArray(recency?.codes) ? recency.codes : [];
  return new Set(list.map((item) => item.code));
}

/**
 * Return a new sorted array of course groups using 3-tier priority:
 *  Tier 0: recently opened course codes (most recent first)
 *  Tier 1: groups matching recent searched queries (most recent matching query first)
 *  Tier 2: all remaining groups in their original relative order
 */
export function sortCourseGroupsByRecency(groups, recency) {
  if (!Array.isArray(groups) || groups.length <= 1) return Array.isArray(groups) ? [...groups] : [];
  const codes = Array.isArray(recency?.codes) ? recency.codes : [];
  const queries = Array.isArray(recency?.queries) ? recency.queries : [];
  if (codes.length === 0 && queries.length === 0) return [...groups];

  const codeRank = new Map();
  codes.forEach((item, idx) => {
    const key = String(item.code || '').trim().toUpperCase();
    if (key && !codeRank.has(key)) codeRank.set(key, idx);
  });

  const normalizedQueries = queries
    .map((item) => String(item.q || '').trim().toLowerCase())
    .filter((q) => q.length >= 2);

  return groups
    .map((group, originalIndex) => {
      const code = String(group?.courseCode || '').trim().toUpperCase();
      if (codeRank.has(code)) {
        return { group, tier: 0, rank: codeRank.get(code), originalIndex };
      }
      const haystack = `${code} ${group?.courseTitle || ''} ${group?.searchText || ''}`.toLowerCase();
      let queryRank = -1;
      for (let i = 0; i < normalizedQueries.length; i++) {
        if (haystack.includes(normalizedQueries[i])) {
          queryRank = i;
          break;
        }
      }
      if (queryRank !== -1) {
        return { group, tier: 1, rank: queryRank, originalIndex };
      }
      return { group, tier: 2, rank: 0, originalIndex };
    })
    .sort((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier;
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.originalIndex - b.originalIndex;
    })
    .map((entry) => entry.group);
}
