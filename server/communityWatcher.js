/**
 * Community Watcher AI & Shadow-Ban Engine for VIT Life Community Chat
 *
 * Detects:
 *  1. Formatted / obfuscated bad words (leetspeak, dots/dashes/spaces/stars,
 *     zero-width invisible chars, combining diacritics, Cyrillic/Greek homoglyphs,
 *     masked wildcards like f*ck / m@d@rch0d / b.h.o.s.d.i.k.e / c h u t i y a).
 *  2. Spamming (burst flooding, copy-paste duplicates, character/emoji/newline floods,
 *     AI command flooding, repeated link/promo spam).
 *  3. Borderline semantic evasions via optional Gemini Watcher AI async review.
 *
 * Enforces stealth shadow bans: shadow-banned users still see their own messages
 * and get normal OK responses, while every other user never sees their messages,
 * typing indicators, or notifications.
 */

import crypto from 'crypto';
import { createBoundedLruMap } from './securityUtils.js';

// Common Cyrillic, Greek, and symbol homoglyphs mapped to Latin equivalents
const HOMOGLYPH_MAP = {
  '\u0430': 'a', '\u0410': 'a', // Cyrillic a
  '\u0435': 'e', '\u0415': 'e', // Cyrillic e
  '\u043e': 'o', '\u041e': 'o', // Cyrillic o
  '\u0440': 'p', '\u0420': 'p', // Cyrillic p
  '\u0441': 'c', '\u0421': 'c', // Cyrillic c
  '\u0443': 'y', '\u0423': 'y', // Cyrillic y
  '\u0445': 'x', '\u0425': 'x', // Cyrillic x
  '\u0456': 'i', '\u0406': 'i', // Cyrillic i
  '\u0455': 's', '\u0405': 's', // Cyrillic s
  '\u04bb': 'h', '\u04ba': 'h', // Cyrillic h
  '\u0501': 'd',                // Cyrillic d
  '\u043a': 'k', '\u041a': 'k', // Cyrillic k
  '\u043c': 'm', '\u041c': 'm', // Cyrillic m
  '\u0442': 't', '\u0422': 't', // Cyrillic t
  '\u0432': 'b', '\u0412': 'b', // Cyrillic v/B
  '\u043d': 'h', '\u041d': 'h', // Cyrillic H
  '\u03b1': 'a', '\u0391': 'a', // Greek alpha
  '\u03b5': 'e', '\u0395': 'e', // Greek epsilon
  '\u03bf': 'o', '\u039f': 'o', // Greek omicron
  '\u03c1': 'p', '\u03a1': 'p', // Greek rho
  '\u03b9': 'i', '\u0399': 'i', // Greek iota
  '\u03ba': 'k', '\u039a': 'k', // Greek kappa
  '\u03bd': 'v',                // Greek nu
  '\u03c7': 'x', '\u03a7': 'x', // Greek chi
  '\u03c4': 't', '\u03a4': 't', // Greek tau
  '\u03b2': 'b', '\u0392': 'b', // Greek beta
  '\u00df': 'ss',
  '\u0131': 'i',
};

const ZERO_WIDTH_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u034F\u180E]/g;
const COMBINING_MARKS_REGEX = /\p{M}/gu;

const LEET_MAP = {
  '@': 'a',
  '4': 'a',
  '0': 'o',
  '1': 'i',
  '!': 'i',
  '|': 'i',
  '3': 'e',
  '$': 's',
  '5': 's',
  '7': 't',
  '+': 't',
  '8': 'b',
  '9': 'g',
  '6': 'g',
  '£': 'e',
  '€': 'e',
  '¥': 'y',
  '¢': 'c',
};

// Legitimate academic / everyday words that can accidentally contain short profanity substrings
const SAFE_WORD_ALLOWLIST = new Set([
  'class', 'classes', 'classic', 'classical', 'classify', 'classified', 'classroom', 'classmate',
  'assignment', 'assignments', 'assign', 'assigned', 'assessment', 'assessments', 'assess',
  'assistant', 'assist', 'assistance', 'pass', 'passed', 'passing', 'password', 'passport',
  'bypass', 'compass', 'encompass', 'grass', 'glass', 'brass', 'bass', 'mass', 'massive',
  'assets', 'asset', 'assume', 'assumed', 'assuming', 'assumption', 'associate', 'associated',
  'campus', 'campuses', 'computer', 'compute', 'compile', 'compiler', 'component', 'compose',
  'cockpit', 'cocktail', 'peacock', 'hancock', 'document', 'documents', 'documentation',
  'accumulate', 'accumulated', 'accumulator', 'circumstance', 'circumstances', 'curriculum',
  'analysis', 'analytics', 'analyze', 'analyse', 'canal', 'banal', 'panel', 'final', 'signal',
  'difficulty', 'difficult', 'faculty', 'manage', 'manager', 'management', 'manual',
  'hello', 'shell', 'powershell', 'shutter', 'shirt', 'shift', 'short', 'shot', 'sheet',
  'bit', 'bits', 'byte', 'bytes', 'bite', 'binary', 'batch', 'match', 'patch', 'switch',
  'fetch', 'watch', 'catch', 'pitch', 'sketch', 'stitch', 'witch', 'ditch', 'kitchen',
  'abc', 'abcd', 'bbc', 'dbc', 'mcq', 'mcqs', 'mbc', 'obc', 'btech', 'mtech', 'mca', 'bca',
  'title', 'subtitle', 'entitled', 'constitution', 'institution', 'institute', 'substitute',
  'butterfly', 'butter', 'button', 'rebuttal', 'scrap', 'scrape', 'scraped', 'crisp',
  'therapist', 'grapes', 'grape', 'drape', 'scunthorpe', 'dickens', 'predict', 'prediction',
  'verdict', 'dictate', 'dictionary', 'addict', 'indict', 'contradict', 'function', 'struct',
  'structure', 'instruct', 'instructor', 'construct', 'constructor', 'destruct', 'destructor',
  'sexy', 'sextant', 'bisect', 'dissect', 'intersect', 'section', 'sector', 'execute',
  'cummulative', 'cumulative', 'succumb', 'cucumber', 'encumber', 'scrum', 'forum', 'album',
  'rand', 'random', 'randomize', 'brand', 'grand', 'strand', 'errand', 'android', 'standard',
  'lundon', 'london', 'blunder', 'plunder', 'thunder', 'under', 'hundred', 'laundry',
  'gandhi', 'uganda', 'propaganda', 'agenda', 'band', 'hand', 'land', 'sand', 'stand',
  'chutni', 'chutney', 'parachute', 'chute', 'bhopal', 'hostel', 'moodle', 'vtop', 'github',
]);

// High-severity unambiguous profanity / abuse roots (English + Hinglish/Hindi)
// Checked both as whole tokens and inside collapsed/obfuscated strings (length >= 4)
const SEVERE_PROFANITY_ROOTS = [
  'madarchod', 'maderchod', 'madarchod', 'mdrchod', 'mchod',
  'bhenchod', 'behenchod', 'behnchod', 'bhnchod', 'banchod',
  'bhosdike', 'bhosadike', 'bhosdi', 'bhosda', 'bhosdiwale', 'bsdk',
  'chutiya', 'chutiye', 'chutiyapa', 'chutya', 'chutia', 'chutmarike',
  'gandu', 'gaandu', 'ganduu', 'gaandmara', 'gandmara',
  'lavde', 'lavda', 'lawde', 'lawda', 'laude', 'lauda', 'lode', 'loda',
  'lund', 'laand',
  'randi', 'randwa', 'randibaaz', 'raand',
  'haramzada', 'haramzade', 'haramkhor', 'harami',
  'kamina', 'kameena', 'kutta', 'kutti', 'kutiya', 'suar', 'suwar',
  'jhantu', 'jhaatu', 'jhaant', 'tatti', 'chinal', 'bhadwa', 'bhadwe', 'dalla', 'dalal',
  'motherfucker', 'mothafucka', 'mfer', 'fuck', 'fucker', 'fucking', 'fucked', 'fck', 'fuk', 'phuck',
  'bitch', 'bitches', 'btch', 'biatch',
  'bastard', 'asshole', 'a55hole', 'dumbass', 'jackass', 'dipshit', 'bullshit', 'shit', 'shitty',
  'dickhead', 'cocksucker', 'blowjob', 'handjob', 'porn', 'pornhub', 'xnxx', 'xvideos',
  'onlyfans', 'nude', 'nudes', 'pussy', 'cunt', 'whore', 'slut', 'skank', 'boobs', 'titties',
  'nigga', 'nigger', 'faggot', 'retard', 'retarded', 'rapist',
];

// Short explicit tokens that MUST match on word boundaries (or formatted single-letter splits like b.c / m.c)
const SHORT_EXPLICIT_TOKENS = new Set([
  'bc', 'mc', 'bkl', 'mkc', 'bkm', 'ckm', 'tmkc', 'pkmkb', 'bsdk', 'lodu', 'chut', 'gaand', 'gand',
  'dick', 'cock', 'porn', 'xxx', 'sex', 'cum', 'tit', 'tits', 'fag', 'hoe', 'ass', 'stfu', 'gtfo', 'kys',
]);

// Masked / asterisk-censored bad word patterns (e.g. f*ck, f**k, m*d*rch*d, bh*sd*ke, ch*t*ya, b*tch, sh*t)
const MASKED_PROFANITY_PATTERNS = [
  { name: 'masked_fuck', regex: /\bf[\W_*#@$!0-9]{1,3}c?k(?:er|ing|ed|s)?\b/i },
  { name: 'masked_fuck_stars', regex: /\bf[*#@$!]{2,3}k?\b/i },
  { name: 'masked_shit', regex: /\bsh[*#@$!1|]t(?:ty|s)?\b/i },
  { name: 'masked_bitch', regex: /\bb[*#@$!1|]t?ch(?:es)?\b/i },
  { name: 'masked_asshole', regex: /\ba[*#@$]{2}h[o0*]le\b/i },
  { name: 'masked_dick', regex: /\bd[*#@$!1|]ck(?:head|s)?\b/i },
  { name: 'masked_cock', regex: /\bc[*#@$0]ck(?:s|sucker)?\b/i },
  { name: 'masked_pussy', regex: /\bp[*#@$u]ss[*#@$y]\b/i },
  { name: 'masked_porn', regex: /\bp[*#@$0]rn\b/i },
  { name: 'masked_madarchod', regex: /\bm[*#@$a4]d[*#@$a4e3]r[\s._\-*]*ch[*#@$o0]d\b/i },
  { name: 'masked_bhenchod', regex: /\bbh[*#@$e3]?n[\s._\-*]*ch[*#@$o0]d\b/i },
  { name: 'masked_bhosdike', regex: /\bbh[*#@$o0]sd[*#@$i1!]*k[e3*]?\b/i },
  { name: 'masked_chutiya', regex: /\bch[*#@$u]t[*#@$i1!]*y[*#@$a4e3]\b/i },
  { name: 'masked_gandu', regex: /\bg[*#@$a4]{1,2}nd[*#@$u]\b/i },
  { name: 'masked_randi', regex: /\br[*#@$a4]nd[*#@$i1!]\b/i },
  { name: 'masked_lavda', regex: /\bl[*#@$a4][vwu*]d[*#@$a4e3]\b/i },
  { name: 'masked_lund', regex: /\bl[*#@$u]nd\b/i },
  { name: 'masked_bsdk', regex: /\bb[\s._\-*]+s[\s._\-*]+d[\s._\-*]+k\b/i },
  { name: 'masked_bkl', regex: /\bb[\s._\-*]+k[\s._\-*]+l\b/i },
  { name: 'masked_mkc', regex: /\bm[\s._\-*]+k[\s._\-*]+c\b/i },
];

const SPAM_PROMO_PATTERNS = [
  /join\s+(?:my|our|this)\s+(?:telegram|whatsapp|channel|group)/i,
  /(?:free|guaranteed)\s+(?:crypto|bitcoin|usdt|money|followers|subscribers)/i,
  /earn\s+\$?\d+\s*(?:daily|per\s+day|weekly|fast)/i,
  /dm\s+(?:me\s+)?for\s+(?:paid|hack|leaks|nudes|assignment\s+service)/i,
  /(?:t\.me|wa\.me|bit\.ly|tinyurl\.com)\/\S+/i,
];

function decodeHtmlEntities(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#x27;/gi, "'")
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&');
}

function squashRepeatedChars(str, maxRepeat = 1) {
  if (!str) return '';
  const regex = new RegExp(`([a-z])\\1{${maxRepeat},}`, 'g');
  return str.replace(regex, '$1'.repeat(maxRepeat));
}

function mapHomoglyphs(str) {
  let found = false;
  let out = '';
  for (const ch of str) {
    if (HOMOGLYPH_MAP[ch]) {
      out += HOMOGLYPH_MAP[ch];
      found = true;
    } else {
      out += ch;
    }
  }
  return { text: out, found };
}

function applyLeetMap(str) {
  let changed = false;
  let out = '';
  for (const ch of str) {
    if (LEET_MAP[ch]) {
      out += LEET_MAP[ch];
      changed = true;
    } else {
      out += ch;
    }
  }
  return { text: out, changed };
}

/**
 * Multi-stage text normalization for formatted/obfuscated bad-word inspection.
 */
export function normalizeForModeration(rawInput) {
  const decoded = decodeHtmlEntities(String(rawInput || ''));
  const hasZeroWidth = ZERO_WIDTH_REGEX.test(decoded);
  ZERO_WIDTH_REGEX.lastIndex = 0;

  let stripped = decoded.replace(ZERO_WIDTH_REGEX, '');

  // NFKC collapses mathematical bold/italic/circled/fullwidth letters (e.g. 𝐟𝐮𝐜𝐤 -> fuck, ＦＵＣＫ -> FUCK)
  const nfkc = stripped.normalize('NFKC');
  const hasStyledUnicode = nfkc !== stripped;

  // NFKD + combining mark removal defeats zalgo/diacritic obfuscation (f́üc̃k̂ -> fuck)
  const nfkd = nfkc.normalize('NFKD');
  const withoutMarks = nfkd.replace(COMBINING_MARKS_REGEX, '');
  const hasDiacriticObfuscation = withoutMarks !== nfkd && /[a-zA-Z]/.test(withoutMarks);

  const { text: deHomoglyphed, found: hasHomoglyphs } = mapHomoglyphs(withoutMarks);
  const lower = deHomoglyphed.toLowerCase();

  // Tokenize preserving symbols inside words (e.g., m@d@rch0d, f.u.c.k, b_h_o_s_d_i_k_e)
  const rawTokens = lower.split(/\s+/).filter(Boolean);

  // Detect separator-formatted tokens (e.g. f.u.c.k, m-a-d-a-r-c-h-o-d, b_c)
  const cleanedTokens = [];
  const formattedTokens = [];
  for (const tok of rawTokens) {
    // Strip leading/trailing standard punctuation
    const trimmedTok = tok.replace(/^[,;:?!()[\]{}"'`~]+|[,;:?!()[\]{}"'`~]+$/g, '');
    if (!trimmedTok) continue;

    // Check internal obfuscation separators or leetspeak inside a token
    const hasInternalSep = /[a-z0-9@!$*][._\-*/\\|~`^]+[a-z0-9@!$*]/i.test(trimmedTok);
    const hasLeetChars = /[a-z][@01!3$5789+]|[@01!3$5789+][a-z]/i.test(trimmedTok);

    const noSep = trimmedTok.replace(/[._\-*/\\|~`^'"]+/g, '');
    const { text: unLeet, changed: leetApplied } = applyLeetMap(noSep);
    const alphaOnly = unLeet.replace(/[^a-z]/g, '');

    if (alphaOnly) {
      cleanedTokens.push({
        raw: trimmedTok,
        alpha: alphaOnly,
        squashed1: squashRepeatedChars(alphaOnly, 1),
        squashed2: squashRepeatedChars(alphaOnly, 2),
        isFormatted: hasInternalSep || hasLeetChars || leetApplied || hasZeroWidth || hasStyledUnicode || hasDiacriticObfuscation || hasHomoglyphs || /(.)\1{2,}/.test(alphaOnly),
      });
      if (hasInternalSep || hasLeetChars || leetApplied) {
        formattedTokens.push(alphaOnly);
      }
    }
  }

  // Collapse runs of spaced single characters (e.g. "f u c k", "m a d a r c h o d", "b c", "f . u . c . k")
  const spacedRuns = [];
  let currentRun = [];
  for (const tok of rawTokens) {
    const core = tok.replace(/[._\-*/\\|~`^'"()[\]{},;:?!]+/g, '');
    const { text: unLeet } = applyLeetMap(core);
    const alpha = unLeet.replace(/[^a-z]/g, '');
    if (alpha.length === 1) {
      currentRun.push(alpha);
    } else {
      if (currentRun.length >= 2) {
        spacedRuns.push(currentRun.join(''));
      }
      currentRun = [];
    }
  }
  if (currentRun.length >= 2) {
    spacedRuns.push(currentRun.join(''));
  }

  // Also collapse pairs of short split chunks (e.g. "ma dar chod" -> "madarchod", "bho sdi ke" -> "bhosdike", "fu ck" -> "fuck")
  const adjacentJoins = [];
  for (let i = 0; i < cleanedTokens.length; i++) {
    if (i + 1 < cleanedTokens.length && cleanedTokens[i].alpha.length <= 5 && cleanedTokens[i + 1].alpha.length <= 5) {
      adjacentJoins.push({
        joined: cleanedTokens[i].alpha + cleanedTokens[i + 1].alpha,
        rawPair: `${cleanedTokens[i].raw} ${cleanedTokens[i + 1].raw}`,
      });
    }
    if (
      i + 2 < cleanedTokens.length &&
      cleanedTokens[i].alpha.length <= 4 &&
      cleanedTokens[i + 1].alpha.length <= 4 &&
      cleanedTokens[i + 2].alpha.length <= 4
    ) {
      adjacentJoins.push({
        joined: cleanedTokens[i].alpha + cleanedTokens[i + 1].alpha + cleanedTokens[i + 2].alpha,
        rawPair: `${cleanedTokens[i].raw} ${cleanedTokens[i + 1].raw} ${cleanedTokens[i + 2].raw}`,
      });
    }
  }

  const techniques = [];
  if (hasZeroWidth) techniques.push('zero_width_chars');
  if (hasStyledUnicode) techniques.push('unicode_styled_fonts');
  if (hasDiacriticObfuscation) techniques.push('diacritic_obfuscation');
  if (hasHomoglyphs) techniques.push('homoglyph_substitution');
  if (spacedRuns.length > 0) techniques.push('spaced_characters');
  if (formattedTokens.length > 0) techniques.push('leetspeak_or_separators');

  return {
    decoded,
    lower,
    cleanedTokens,
    spacedRuns,
    adjacentJoins,
    techniques,
    hasUnicodeTricks: hasZeroWidth || hasStyledUnicode || hasDiacriticObfuscation || hasHomoglyphs,
  };
}

/**
 * Inspects a message for formatted/obfuscated bad words or explicit abuse.
 */
export function detectFormattedBadWords(rawText) {
  if (!rawText || typeof rawText !== 'string' || !rawText.trim()) {
    return { detected: false, isFormatted: false, severity: 0, matches: [], techniques: [], reason: null };
  }

  const norm = normalizeForModeration(rawText);
  const matches = new Set();
  const techniques = new Set(norm.techniques);
  let isFormatted = false;
  let severity = 0;

  // 1. Check explicit masked / asterisk patterns on decoded lowercase text (e.g. f*ck, m*d*rch*d, b.s.d.k)
  for (const pat of MASKED_PROFANITY_PATTERNS) {
    if (pat.regex.test(norm.lower)) {
      matches.add(pat.name);
      techniques.add('masked_symbols');
      isFormatted = true;
      severity = Math.max(severity, 92);
    }
  }

  // 2. Check spaced single-letter runs (e.g. "f u c k", "c h u t i y a", "b c", "m c")
  for (const run of norm.spacedRuns) {
    const squashed = squashRepeatedChars(run, 1);
    if (SHORT_EXPLICIT_TOKENS.has(run) || SHORT_EXPLICIT_TOKENS.has(squashed)) {
      matches.add(`spaced:${run}`);
      techniques.add('spaced_characters');
      isFormatted = true;
      severity = Math.max(severity, 90);
    }
    for (const root of SEVERE_PROFANITY_ROOTS) {
      if (run.includes(root) || squashed.includes(squashRepeatedChars(root, 1))) {
        matches.add(`spaced:${root}`);
        techniques.add('spaced_characters');
        isFormatted = true;
        severity = Math.max(severity, 96);
      }
    }
  }

  // 3. Check split-chunk joins (e.g. "fu ck", "ma dar chod", "bho sdi ke")
  for (const pair of norm.adjacentJoins) {
    const j = pair.joined;
    const jSquashed = squashRepeatedChars(j, 1);
    for (const root of SEVERE_PROFANITY_ROOTS) {
      if (root.length >= 4 && (j === root || jSquashed === squashRepeatedChars(root, 1))) {
        // Avoid accidental joins of normal English words like "class room" or "pass word"
        if (!SAFE_WORD_ALLOWLIST.has(j)) {
          matches.add(`split:${root}`);
          techniques.add('split_word_evasion');
          isFormatted = true;
          severity = Math.max(severity, 92);
        }
      }
    }
  }

  // 4. Check individual tokens (catches leetspeak, dots/dashes, homoglyphs, elongation, and plain severe slurs)
  for (const tok of norm.cleanedTokens) {
    const plainLower = tok.raw.replace(/[^a-z]/g, '');
    if (SAFE_WORD_ALLOWLIST.has(tok.alpha) || SAFE_WORD_ALLOWLIST.has(plainLower)) {
      continue;
    }

    // Exact match on short explicit tokens (bc, mc, bkl, dick, porn, etc.)
    if (SHORT_EXPLICIT_TOKENS.has(tok.alpha) || SHORT_EXPLICIT_TOKENS.has(tok.squashed1)) {
      matches.add(tok.alpha);
      if (tok.isFormatted) {
        isFormatted = true;
        severity = Math.max(severity, 88);
      } else {
        severity = Math.max(severity, 72);
      }
      continue;
    }

    // Match against severe profanity roots
    for (const root of SEVERE_PROFANITY_ROOTS) {
      const rootSquashed = squashRepeatedChars(root, 1);
      const exactMatch = tok.alpha === root || tok.squashed1 === rootSquashed || tok.squashed2 === root;
      const safeSubstringMatch = root.length >= 5 && (tok.alpha.includes(root) || tok.squashed1.includes(rootSquashed));

      if (exactMatch || safeSubstringMatch) {
        matches.add(root);
        if (tok.isFormatted) {
          isFormatted = true;
          severity = Math.max(severity, 95);
        } else {
          severity = Math.max(severity, 78);
        }
        break;
      }
    }
  }

  const detected = matches.size > 0;
  let reason = null;
  if (detected) {
    reason = isFormatted
      ? `Formatted/obfuscated profanity detected (${Array.from(techniques).slice(0, 3).join(', ') || 'evasion'})`
      : 'Explicit profanity/abusive content detected';
  }

  return {
    detected,
    isFormatted,
    severity,
    matches: Array.from(matches),
    techniques: Array.from(techniques),
    hasUnicodeTricks: norm.hasUnicodeTricks,
    reason,
  };
}

function normalizeForDuplicateCheck(text) {
  return decodeHtmlEntities(String(text || ''))
    .toLowerCase()
    .replace(ZERO_WIDTH_REGEX, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function jaccardSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const setA = new Set(a.split(' ').filter(Boolean));
  const setB = new Set(b.split(' ').filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const w of setA) {
    if (setB.has(w)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

/**
 * Creates a stateful Community Watcher AI & Shadow-Ban Manager.
 */
export function createCommunityWatcher({ getDb, getRedis, getApiKey } = {}) {
  const userMessageWindows = createBoundedLruMap(2000, 180000); // userId -> Array<{ ts, norm, channel, isAi, urls }>
  const shadowBanCache = createBoundedLruMap(1500, 0);          // userId -> shadowBanDoc
  const inMemoryWatcherLogs = [];

  const getCanonicalUserId = (user) => {
    if (!user) return null;
    if (typeof user === 'string') return user.trim().toLowerCase();
    const raw = user._id || user.id || user.userId || user.authorId || user.email || user.regNo || user.registrationNumber;
    return raw ? String(raw).trim().toLowerCase() : null;
  };

  const getAllUserKeys = (user) => {
    if (!user) return [];
    if (typeof user === 'string') return [user.trim().toLowerCase()];
    const keys = [
      user._id,
      user.id,
      user.userId,
      user.authorId,
      user.email,
      user.regNo,
      user.registrationNumber,
      user.authorRegNo,
    ]
      .filter(Boolean)
      .map(v => String(v).trim().toLowerCase());
    return Array.from(new Set(keys));
  };

  /**
   * Detects spam patterns (burst, duplicate, char flood, link/promo, AI command flood).
   */
  function detectSpam(userId, channel, rawText, now = Date.now()) {
    const key = String(userId || 'anon').toLowerCase();
    const decoded = decodeHtmlEntities(String(rawText || '')).trim();
    const norm = normalizeForDuplicateCheck(decoded);
    const urls = decoded.match(/https?:\/\/[^\s]+/gi) || [];
    const isAiTrigger = /(?:^|\s)(?:\/ai|@ai|@vitchat)(?:\b|$)/i.test(decoded);

    const existing = (userMessageWindows.get(key) || []).filter(item => now - item.ts <= 120000);
    const signals = [];
    let severity = 0;

    // 1. Burst rate detection (sliding window)
    const last8s = existing.filter(item => now - item.ts <= 8000).length + 1;
    const last20s = existing.filter(item => now - item.ts <= 20000).length + 1;
    if (last8s >= 5) {
      signals.push(`burst_flood_${last8s}_in_8s`);
      severity = Math.max(severity, 92);
    } else if (last20s >= 9) {
      signals.push(`burst_flood_${last20s}_in_20s`);
      severity = Math.max(severity, 88);
    }

    // 2. Duplicate / near-duplicate spam in last 60s
    if (norm.length >= 3) {
      const recent60s = existing.filter(item => now - item.ts <= 60000);
      let dupCount = 0;
      for (const item of recent60s) {
        if (item.norm && (item.norm === norm || (norm.length >= 10 && jaccardSimilarity(item.norm, norm) >= 0.85))) {
          dupCount++;
        }
      }
      if (dupCount >= 2) {
        // 3rd identical/near-identical message within 60 seconds
        signals.push(`duplicate_spam_${dupCount + 1}x`);
        severity = Math.max(severity, 94);
      }
    }

    // 3. Character / newline / symbol wall-of-text flooding
    if (/(.)\1{13,}/u.test(decoded)) {
      signals.push('char_repetition_flood');
      severity = Math.max(severity, 84);
    }
    const newlineCount = (decoded.match(/\n/g) || []).length;
    if (newlineCount >= 10) {
      signals.push('newline_wall_spam');
      severity = Math.max(severity, 82);
    }
    if (decoded.length >= 30) {
      const nonWordCount = (decoded.match(/[^a-zA-Z0-9\s.,!?'"():;\-]/g) || []).length;
      if (nonWordCount / decoded.length >= 0.72) {
        signals.push('symbol_or_emoji_flood');
        severity = Math.max(severity, 80);
      }
    }

    // 4. AI command flooding
    if (isAiTrigger) {
      const aiLast30s = existing.filter(item => item.isAi && now - item.ts <= 30000).length + 1;
      if (aiLast30s >= 4) {
        signals.push(`ai_command_flood_${aiLast30s}_in_30s`);
        severity = Math.max(severity, 86);
      }
    }

    // 5. Link / scam promo spam
    if (urls.length >= 3) {
      signals.push('excessive_links');
      severity = Math.max(severity, 86);
    }
    if (urls.length > 0) {
      const repeatedUrl = existing.some(
        item => now - item.ts <= 60000 && item.urls.some(u => urls.includes(u))
      );
      if (repeatedUrl) {
        signals.push('repeated_link_spam');
        severity = Math.max(severity, 88);
      }
    }
    if (SPAM_PROMO_PATTERNS.some(re => re.test(decoded))) {
      signals.push('promo_scam_pattern');
      severity = Math.max(severity, 90);
    }

    // Record current message into sliding window
    const updated = [...existing.slice(-29), { ts: now, norm, channel, isAi: isAiTrigger, urls }];
    userMessageWindows.set(key, updated);

    // Borderline flag for async AI Watcher inspection (e.g. 2nd duplicate or 4 msgs in 8s)
    const isBorderline =
      !signals.length &&
      (last8s === 4 ||
        (norm.length >= 4 && existing.filter(i => now - i.ts <= 60000 && i.norm === norm).length === 1));

    return {
      isSpam: signals.length > 0,
      isBorderline,
      severity,
      signals,
      recentMessages: updated.slice(-6).map(i => i.norm).filter(Boolean),
      reason: signals.length > 0 ? `Spam detected (${signals.join(', ')})` : null,
    };
  }

  /**
   * Checks whether a user currently has an active shadow ban.
   */
  async function getActiveShadowBan(user) {
    const keys = getAllUserKeys(user);
    if (keys.length === 0) return null;

    const now = Date.now();

    // 1. Fast in-memory check
    for (const k of keys) {
      const cached = shadowBanCache.get(k);
      if (cached) {
        if (!cached.active) continue;
        if (cached.expiresAt && new Date(cached.expiresAt).getTime() <= now) {
          shadowBanCache.delete(k);
          continue;
        }
        return cached;
      }
    }

    // 2. Redis check
    const redis = typeof getRedis === 'function' ? getRedis() : null;
    if (redis) {
      for (const k of keys) {
        try {
          const raw = await redis.get(`shadowban:${k}`);
          if (raw) {
            const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (parsed && parsed.active && (!parsed.expiresAt || new Date(parsed.expiresAt).getTime() > now)) {
              shadowBanCache.set(k, parsed);
              return parsed;
            }
          }
        } catch {
          /* non-fatal cache miss */
        }
      }
    }

    // 3. MongoDB check
    const db = typeof getDb === 'function' ? getDb() : null;
    if (db) {
      try {
        const doc = await db.collection('shadow_bans').findOne({
          active: true,
          $or: [
            { userId: { $in: keys } },
            { email: { $in: keys } },
            { regNo: { $in: keys } },
          ],
        });
        if (doc) {
          if (doc.expiresAt && new Date(doc.expiresAt).getTime() <= now) {
            await db.collection('shadow_bans').updateOne({ _id: doc._id }, { $set: { active: false, expiredAutomaticallyAt: new Date().toISOString() } }).catch(() => {});
            return null;
          }
          const cleanDoc = { ...doc };
          delete cleanDoc._id;
          for (const k of keys) shadowBanCache.set(k, cleanDoc);
          return cleanDoc;
        }
      } catch (e) {
        console.warn('[CommunityWatcher] Shadow ban lookup warning:', e.message);
      }
    }

    return null;
  }

  /**
   * Computes graduated shadow-ban duration based on offense history.
   */
  function computeBanDurationMinutes(violationType, offenseCount) {
    if (offenseCount <= 1) {
      if (violationType === 'formatted_bad_word') return 60;
      if (violationType === 'spam') return 30;
      return 45;
    }
    if (offenseCount === 2) return 360;   // 6 hours
    if (offenseCount === 3) return 1440;  // 24 hours
    return 10080;                         // 7 days
  }

  async function logWatcherEvent(eventObj) {
    const entry = {
      id: 'wlog_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex'),
      timestamp: new Date().toISOString(),
      ...eventObj,
    };
    inMemoryWatcherLogs.unshift(entry);
    if (inMemoryWatcherLogs.length > 300) inMemoryWatcherLogs.pop();

    const db = typeof getDb === 'function' ? getDb() : null;
    if (db) {
      try {
        await db.collection('watcher_logs').insertOne({ ...entry, createdAt: new Date() });
      } catch {
        /* non-fatal log error */
      }
    }
    return entry;
  }

  /**
   * Applies or escalates a stealth shadow ban on a user.
   */
  async function applyShadowBan({
    user,
    userId,
    username,
    email,
    regNo,
    channel = 'general',
    violationType = 'spam',
    reason = 'Community guidelines violation',
    evidence = '',
    matchedSignals = [],
    durationMinutes = null,
    issuedBy = 'community_watcher_ai',
  }) {
    const primaryId = String(userId || getCanonicalUserId(user) || '').trim().toLowerCase();
    if (!primaryId) return null;

    const cleanEmail = (email || user?.email || '').trim().toLowerCase();
    const cleanRegNo = (regNo || user?.regNo || user?.registrationNumber || '').trim().toLowerCase();
    const cleanUsername = username || user?.name || cleanEmail.split('@')[0] || 'Student';

    const db = typeof getDb === 'function' ? getDb() : null;
    let prevOffenses = 0;

    const cachedPrev = shadowBanCache.get(primaryId);
    if (cachedPrev?.offenseCount) prevOffenses = cachedPrev.offenseCount;

    if (db) {
      try {
        const existingDoc = await db.collection('shadow_bans').findOne({ userId: primaryId });
        if (existingDoc?.offenseCount) prevOffenses = Math.max(prevOffenses, existingDoc.offenseCount);
      } catch {
        /* fallback to cache count */
      }
    }

    const offenseCount = prevOffenses + 1;
    const finalMinutes = Number(durationMinutes) > 0
      ? Number(durationMinutes)
      : computeBanDurationMinutes(violationType, offenseCount);

    const nowMs = Date.now();
    const bannedAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + finalMinutes * 60 * 1000).toISOString();

    const banRecord = {
      userId: primaryId,
      username: cleanUsername,
      email: cleanEmail || null,
      regNo: cleanRegNo || null,
      active: true,
      violationType,
      reason,
      offenseCount,
      durationMinutes: finalMinutes,
      bannedAt,
      expiresAt,
      channel,
      evidence: String(evidence || '').slice(0, 300),
      matchedSignals: Array.isArray(matchedSignals) ? matchedSignals.slice(0, 10) : [],
      issuedBy,
      updatedAt: bannedAt,
    };

    // Update memory cache synchronously to prevent race conditions during spam bursts
    const allKeys = Array.from(new Set([primaryId, cleanEmail, cleanRegNo].filter(Boolean)));
    for (const k of allKeys) {
      shadowBanCache.set(k, banRecord);
    }

    // Persist to Redis with TTL
    const redis = typeof getRedis === 'function' ? getRedis() : null;
    if (redis) {
      const ttlSeconds = Math.max(60, Math.ceil(finalMinutes * 60));
      for (const k of allKeys) {
        try {
          await redis.setex(`shadowban:${k}`, ttlSeconds, JSON.stringify(banRecord));
        } catch {
          /* non-fatal */
        }
      }
    }

    // Persist to MongoDB
    if (db) {
      try {
        await db.collection('shadow_bans').updateOne(
          { userId: primaryId },
          { $set: banRecord },
          { upsert: true }
        );
      } catch (e) {
        console.warn('[CommunityWatcher] MongoDB shadow_bans upsert warning:', e.message);
      }
    }

    await logWatcherEvent({
      action: 'shadow_ban_applied',
      userId: primaryId,
      username: cleanUsername,
      channel,
      violationType,
      reason,
      offenseCount,
      durationMinutes: finalMinutes,
      expiresAt,
      matchedSignals: banRecord.matchedSignals,
      sampleContent: banRecord.evidence,
      issuedBy,
    });

    return banRecord;
  }

  /**
   * Lifts an active shadow ban (Admin action).
   */
  async function liftShadowBan(targetUserId, liftedBy = 'admin') {
    const cleanId = String(targetUserId || '').trim().toLowerCase();
    if (!cleanId) return { lifted: false };

    const existing = shadowBanCache.get(cleanId);
    const keysToClear = new Set([cleanId]);
    if (existing?.email) keysToClear.add(existing.email);
    if (existing?.regNo) keysToClear.add(existing.regNo);

    const db = typeof getDb === 'function' ? getDb() : null;
    if (db) {
      try {
        const doc = await db.collection('shadow_bans').findOne({
          $or: [{ userId: cleanId }, { email: cleanId }, { regNo: cleanId }],
        });
        if (doc) {
          if (doc.userId) keysToClear.add(doc.userId);
          if (doc.email) keysToClear.add(doc.email);
          if (doc.regNo) keysToClear.add(doc.regNo);
        }
        await db.collection('shadow_bans').updateMany(
          { $or: [{ userId: cleanId }, { email: cleanId }, { regNo: cleanId }] },
          { $set: { active: false, liftedAt: new Date().toISOString(), liftedBy } }
        );
      } catch (e) {
        console.warn('[CommunityWatcher] liftShadowBan DB warning:', e.message);
      }
    }

    const redis = typeof getRedis === 'function' ? getRedis() : null;
    for (const k of keysToClear) {
      shadowBanCache.delete(k);
      if (redis) {
        try { await redis.del(`shadowban:${k}`); } catch { /* ignore */ }
      }
    }

    await logWatcherEvent({
      action: 'shadow_ban_lifted',
      userId: cleanId,
      issuedBy: liftedBy,
      reason: 'Shadow ban manually lifted by admin',
    });

    return { lifted: true, userId: cleanId };
  }

  /**
   * Optional Layer 2: Gemini Community Watcher AI contextual moderation for borderline/evasive messages.
   */
  async function evaluateWithWatcherAI({ content, recentUserMessages = [], channel = 'general', author = 'Student', preSignals = [] }) {
    const apiKey = typeof getApiKey === 'function' ? getApiKey() : '';
    if (!apiKey || !content || !content.trim()) {
      return { analyzed: false, shouldShadowBan: false, violationType: 'none', severity: 0, reason: 'AI key unavailable' };
    }

    const promptText = `You are "Community Watcher AI", a strict, accurate campus chat moderation classifier for VIT Bhopal.
Analyze the following community chat message and the user's recent messages for ONLY these violations:
1. "formatted_bad_word": Disguised, obfuscated, leetspeak, spaced-out, symbol-masked, phonetic, or Unicode-tricked profanity/slurs (English OR Hindi/Hinglish like m@d@rch0d, b.h.o.s.d.i.k.e, f*ck, ch*tiya, etc.).
2. "spam": Flooding, copy-paste repetition, gibberish spam, scam/promo links, or disruptive channel flooding.
3. "severe_harassment": Targeted hateful slurs, doxxing, or severe abusive harassment against another student.

IMPORTANT:
- Normal college slang, polite questions, exam talk, mild casual jokes, or legitimate academic words (class, assignment, pass, campus, etc.) are CLEAN ("none").
- Respond with STRICT valid JSON ONLY (no markdown fences):
{"violationType":"none|formatted_bad_word|spam|severe_harassment","severity":0-100,"shouldShadowBan":true|false,"durationMinutes":30,"reason":"short explanation"}

Channel: #${channel}
Author: ${author}
Pre-detector hints: ${preSignals.join(', ') || 'none'}
Recent messages by author: ${JSON.stringify(recentUserMessages.slice(-5))}
Current message: ${JSON.stringify(String(content).slice(0, 600))}`;

    try {
      let rawText = '';
      if (!apiKey.startsWith('sk-or-')) {
        const models = ['gemini-2.5-flash'];
        for (const modelName of models) {
          try {
            const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`;
            const res = await fetch(endpoint, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey,
              },
              body: JSON.stringify({
                contents: [{ parts: [{ text: promptText }] }],
                generationConfig: {
                  maxOutputTokens: 160,
                  temperature: 0.1,
                  thinkingConfig: { thinkingBudget: 0 },
                },
              }),
              signal: AbortSignal.timeout(12000),
            });
            const data = await res.json();
            if (data?.usageMetadata) {
              console.log(`[TokenUsage][WatcherAI:${modelName}] prompt=${data.usageMetadata.promptTokenCount || 0} out=${data.usageMetadata.candidatesTokenCount || 0} thoughts=${data.usageMetadata.thoughtsTokenCount || 0}`);
            }
            if (data?.candidates?.[0]?.content?.parts?.[0]?.text) {
              rawText = data.candidates[0].content.parts[0].text;
              break;
            }
          } catch {
            /* try next candidate */
          }
        }
      } else {
        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: 'meta-llama/llama-3.1-8b-instruct:free',
            messages: [{ role: 'user', content: promptText }],
            max_tokens: 160,
            temperature: 0.1,
          }),
        });
        const data = await res.json();
        rawText = data?.choices?.[0]?.message?.content || '';
      }

      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        return { analyzed: false, shouldShadowBan: false, violationType: 'none', severity: 0, reason: 'Unparseable AI verdict' };
      }
      const verdict = JSON.parse(jsonMatch[0]);
      const severity = Math.max(0, Math.min(100, Number(verdict.severity) || 0));
      const violationType = ['formatted_bad_word', 'spam', 'severe_harassment'].includes(verdict.violationType)
        ? verdict.violationType
        : 'none';
      const shouldShadowBan = Boolean(verdict.shouldShadowBan) && violationType !== 'none' && severity >= 70;

      return {
        analyzed: true,
        violationType,
        severity,
        shouldShadowBan,
        durationMinutes: Number(verdict.durationMinutes) || 45,
        reason: String(verdict.reason || 'Flagged by Community Watcher AI').slice(0, 200),
      };
    } catch (e) {
      return { analyzed: false, shouldShadowBan: false, violationType: 'none', severity: 0, reason: e.message };
    }
  }

  /**
   * Primary synchronous + fast-async inspection pipeline for every incoming or edited message.
   */
  async function inspectMessage({ user, userId, username, channel = 'general', content = '', dryRun = false }) {
    const isAdmin = user?.role === 'admin';
    const isDM = String(channel || '').startsWith('dm_');
    const canonicalId = String(userId || getCanonicalUserId(user) || 'guest').toLowerCase();

    // 1. Check if user is ALREADY shadow banned (skip for admins unless dryRun)
    if (!dryRun && !isAdmin) {
      const existingBan = await getActiveShadowBan(user || canonicalId);
      if (existingBan) {
        return {
          isShadowBanned: true,
          newlyBanned: false,
          needsAsyncAiReview: false,
          violationType: existingBan.violationType,
          reason: existingBan.reason,
          banRecord: existingBan,
          signals: ['existing_shadow_ban'],
        };
      }
    }

    // DMs are private 1-on-1 conversations; Community Watcher moderates public community channels
    if (isDM && !dryRun) {
      return {
        isShadowBanned: false,
        newlyBanned: false,
        needsAsyncAiReview: false,
        violationType: 'none',
        reason: null,
        banRecord: null,
        signals: [],
      };
    }

    // 2. Deterministic Layer 1: Formatted Bad Words & Explicit Abuse
    const badWordResult = detectFormattedBadWords(content);

    // 3. Deterministic Layer 1: Spam Detection (skip recording window in dryRun)
    const spamResult = dryRun
      ? { isSpam: false, isBorderline: false, severity: 0, signals: [], recentMessages: [], reason: null }
      : detectSpam(canonicalId, channel, content);

    // Determine if message is explicitly targeting @ai / /ai for plain banter vs formatted bad word
    const isAiDirected = /(?:^|\s)(?:\/ai|@ai|@vitchat)(?:\b|$)/i.test(decodeHtmlEntities(String(content || '')));

    let violationType = 'none';
    let shouldBanNow = false;
    let reason = null;
    const signals = [];

    if (badWordResult.detected) {
      signals.push(...badWordResult.matches.map(m => `profanity:${m}`));
      signals.push(...badWordResult.techniques.map(t => `format:${t}`));

      if (badWordResult.isFormatted) {
        // Formatted / obfuscated bad words are ALWAYS shadow-banned immediately (even if directed at /ai)
        violationType = 'formatted_bad_word';
        shouldBanNow = true;
        reason = badWordResult.reason;
      } else if (!isAiDirected && badWordResult.severity >= 75) {
        // Explicit unformatted profanity/NSFW in public community chat -> shadow ban
        violationType = 'formatted_bad_word';
        shouldBanNow = true;
        reason = badWordResult.reason;
      }
    }

    if (spamResult.isSpam) {
      signals.push(...spamResult.signals);
      if (!shouldBanNow) {
        violationType = 'spam';
        reason = spamResult.reason;
      } else {
        reason = `${reason}; ${spamResult.reason}`;
      }
      shouldBanNow = true;
    }

    if (shouldBanNow && !isAdmin && !dryRun) {
      const banRecord = await applyShadowBan({
        user,
        userId: canonicalId,
        username,
        channel,
        violationType,
        reason,
        evidence: content,
        matchedSignals: signals,
        issuedBy: 'community_watcher_ai',
      });
      return {
        isShadowBanned: true,
        newlyBanned: true,
        needsAsyncAiReview: false,
        violationType,
        severity: Math.max(badWordResult.severity, spamResult.severity),
        reason,
        banRecord,
        signals,
      };
    }

    // Decide whether Layer 2 Async Gemini Watcher AI should review borderline/tricky messages
    const hasSuspiciousFormatting =
      badWordResult.hasUnicodeTricks ||
      badWordResult.techniques.includes('spaced_characters') ||
      badWordResult.techniques.includes('leetspeak_or_separators') ||
      /[*@#$!_.\-]{3,}/.test(String(content || ''));

    const needsAsyncAiReview =
      !shouldBanNow &&
      !isAdmin &&
      !isAiDirected &&
      (spamResult.isBorderline || hasSuspiciousFormatting);

    return {
      isShadowBanned: dryRun ? shouldBanNow : false,
      newlyBanned: false,
      needsAsyncAiReview,
      violationType,
      severity: Math.max(badWordResult.severity, spamResult.severity),
      reason,
      banRecord: null,
      signals,
      recentMessages: spamResult.recentMessages,
    };
  }

  /**
   * Checks whether the viewing user is the author of a message (for stealth shadow-ban echo).
   */
  function isViewerOwnerOfMessage(msg, viewerUser) {
    if (!msg || !viewerUser) return false;
    const viewerKeys = new Set(getAllUserKeys(viewerUser));
    if (viewerKeys.size === 0) return false;
    const msgKeys = [msg.authorId, msg.authorRegNo, msg.authorEmail]
      .filter(Boolean)
      .map(v => String(v).trim().toLowerCase());
    return msgKeys.some(k => viewerKeys.has(k));
  }

  /**
   * Strips internal shadow-ban fields so a shadow-banned user cannot detect the ban in DevTools.
   */
  function stripShadowMeta(msg) {
    if (!msg || typeof msg !== 'object') return msg;
    const { isShadowBanned, shadowBanReason, watcherViolationType, ...clean } = msg;
    return clean;
  }

  /**
   * Filters a list of messages so shadow-banned messages are invisible to everyone except
   * the shadow-banned sender themselves (with shadow metadata stripped), or an admin explicitly
   * requesting shadow-banned audit visibility.
   */
  function filterMessagesForViewer(messages, viewerUser, { includeShadowBanned = false } = {}) {
    if (!Array.isArray(messages)) return [];
    const isAdmin = viewerUser?.role === 'admin';
    const out = [];
    for (const msg of messages) {
      if (!msg) continue;
      if (!msg.isShadowBanned) {
        out.push(stripShadowMeta(msg));
        continue;
      }
      if (isAdmin && includeShadowBanned) {
        out.push(msg);
        continue;
      }
      if (isViewerOwnerOfMessage(msg, viewerUser)) {
        // Stealth echo: sender still sees their own message without any shadow-ban flag
        out.push(stripShadowMeta(msg));
      }
    }
    return out;
  }

  async function listActiveShadowBans() {
    const now = Date.now();
    const db = typeof getDb === 'function' ? getDb() : null;
    if (db) {
      try {
        const docs = await db.collection('shadow_bans')
          .find({ active: true })
          .sort({ bannedAt: -1 })
          .limit(200)
          .toArray();
        return docs
          .filter(d => !d.expiresAt || new Date(d.expiresAt).getTime() > now)
          .map(({ _id, ...rest }) => rest);
      } catch (e) {
        console.warn('[CommunityWatcher] listActiveShadowBans DB warning:', e.message);
      }
    }
    return [];
  }

  async function getRecentLogs(limit = 50) {
    const db = typeof getDb === 'function' ? getDb() : null;
    if (db) {
      try {
        const docs = await db.collection('watcher_logs')
          .find({})
          .sort({ createdAt: -1 })
          .limit(Math.min(200, Math.max(1, Number(limit) || 50)))
          .toArray();
        return docs.map(({ _id, ...rest }) => rest);
      } catch {
        /* fallback to memory */
      }
    }
    return inMemoryWatcherLogs.slice(0, limit);
  }

  return {
    inspectMessage,
    evaluateWithWatcherAI,
    getActiveShadowBan,
    applyShadowBan,
    liftShadowBan,
    listActiveShadowBans,
    getRecentLogs,
    filterMessagesForViewer,
    stripShadowMeta,
    isViewerOwnerOfMessage,
    detectSpam,
    detectFormattedBadWords,
    logWatcherEvent,
    clearSpamWindows() {
      userMessageWindows.clear();
    },
  };
}
