/**
 * Modular Security & Input Validation Utilities for VIT Life Backend
 *
 * Provides pure, dependency-free primitives for regex injection/ReDoS defense,
 * magic-byte binary inspection, bounded LRU+TTL caching, prototype-pollution-safe
 * validation, strong password enforcement, and exact DM channel authorization.
 */

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const REGEX_SPECIAL_CHARS = /[.*+?^${}()|[\]\\]/g;
const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#^()_+\-=])[A-Za-z\d@$!%*?&#^()_+\-=]{8,128}$/;
const VALID_GRADES = new Set(['S', 'A', 'B', 'C', 'D', 'E', 'F']);
const VALID_DM_POLICIES = new Set(['everyone', 'same_batch', 'none']);

/**
 * Escapes all RegExp metacharacters in untrusted input and caps length
 * to prevent NoSQL regex injection and catastrophic backtracking (ReDoS).
 *
 * @param {unknown} input - Raw string or value to escape
 * @param {number} [maxLen=128] - Maximum allowed character length before escaping
 * @returns {string} Escaped regex-safe string
 */
export function escapeRegExp(input, maxLen = 128) {
  if (input === null || input === undefined) return '';
  const str = String(input).trim().slice(0, maxLen);
  return str.replace(REGEX_SPECIAL_CHARS, '\\$&');
}

/**
 * Checks whether an object key is safe against prototype pollution.
 *
 * @param {unknown} key - Key to inspect
 * @returns {boolean} True when key is a safe plain property name
 */
export function isSafePlainKey(key) {
  return typeof key === 'string' && key.length > 0 && !DANGEROUS_KEYS.has(key);
}

/**
 * Inspects binary magic bytes of an uploaded Buffer to prevent MIME/extension spoofing
 * (e.g., an HTML/SVG script disguised with a .png extension).
 *
 * @param {Buffer|Uint8Array} buffer - Raw uploaded file bytes
 * @param {string[]} [allowedTypes=['jpeg', 'png', 'webp', 'gif']] - Accepted file types
 * @returns {{ valid: boolean, detectedType: string | null }}
 */
export function validateMagicBytes(buffer, allowedTypes = ['jpeg', 'png', 'webp', 'gif']) {
  if (!buffer || typeof buffer.length !== 'number' || buffer.length < 4) {
    return { valid: false, detectedType: null };
  }

  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  let detectedType = null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    detectedType = 'jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  else if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    detectedType = 'png';
  }
  // GIF: GIF87a or GIF89a
  else if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    detectedType = 'gif';
  }
  // WebP: RIFF....WEBP
  else if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    detectedType = 'webp';
  }
  // PDF: %PDF
  else if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46
  ) {
    detectedType = 'pdf';
  }

  return {
    valid: Boolean(detectedType && allowedTypes.includes(detectedType)),
    detectedType
  };
}

/**
 * Creates an O(1) bounded LRU cache with per-entry TTL expiration to prevent
 * unbounded memory growth across long-lived processes.
 *
 * @param {number} [maxSize=1000] - Maximum number of entries retained
 * @param {number} [ttlMs=30000] - Time-to-live per entry in milliseconds (<= 0 disables expiry)
 */
export function createBoundedLruMap(maxSize = 1000, ttlMs = 30000) {
  const limit = Math.max(1, Number(maxSize) || 1000);
  const store = new Map();

  const isExpired = (entry) => ttlMs > 0 && Date.now() - entry.createdAt >= ttlMs;

  return {
    get(key) {
      if (!store.has(key)) return undefined;
      const entry = store.get(key);
      if (isExpired(entry)) {
        store.delete(key);
        return undefined;
      }
      // Refresh recency
      store.delete(key);
      store.set(key, entry);
      return entry.value;
    },

    set(key, value) {
      if (store.has(key)) {
        store.delete(key);
      } else if (store.size >= limit) {
        const oldestKey = store.keys().next().value;
        if (oldestKey !== undefined) {
          store.delete(oldestKey);
        }
      }
      store.set(key, { value, createdAt: Date.now() });
    },

    delete(key) {
      return store.delete(key);
    },

    deleteWhere(predicate) {
      if (typeof predicate !== 'function') return 0;
      let removed = 0;
      for (const [key, entry] of store.entries()) {
        if (predicate(entry.value, key)) {
          store.delete(key);
          removed++;
        }
      }
      return removed;
    },

    clear() {
      store.clear();
    },

    get size() {
      return store.size;
    }
  };
}

/**
 * Validates password complexity: 8-128 characters containing uppercase, lowercase, digit, and special character.
 *
 * @param {unknown} password - Candidate password string
 * @returns {boolean}
 */
export function isStrongPassword(password) {
  if (typeof password !== 'string') return false;
  return STRONG_PASSWORD_REGEX.test(password);
}

/**
 * Strictly authorizes DM participation by matching exact token segments of `dm_<regA>_<regB>`
 * rather than loose substring matching.
 *
 * @param {string} channelId - Target channel ID
 * @param {string[]} identifiers - Valid identifiers for the requesting user
 * @returns {boolean}
 */
export function isExactDmParticipant(channelId, identifiers = []) {
  if (typeof channelId !== 'string') return false;
  const normalized = channelId.trim().toLowerCase();
  if (!normalized.startsWith('dm_')) return false;

  const segments = normalized.slice(3).split('_').filter(Boolean);
  if (segments.length === 0) return false;

  const validSet = new Set(
    (Array.isArray(identifiers) ? identifiers : [])
      .map((id) => (typeof id === 'string' || typeof id === 'number' ? String(id).trim().toLowerCase() : ''))
      .filter(Boolean)
  );

  if (validSet.size === 0) return false;
  return segments.some((seg) => validSet.has(seg));
}

/**
 * Validates and sanitizes updates for `POST /api/user/profile`.
 * Returns a fresh `updates` object without mutating the request body.
 *
 * @param {Record<string, any>} body - Raw HTTP request JSON body
 * @param {string[]} [validMessIds=[]] - Allowed mess identifiers
 * @returns {{ ok: true, updates: Record<string, any> } | { ok: false, error: string }}
 */
export function validateProfilePayload(body, validMessIds = []) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid profile payload.' };
  }

  const updates = {};

  if (body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim()) {
      return { ok: false, error: 'Name cannot be empty.' };
    }
    updates.name = body.name.trim().slice(0, 80);
  }

  if (body.semester !== undefined) {
    const parsedSem = parseInt(body.semester, 10);
    if (Number.isNaN(parsedSem)) {
      return { ok: false, error: 'Invalid semester value.' };
    }
    updates.semester = Math.min(10, Math.max(1, parsedSem));
  }

  if (body.hostelBlock !== undefined) {
    if (typeof body.hostelBlock !== 'string') {
      return { ok: false, error: 'Invalid hostel block format.' };
    }
    updates.hostelBlock = body.hostelBlock.trim().slice(0, 40);
  }

  if (body.defaultMess !== undefined) {
    if (typeof body.defaultMess !== 'string') {
      return { ok: false, error: 'Invalid default mess format.' };
    }
    const cleanMess = body.defaultMess.trim();
    if (cleanMess && validMessIds.length > 0 && !validMessIds.includes(cleanMess)) {
      return { ok: false, error: 'Unknown mess selection.' };
    }
    updates.defaultMess = cleanMess;
  }

  if (body.courses !== undefined) {
    if (!Array.isArray(body.courses)) {
      return { ok: false, error: 'Courses must be an array.' };
    }
    updates.courses = body.courses
      .filter((c) => typeof c === 'string' && c.trim())
      .slice(0, 20)
      .map((c) => c.trim().slice(0, 60));
  }

  if (body.skillsProgress !== undefined) {
    if (typeof body.skillsProgress !== 'object' || Array.isArray(body.skillsProgress) || body.skillsProgress === null) {
      return { ok: false, error: 'Invalid skillsProgress format.' };
    }
    const safeProgress = {};
    let count = 0;
    for (const [k, v] of Object.entries(body.skillsProgress)) {
      if (count >= 100) break;
      if (isSafePlainKey(k) && k.length < 100 && typeof v === 'string') {
        safeProgress[k] = v.slice(0, 50);
        count++;
      }
    }
    updates.skillsProgress = safeProgress;
  }

  if (body.timetable !== undefined) {
    if (!Array.isArray(body.timetable)) {
      return { ok: false, error: 'Timetable must be an array.' };
    }
    updates.timetable = body.timetable
      .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
      .slice(0, 60)
      .map((item) => ({
        slot: String(item.slot || '').trim().toUpperCase().slice(0, 16),
        course: String(item.course || '').trim().slice(0, 80),
        room: String(item.room || '').trim().slice(0, 40),
        ...(item.title ? { title: String(item.title).trim().slice(0, 80) } : {}),
        ...(item.faculty ? { faculty: String(item.faculty).trim().slice(0, 80) } : {})
      }));
  }

  if (body.attendance !== undefined) {
    if (typeof body.attendance !== 'object' || Array.isArray(body.attendance) || body.attendance === null) {
      return { ok: false, error: 'Invalid attendance format.' };
    }
    const safeAttendance = {};
    let count = 0;
    for (const [courseCode, stats] of Object.entries(body.attendance)) {
      if (count >= 25) break;
      if (!isSafePlainKey(courseCode) || !stats || typeof stats !== 'object' || Array.isArray(stats)) continue;
      const total = Math.min(500, Math.max(0, parseInt(stats.total, 10) || 0));
      const rawAttended = Math.min(500, Math.max(0, parseInt(stats.attended, 10) || 0));
      const attended = Math.min(total, rawAttended);
      const target = Math.min(100, Math.max(50, parseInt(stats.target, 10) || 75));
      safeAttendance[courseCode.trim().slice(0, 40)] = {
        attended,
        total,
        target,
        ...(stats.name ? { name: String(stats.name).trim().slice(0, 80) } : {})
      };
      count++;
    }
    updates.attendance = safeAttendance;
  }

  if (body.gpaHistory !== undefined) {
    if (typeof body.gpaHistory !== 'object' || Array.isArray(body.gpaHistory) || body.gpaHistory === null) {
      return { ok: false, error: 'Invalid GPA history format.' };
    }
    const rawCgpa = Number(body.gpaHistory.currentCgpa);
    const rawCredits = Number(body.gpaHistory.completedCredits);
    const rawTarget = Number(body.gpaHistory.targetCgpa);
    const rawCourses = Array.isArray(body.gpaHistory.courses) ? body.gpaHistory.courses : [];

    updates.gpaHistory = {
      currentCgpa: Number.isFinite(rawCgpa) ? Math.min(10, Math.max(0, Number(rawCgpa.toFixed(2)))) : 0,
      completedCredits: Number.isFinite(rawCredits) ? Math.min(300, Math.max(0, Number(rawCredits.toFixed(1)))) : 0,
      targetCgpa: Number.isFinite(rawTarget) ? Math.min(10, Math.max(0, Number(rawTarget.toFixed(2)))) : 9.0,
      courses: rawCourses
        .filter((c) => c && typeof c === 'object' && !Array.isArray(c))
        .slice(0, 20)
        .map((c) => {
          const credits = Number(c.credits);
          const grade = String(c.grade || 'A').trim().toUpperCase();
          return {
            id: String(c.id || '').trim().slice(0, 40) || undefined,
            code: String(c.code || '').trim().slice(0, 40),
            name: String(c.name || '').trim().slice(0, 80),
            credits: Number.isFinite(credits) ? Math.min(10, Math.max(0.5, credits)) : 3,
            grade: VALID_GRADES.has(grade) ? grade : 'A'
          };
        })
    };
  }

  if (body.privacy !== undefined) {
    if (typeof body.privacy !== 'object' || Array.isArray(body.privacy) || body.privacy === null) {
      return { ok: false, error: 'Invalid privacy format.' };
    }
    const dmPolicy = VALID_DM_POLICIES.has(body.privacy.dmPolicy) ? body.privacy.dmPolicy : 'everyone';
    updates.privacy = {
      dmPolicy,
      showOnlineStatus: body.privacy.showOnlineStatus !== false,
      hideMarketplacePhone: Boolean(body.privacy.hideMarketplacePhone)
    };
  }

  if (body.preferences !== undefined) {
    if (typeof body.preferences !== 'object' || Array.isArray(body.preferences) || body.preferences === null) {
      return { ok: false, error: 'Invalid preferences format.' };
    }
    updates.preferences = {
      reducedMotion: Boolean(body.preferences.reducedMotion)
    };
  }

  return { ok: true, updates };
}
