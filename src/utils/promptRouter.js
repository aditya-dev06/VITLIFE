/**
 * Smart intent router for the Dashboard FrozenPromptBar.
 * Detects course codes, campus tools, faculty queries, chats, marketplace,
 * events, and opportunities so typing any natural request navigates cleanly.
 */

const COURSE_CODE_RE = /\b[A-Za-z]{2,4}\s*-?\s*\d{3,4}[A-Za-z]?\b/;

const ROUTE_RULES = [
  {
    id: 'timetable',
    label: 'Open: Timetable',
    target: 'timetable',
    patterns: [/\btimetable\b/i, /\bschedule\b/i, /\bmy classes\b/i, /\bnext class\b/i, /\bslot\b/i]
  },
  {
    id: 'toolkit',
    label: 'Open: Attendance & GPA',
    target: 'toolkit',
    patterns: [/\battendance\b/i, /\bbunk\b/i, /\bcgpa\b/i, /\bgpa\b/i, /\bcalculator\b/i, /\btoolkit\b/i, /\b75%\b/i]
  },
  {
    id: 'chats',
    label: 'Open: Student Chats',
    target: 'chats',
    patterns: [/\bchats?\b/i, /\bdms?\b/i, /\bmessages?\b/i, /@ai\b/i, /\bvitchat\b/i]
  },
  {
    id: 'marketplace',
    label: 'Open: Marketplace',
    target: 'marketplace',
    patterns: [/\bbuy\b/i, /\bsell\b/i, /\bmarket(place)?\b/i, /\bcycle\b/i, /\bmattress\b/i, /\btextbooks?\b/i]
  },
  {
    id: 'opportunities',
    label: 'Open: Opportunities',
    target: 'opportunities',
    patterns: [/\binternships?\b/i, /\bhackathons?\b/i, /\bplacements?\b/i, /\bjobs?\b/i, /\bopportunit(y|ies)\b/i, /\bcareers?\b/i]
  },
  {
    id: 'campus',
    label: 'Open: College Life',
    target: 'campus',
    patterns: [/\bclubs?\b/i, /\bevents?\b/i, /\bfests?\b/i, /\badvitya\b/i, /\bcollege life\b/i, /\bcampus\b/i]
  },
  {
    id: 'faculty',
    label: 'Search: Faculty Cabins',
    target: 'faculty',
    stripWords: /\b(find|search|where\s+is|cabin|cabins|faculty|professor|prof|teacher|room|office)\b/gi,
    patterns: [/\bfaculty\b/i, /\bcabins?\b/i, /\bprof(essor)?\.?\b/i, /\bdr\.?\s+\w+/i, /\bab\s?-?\s?[12]\b/i, /\broom\s*\d+/i]
  },
  {
    id: 'pyq',
    label: 'Search: PYQ Archive',
    target: 'community',
    stripWords: /\b(find|search|show|open|give\s+me|pyqs?|papers?|question\s+papers?|past\s+papers?|exam)\b/gi,
    patterns: [COURSE_CODE_RE, /\bpyqs?\b/i, /\bquestion\s+papers?\b/i, /\bpast\s+papers?\b/i, /\bcat[-\s]?[12]\b/i, /\btee\b/i, /\bfat\b/i, /\bmid\s*term\b/i, /\bdbms\b/i, /\bdsa\b/i, /\boperating\s+systems?\b/i]
  }
];

/**
 * Strip natural command words so `"find cabin AB1"` prefills `"AB1"` and
 * `"CSE2003 paper"` prefills `"CSE2003"` when appropriate.
 */
function extractQuery(raw, stripWords) {
  const cleaned = raw.trim();
  const codeMatch = cleaned.match(COURSE_CODE_RE);
  if (codeMatch) {
    return codeMatch[0].replace(/\s+/g, '').toUpperCase();
  }
  if (!stripWords) return cleaned;
  const stripped = cleaned.replace(stripWords, '').replace(/\s{2,}/g, ' ').trim();
  return stripped.length >= 2 ? stripped : cleaned;
}

/**
 * Resolve what FrozenPromptBar should do for a given user input and mode.
 * @param {string} input
 * @param {'auto'|'pyq'|'search'} mode
 * @returns {{ action: 'navigate'|'command-palette', target: string, query: string, label: string }}
 */
export function resolvePromptIntent(input = '', mode = 'auto') {
  const raw = String(input || '').trim();

  if (mode === 'pyq') {
    return {
      action: 'navigate',
      target: 'community',
      query: raw ? extractQuery(raw, ROUTE_RULES.find((r) => r.id === 'pyq')?.stripWords) : '',
      label: 'Grounding: VIT PYQ Archive'
    };
  }

  if (mode === 'search') {
    return {
      action: 'command-palette',
      target: 'palette',
      query: raw,
      label: 'Quick Campus Search'
    };
  }

  if (!raw) {
    return {
      action: 'navigate',
      target: 'community',
      query: '',
      label: 'Auto: PYQs, Cabins & Tools'
    };
  }

  // Course codes always win with highest precision
  if (COURSE_CODE_RE.test(raw)) {
    return {
      action: 'navigate',
      target: 'community',
      query: extractQuery(raw),
      label: 'Search: PYQ Archive'
    };
  }

  for (const rule of ROUTE_RULES) {
    if (rule.patterns.some((re) => re.test(raw))) {
      return {
        action: 'navigate',
        target: rule.target,
        query: rule.id === 'faculty' || rule.id === 'pyq' ? extractQuery(raw, rule.stripWords) : raw,
        label: rule.label
      };
    }
  }

  // Fallback for general searches (names, keywords): open Command Palette with query prefilled
  return {
    action: 'command-palette',
    target: 'palette',
    query: raw,
    label: 'Quick Campus Search'
  };
}
