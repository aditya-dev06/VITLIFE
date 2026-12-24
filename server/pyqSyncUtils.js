/**
 * Pure helper utilities for PassVitian / external PYQ synchronization.
 * Ensures consistent examType, academic year, department, semester, MIME type,
 * and ISO-string createdAt normalization across MongoDB and JSON fallback stores.
 */

export const PASSVITIAN_R2_HOST = 'pub-bac2ff937b8440b792b9d68db3a55dee.r2.dev';

/**
 * Normalizes upstream exam/paper type strings into canonical VIT Life values.
 * @param {string} rawPaperType
 * @returns {'CAT-1' | 'CAT-2' | 'TEE' | 'MTE'}
 */
export function normalizeExamType(rawPaperType) {
  const s = String(rawPaperType || '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!s) return 'MTE';
  if (s === 'TEE' || s === 'FAT' || s.includes('TERM END')) return 'TEE';
  if (/^CAT[\s\-_]*1$/.test(s) || s.includes('CAT 1') || s.includes('CAT-1')) return 'CAT-1';
  if (/^CAT[\s\-_]*2$/.test(s) || s.includes('CAT 2') || s.includes('CAT-2')) return 'CAT-2';
  if (s === 'MTE' || s.includes('MID TERM')) return 'MTE';
  return 'MTE';
}

/**
 * Parses an academic year string (e.g. '2026-27' or '2025-26') from an upstream
 * paperName/date string.
 *
 * VIT Bhopal academic calendar:
 *  - August–December (months 8–12): start of YYYY-(YY+1) academic year (e.g. 2026-12-16 -> '2026-27')
 *  - January–July (months 1–7): continuation/TEE of (YYYY-1)-YY academic year (e.g. 2026-07-09 -> '2025-26')
 *
 * @param {string} rawPaperName
 * @param {string} [fallback='2025-26']
 * @returns {string}
 */
export function parseAcademicYear(rawPaperName, fallback = '2025-26') {
  const str = String(rawPaperName || '').trim();
  if (!str) return fallback;

  // Explicit academic year range already present (e.g. 2025-26 or 2026-2027)
  const rangeMatch = str.match(/\b(202\d)\s*[-/]\s*(?:20)?(\d{2})\b/);
  if (rangeMatch) {
    const startYear = parseInt(rangeMatch[1], 10);
    const endTwoDigits = parseInt(rangeMatch[2], 10);
    if (endTwoDigits === (startYear + 1) % 100) {
      return `${startYear}-${String(endTwoDigits).padStart(2, '0')}`;
    }
  }

  // Full ISO-like date: YYYY-MM-DD (or YYYY/MM/DD)
  const dateMatch = str.match(/\b(202\d)[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (dateMatch) {
    const fullYear = parseInt(dateMatch[1], 10);
    const month = parseInt(dateMatch[2], 10);
    if (month >= 8 && month <= 12) {
      return `${fullYear}-${String((fullYear + 1) % 100).padStart(2, '0')}`;
    }
    if (month >= 1 && month <= 7) {
      return `${fullYear - 1}-${String(fullYear % 100).padStart(2, '0')}`;
    }
  }

  // Year-only fallback
  const yearMatch = str.match(/\b(202\d)\b/);
  if (yearMatch) {
    const fullYear = parseInt(yearMatch[1], 10);
    return `${fullYear - 1}-${String(fullYear % 100).padStart(2, '0')}`;
  }

  return fallback;
}

/**
 * Infers the academic department tag from a VIT course code.
 * @param {string} courseCode
 * @returns {string}
 */
export function inferDepartment(courseCode) {
  const code = String(courseCode || '').trim().toUpperCase();
  if (!code) return 'CSE';
  if (code.startsWith('MAT3002') || code.startsWith('MAT2003')) return 'DSA';
  if (code.startsWith('CSE') || code.startsWith('CSD') || code.startsWith('CSA') || code.startsWith('CSG')) return 'CSE';
  if (code.startsWith('ECE')) return 'ECE';
  if (code.startsWith('EEE')) return 'EEE';
  if (code.startsWith('MEE')) return 'MEE';
  if (code.startsWith('CIV')) return 'CIV';
  if (code.startsWith('ASE')) return 'ASE';
  if (code.startsWith('MAT') || code.startsWith('CCA')) return 'AIM';
  const match = code.match(/^[A-Z]+/);
  return match ? match[0] : 'CSE';
}

/**
 * Infers the typical semester number from the first digit of a VIT course code.
 * @param {string} courseCode
 * @returns {number}
 */
export function inferSemester(courseCode) {
  const code = String(courseCode || '').trim().toUpperCase();
  const digitMatch = code.match(/\d/);
  const firstDigit = digitMatch ? parseInt(digitMatch[0], 10) : 1;
  if (firstDigit === 1) return 1;
  if (firstDigit === 2) return 3;
  if (firstDigit === 3) return 5;
  if (firstDigit === 4) return 7;
  return 1;
}

/**
 * Detects a safe MIME type for OCR / Gemini multimodal requests.
 * @param {string} url
 * @param {string|null} contentTypeHeader
 * @returns {string}
 */
export function detectPaperMimeType(url, contentTypeHeader = '') {
  const ct = String(contentTypeHeader || '').split(';')[0].trim().toLowerCase();
  if (ct === 'application/pdf' || ct.startsWith('image/')) {
    return ct;
  }
  const lower = String(url || '').toLowerCase().split('?')[0];
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

/**
 * Ensures createdAt is always stored as a canonical ISO-8601 string so MongoDB
 * `.sort({ createdAt: -1 })` never suffers mixed Date vs String BSON ordering bugs.
 * @param {Date|string|number|null|undefined} value
 * @returns {string}
 */
export function normalizeCreatedAtIso(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return new Date().toISOString();
}

/**
 * Returns true when an environment credential string is a real non-placeholder value
 * (ignores blanks and pulled Vercel `[SENSITIVE]` redaction markers).
 * @param {unknown} value
 * @returns {boolean}
 */
export function hasRealCredential(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return Boolean(trimmed && trimmed !== '[SENSITIVE]' && !/^your[_-]/i.test(trimmed));
}

/**
 * Normalizes a VIT course code by stripping spaces/hyphens/underscores and uppercasing.
 * Supports both classic codes (`CSE2001`) and component-suffixed codes (`BCSE204L`, `BSTS201P`).
 * @param {unknown} rawCode
 * @returns {string}
 */
export function normalizeCourseCode(rawCode) {
  if (typeof rawCode !== 'string') return '';
  return rawCode.trim().toUpperCase().replace(/[\s\-_]+/g, '');
}

const VIT_COURSE_CODE_STRICT_REGEX = /^[A-Z]{2,4}\d{3,4}[A-Z]?$/;
const VIT_COURSE_CODE_TEXT_REGEX = /\b[A-Z]{2,4}[\s\-]?\d{3,4}[A-Z]?\b/i;

/**
 * Checks whether a normalized or raw string is a valid VIT course code.
 * @param {unknown} rawCode
 * @returns {boolean}
 */
export function isValidVitCourseCode(rawCode) {
  const normalized = normalizeCourseCode(rawCode);
  if (!normalized || normalized === 'UNKNOWN') return false;
  return VIT_COURSE_CODE_STRICT_REGEX.test(normalized);
}

/**
 * Deterministic PYQ content validator (immune to prompt injection).
 * Accepts classic and suffixed VIT course codes and avoids false-positive spam rejections
 * when an actual exam paper mentions social platforms or has a messaging-app scan footer.
 *
 * @param {string} extractedText
 * @param {string} courseCode
 * @returns {{ valid: boolean, reason?: string, matchedKeywords?: number, wordCount?: number }}
 */
export function validatePYQContent(extractedText, courseCode) {
  const raw = typeof extractedText === 'string' ? extractedText : '';
  const text = raw.toLowerCase();
  const words = text.split(/\s+/).filter((w) => w.length > 1);
  const wordCount = words.length;

  if (wordCount < 10) {
    return {
      valid: false,
      reason: 'Too little text detected in the document (less than 10 words). Please ensure the exam paper header and questions are clearly visible.'
    };
  }

  const hasCourseCode = VIT_COURSE_CODE_TEXT_REGEX.test(raw);
  const hasValidCourseCode = isValidVitCourseCode(courseCode);

  const examKeywords = [
    'examination', 'exam', 'marks', 'answer', 'question', 'questions',
    'cat-1', 'cat 1', 'cat-i', 'cat-2', 'cat 2', 'cat-ii', 'continuous assessment',
    'mid term', 'mte', 'tee', 'term end', 'semester', 'midterm', 'fat',
    'vit', 'vellore', 'bhopal', 'chennai', 'university', 'institute',
    'slot', 'module', 'time allowed', 'time:', 'max marks', 'total marks', 'duration',
    'instructions', 'attempt', 'compulsory', 'section', 'part a', 'part b', 'part c',
    'roll no', 'registration', 'reg. no', 'course code', 'subject code',
    'internal assessment', 'digital assignment', 'assessment',
    'q.no', 'q1', 'q2', 'q3', 'q4', 'q5', 'unit', 'calculate', 'explain', 'derive', 'define'
  ];
  const matchedKeywords = examKeywords.filter((kw) => text.includes(kw));

  if (!hasCourseCode && !hasValidCourseCode && matchedKeywords.length < 2) {
    return {
      valid: false,
      reason: 'This image does not appear to be a university exam paper. No course code or exam indicators were found.'
    };
  }

  const hardSpamPatterns = ['onlyfans', 'like and share', 'follow me', 'dm me'];
  if (hardSpamPatterns.some((sp) => text.includes(sp))) {
    return { valid: false, reason: 'This content appears to be social media, not an exam paper.' };
  }

  const softSpamPatterns = ['instagram', 'snapchat', 'tiktok', 'selfie', 'whatsapp', 'facebook', 'subscribe'];
  const hasSoftSpam = softSpamPatterns.some((sp) => text.includes(sp));
  if (hasSoftSpam && !hasValidCourseCode && matchedKeywords.length < 2) {
    return { valid: false, reason: 'This content appears to be social media, not an exam paper.' };
  }

  return { valid: true, matchedKeywords: matchedKeywords.length, wordCount };
}
