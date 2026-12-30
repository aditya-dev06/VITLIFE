/**
 * Pure deadline urgency parsing, application-pipeline counts, and
 * filtering/sorting utilities for VIT Life's Daily Opportunities Hub.
 */

export const OPP_TRACKER_STORAGE_KEY = 'vitlife_opp_tracker_v1';
export const OPP_STAGES = Object.freeze(['saved', 'applied', 'interview', 'offer']);

const STAGE_PRIORITY = Object.freeze({
  offer: 4,
  interview: 3,
  applied: 2,
  saved: 1,
});

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Parses a deadline string (ISO, readable date, or Rolling/Open) into urgency metadata.
 * @param {unknown} deadlineStr
 * @param {number} [nowMs=Date.now()]
 * @returns {{ urgency: 'rolling' | 'expired' | 'closing' | 'soon' | 'active', daysLeft: number | null, label: string }}
 */
export function parseOpportunityDeadline(deadlineStr, nowMs = Date.now()) {
  const raw = typeof deadlineStr === 'string' ? deadlineStr.trim() : '';
  if (!raw || /^(rolling|open|ongoing|tba|tbd|flexible|anytime|self[- ]paced)$/i.test(raw)) {
    return { urgency: 'rolling', daysLeft: null, label: raw || 'Rolling' };
  }

  const normalized = raw.replace(/(\d+)(st|nd|rd|th)\b/gi, '$1');
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized);
  let targetMs;
  if (ymd) {
    targetMs = new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]), 23, 59, 59, 999).getTime();
  } else {
    targetMs = Date.parse(normalized);
  }

  if (Number.isNaN(targetMs)) {
    return { urgency: 'rolling', daysLeft: null, label: raw };
  }

  const refDate = new Date(nowMs);
  const startOfToday = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate()).getTime();
  const tDate = new Date(targetMs);
  const startOfTarget = new Date(tDate.getFullYear(), tDate.getMonth(), tDate.getDate()).getTime();
  const daysLeft = Math.round((startOfTarget - startOfToday) / DAY_MS);

  if (daysLeft < 0) {
    return { urgency: 'expired', daysLeft, label: 'Expired' };
  }
  if (daysLeft === 0) {
    return { urgency: 'closing', daysLeft: 0, label: 'Due Today' };
  }
  if (daysLeft <= 3) {
    return { urgency: 'closing', daysLeft, label: `Closing in ${daysLeft}d` };
  }
  if (daysLeft <= 10) {
    return { urgency: 'soon', daysLeft, label: `Due in ${daysLeft}d` };
  }
  const displayLabel = /^\d{4}-\d{2}-\d{2}T/.test(raw)
    ? tDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : raw;
  return { urgency: 'active', daysLeft, label: displayLabel };
}

/**
 * Counts tracked opportunities per pipeline stage.
 * If `opportunities` is provided, only IDs present in that list are counted.
 *
 * @param {Record<string, string>} trackerMap
 * @param {Array<{ id: string }>} [opportunities]
 * @returns {{ totalTracked: number, saved: number, applied: number, interview: number, offer: number }}
 */
export function computeTrackerCounts(trackerMap, opportunities) {
  const counts = { totalTracked: 0, saved: 0, applied: 0, interview: 0, offer: 0 };
  if (!trackerMap || typeof trackerMap !== 'object') return counts;

  const validIds = Array.isArray(opportunities)
    ? new Set(opportunities.map((o) => String(o?.id || '')))
    : null;

  for (const [id, stage] of Object.entries(trackerMap)) {
    if (validIds && !validIds.has(id)) continue;
    if (OPP_STAGES.includes(stage)) {
      counts[stage] += 1;
      counts.totalTracked += 1;
    }
  }
  return counts;
}

/**
 * Filters and sorts opportunities across category tabs, pipeline stages, tags, search, and sort modes.
 *
 * @param {Array<object>} opportunities
 * @param {{
 *   tab?: string,
 *   stageFilter?: string,
 *   search?: string,
 *   tagFilter?: string,
 *   sortBy?: 'best_match' | 'ending_soon' | 'tracked_first',
 *   trackerMap?: Record<string, string>,
 *   nowMs?: number
 * }} [options]
 * @returns {Array<object>}
 */
export function filterAndSortOpportunities(opportunities, options = {}) {
  const list = Array.isArray(opportunities) ? opportunities : [];
  const {
    tab = 'all',
    stageFilter = 'all',
    search = '',
    tagFilter = '',
    sortBy = 'best_match',
    trackerMap = {},
    nowMs = Date.now(),
  } = options;

  const q = String(search || '').trim().toLowerCase();
  const tagNorm = String(tagFilter || '').trim().toLowerCase();

  const filtered = list.filter((opp) => {
    if (!opp || typeof opp !== 'object') return false;
    const stage = trackerMap?.[opp.id] || '';
    const typeLower = String(opp.type || '').toLowerCase();
    const tags = Array.isArray(opp.tags) ? opp.tags : [];

    // Tab matching
    if (tab === 'tracked') {
      if (!OPP_STAGES.includes(stage)) return false;
    } else if (tab === 'courses') {
      if (typeLower !== 'course' && typeLower !== 'certificate') return false;
    } else if (tab === 'hackathons') {
      if (typeLower !== 'hackathon') return false;
    } else if (tab === 'internships') {
      if (typeLower !== 'internship') return false;
    }

    // Pipeline stage filter
    if (stageFilter !== 'all' && stage !== stageFilter) return false;

    // Tag filter
    if (tagNorm && !tags.some((t) => String(t || '').toLowerCase().includes(tagNorm))) {
      return false;
    }

    // Search query
    if (q) {
      const hay = `${opp.title || ''} ${opp.organization || ''} ${opp.description || ''} ${tags.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (sortBy === 'tracked_first') {
      const pa = STAGE_PRIORITY[trackerMap?.[a.id]] || 0;
      const pb = STAGE_PRIORITY[trackerMap?.[b.id]] || 0;
      if (pa !== pb) return pb - pa;
      return (Number(b.matchScore) || 0) - (Number(a.matchScore) || 0);
    }

    if (sortBy === 'ending_soon') {
      const da = parseOpportunityDeadline(a.deadline, nowMs);
      const db = parseOpportunityDeadline(b.deadline, nowMs);
      const rank = (d) => {
        if (d.urgency === 'closing' || d.urgency === 'soon' || d.urgency === 'active') return 0;
        if (d.urgency === 'rolling') return 1;
        return 2; // expired last
      };
      const ra = rank(da);
      const rb = rank(db);
      if (ra !== rb) return ra - rb;
      if (ra === 0 && da.daysLeft !== db.daysLeft) {
        return da.daysLeft - db.daysLeft;
      }
      return (Number(b.matchScore) || 0) - (Number(a.matchScore) || 0);
    }

    return (Number(b.matchScore) || 0) - (Number(a.matchScore) || 0);
  });

  return sorted;
}

/**
 * Safely loads the opportunity pipeline tracker map from localStorage.
 * @returns {Record<string, string>}
 */
export function loadOpportunityTracker() {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(OPP_TRACKER_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (OPP_STAGES.includes(v)) clean[k] = v;
    }
    return clean;
  } catch {
    return {};
  }
}

/**
 * Safely persists the opportunity pipeline tracker map to localStorage.
 * @param {Record<string, string>} trackerMap
 */
export function saveOpportunityTracker(trackerMap) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(OPP_TRACKER_STORAGE_KEY, JSON.stringify(trackerMap || {}));
  } catch {
    /* ignore storage quota error */
  }
}
