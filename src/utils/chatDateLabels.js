/**
 * Pure date-divider utilities for VIT Life student chat.
 * Renders WhatsApp-style local-calendar-day separators:
 *   - "Today"
 *   - "Yesterday"
 *   - Weekday name ("Monday", "Thursday", ...) for 2-6 days ago
 *   - "18 Dec" (same year) or "18 Dec 2025" (older years) for 7+ days ago
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const CLOCK_ONLY_REGEX = /^\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?$/i;
const MSG_ID_EPOCH_REGEX = /^msg_(\d{10,14})(?:_|$)/;

const WEEKDAYS = Object.freeze([
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]);

const SHORT_MONTHS = Object.freeze([
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]);

function parseTimestampCandidate(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  if (!trimmed || trimmed === 'Just now' || CLOCK_ONLY_REGEX.test(trimmed)) {
    return null;
  }

  // Handle pure numeric epoch strings
  if (/^\d{10,14}$/.test(trimmed)) {
    const num = Number(trimmed);
    const ms = trimmed.length === 10 ? num * 1000 : num;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Extracts a reliable Date for a chat message without confusing clock-only labels
 * (e.g. "03:59 AM") with real dates. Falls back to `msg_<epochMs>_...` IDs.
 *
 * @param {object | null | undefined} message
 * @returns {Date | null}
 */
export function resolveMessageDate(message) {
  if (!message || typeof message !== 'object') return null;

  const candidates = [
    message.rawTimestamp,
    message.createdAt,
    message.timestamp,
  ];
  for (const candidate of candidates) {
    const parsed = parseTimestampCandidate(candidate);
    if (parsed) return parsed;
  }

  if (typeof message.id === 'string') {
    const match = message.id.match(MSG_ID_EPOCH_REGEX);
    if (match) {
      const raw = Number(match[1]);
      const ms = match[1].length === 10 ? raw * 1000 : raw;
      const d = new Date(ms);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }

  return null;
}

/**
 * Returns a local-timezone calendar day key (`YYYY-MM-DD`).
 *
 * @param {Date | null | undefined} date
 * @returns {string | null}
 */
export function getLocalDayKey(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Formats a WhatsApp-style date divider label relative to `now` in local time.
 * Uses local calendar midnight boundaries to avoid DST off-by-one bugs.
 *
 * @param {Date | null | undefined} date
 * @param {Date} [now]
 * @returns {string | null}
 */
export function formatChatDateDivider(date, now = new Date()) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  const ref = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();

  const todayMidnight = Date.UTC(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const msgMidnight = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((todayMidnight - msgMidnight) / DAY_MS);

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays >= 2 && diffDays <= 6) {
    return WEEKDAYS[date.getDay()];
  }

  const day = date.getDate();
  const month = SHORT_MONTHS[date.getMonth()];
  if (date.getFullYear() === ref.getFullYear()) {
    return `${day} ${month}`;
  }
  return `${day} ${month} ${date.getFullYear()}`;
}
