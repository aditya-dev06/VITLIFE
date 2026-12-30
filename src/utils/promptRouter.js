/**
 * Smart intent router for the Dashboard FrozenPromptBar.
 * Detects strict VIT course codes, campus tools, mess menu, theme/settings actions,
 * faculty queries, chats, marketplace, events, and opportunities so typing any
 * natural request navigates accurately without false positives.
 */

const COURSE_CODE_RE =
  /\b(?:CSE|CSA|CSG|CSI|CSY|CSD|CSB|ECE|EEE|MAT|MATL|PHY|CHY|ENG|HUM|MGT|BIO|MEE|MEY|AER|ASE|PLA|DSN|STS|SWE|SST|BTA|EIE|UHV|FRL|GER|FRE|JAP|SPA|HIN|SAN|LAW|FIN|ECO|COM|ACC)\s*-?\s*\d{3,4}[A-Za-z]?\b/i;

const PYQ_STRIP_RE =
  /\b(find|search|show|open|give\s+me|pyqs?|papers?|question\s+papers?|past\s+papers?|exam|cat[-\s]?[12]|tee|fat|mid\s*term)\b/gi;

const FACULTY_STRIP_RE =
  /\b(find|search|where\s+is|cabin|cabins|faculty|professor|prof|teacher|office|block)\b/gi;

const ROUTE_RULES = [
  {
    id: 'upload-pyq',
    action: 'upload-pyq',
    label: 'Action: Upload PYQ Paper',
    target: 'community',
    patterns: [/\bupload\b.*\b(paper|pyq|pdf)\b/i, /\bsubmit\s+(a\s+)?(paper|pyq)\b/i, /\bshare\s+(a\s+)?(paper|pyq)\b/i]
  },
  {
    id: 'mess',
    action: 'scroll-mess',
    label: 'View: Mess Menu',
    target: 'dashboard',
    patterns: [
      /\bmess\b/i,
      /\bmenu\b/i,
      /\bbreakfast\b/i,
      /\blunch\b/i,
      /\bdinner\b/i,
      /\bsnacks?\b/i,
      /\bfood\b/i,
      /\bmayuri\b/i,
      /\bcrcl\b/i,
      /\brassense\b/i,
      /\bsafal\b/i,
      /\bjmb\b/i
    ]
  },
  {
    id: 'theme',
    action: 'toggle-theme',
    label: 'Action: Switch Theme',
    target: 'theme',
    patterns: [/\b(light|dark)\s*mode\b/i, /\b(switch|toggle|change)\s+(to\s+)?(light|dark|theme)\b/i]
  },
  {
    id: 'settings',
    action: 'open-settings',
    label: 'Open: Account & Security',
    target: 'settings',
    patterns: [/\bsettings?\b/i, /\bpassword\b/i, /\bsecurity\b/i, /\bactive\s+devices?\b/i, /\bsessions?\b/i, /\bedit\s+profile\b/i]
  },
  {
    id: 'guide',
    label: 'Open: VIT Bhopal Guide',
    target: 'guide',
    patterns: [/\bguide\b/i, /\bhandbook\b/i, /\bfresher\b/i, /\broadmap\b/i]
  },
  {
    id: 'timetable',
    label: 'Open: Timetable',
    target: 'timetable',
    patterns: [/\btimetable\b/i, /\bschedule\b/i, /\bmy classes\b/i, /\bnext class\b/i, /\bslot\b/i]
  },
  {
    id: 'flashcards',
    action: 'open-flashcards',
    label: 'Open: Flashcard Revision Deck',
    target: 'toolkit',
    patterns: [/\bflashcards?\b/i, /\brevision\s*(cards?|deck)\b/i, /\bquiz\s*cards?\b/i]
  },
  {
    id: 'focus-studio',
    action: 'open-focus-studio',
    label: 'Open: Focus Timer & Exams',
    target: 'toolkit',
    patterns: [/\bpomodoro\b/i, /\bfocus\s*(timer|mode|studio)?\b/i, /\bstudy\s*timer\b/i, /\bexam\s*countdown\b/i, /\bsyllabus\b/i]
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
    stripWords: FACULTY_STRIP_RE,
    patterns: [
      /\bfaculty\b/i,
      /\bcabins?\b/i,
      /\bprof(essor)?\.?\b/i,
      /\bdr\.?\s+[a-z]{2,}/i,
      /\bab\s?-?\s?[12]\b/i,
      /\blhc\s?-?\s?\d*/i,
      /\broom\s*-?\s*\d+/i,
      /\bacademic\s*block\b/i
    ]
  },
  {
    id: 'pyq',
    label: 'Search: PYQ Archive',
    target: 'community',
    stripWords: PYQ_STRIP_RE,
    patterns: [
      COURSE_CODE_RE,
      /\bpyqs?\b/i,
      /\bquestion\s+papers?\b/i,
      /\bpast\s+papers?\b/i,
      /\bcat[-\s]?[12]\b/i,
      /\btee\b/i,
      /\bfat\b/i,
      /\bmid\s*term\b/i,
      /\bdbms\b/i,
      /\bdsa\b/i,
      /\boperating\s+systems?\b/i,
      /\bcalculus\b/i,
      /\bdiscrete\b/i,
      /\bpython\b/i,
      /\bjava\b/i,
      /\bnetworks?\b/i,
      /\bcompiler\b/i,
      /\bmachine\s+learning\b/i,
      /\bdigital\s+logic\b/i,
      /\barchitecture\b/i,
      /\bcoa\b/i,
      /\btoc\b/i,
      /\bautomata\b/i,
      /\bchemistry\b/i,
      /\bphysics\b/i,
      /\bsoftware\s+engineering\b/i,
      /\bdata\s+structures?\b/i,
      /\balgorithms?\b/i,
      /\blinear\s+algebra\b/i,
      /\bprobability\b/i,
      /\bstatistics\b/i,
      /\bmicroprocessor\b/i
    ]
  }
];

function extractQuery(raw, stripWords) {
  const cleaned = raw.trim();
  const codeMatch = cleaned.match(COURSE_CODE_RE);
  if (codeMatch) {
    return codeMatch[0].replace(/[\s-]+/g, '').toUpperCase();
  }
  if (!stripWords) return cleaned;
  const stripped = cleaned.replace(stripWords, '').replace(/\s{2,}/g, ' ').trim();
  return stripped.length >= 2 ? stripped : cleaned;
}

/**
 * Resolve what FrozenPromptBar should do for a given user input and mode.
 * @param {string} input
 * @param {'auto'|'pyq'|'faculty'|'search'} mode
 * @returns {{ action: string, target: string, query: string, label: string }}
 */
export function resolvePromptIntent(input = '', mode = 'auto') {
  const raw = String(input || '').trim();

  if (mode === 'pyq') {
    return {
      action: 'navigate',
      target: 'community',
      query: raw ? extractQuery(raw, PYQ_STRIP_RE) : '',
      label: 'Grounding: VIT PYQ Archive'
    };
  }

  if (mode === 'faculty') {
    return {
      action: 'navigate',
      target: 'faculty',
      query: raw ? extractQuery(raw, FACULTY_STRIP_RE) : '',
      label: 'Mode: Faculty Cabins'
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

  // Strict VIT course codes always win with highest precision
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
      if (rule.action === 'upload-pyq') {
        return { action: 'upload-pyq', target: 'community', query: '', label: rule.label };
      }
      if (rule.action === 'scroll-mess') {
        return { action: 'scroll-mess', target: 'dashboard', query: raw, label: rule.label };
      }
      if (rule.action === 'toggle-theme') {
        const themeTarget = /\blight\b/i.test(raw) ? 'light' : /\bdark\b/i.test(raw) ? 'dark' : 'toggle';
        return { action: 'toggle-theme', target: 'theme', query: themeTarget, label: rule.label };
      }
      if (rule.action === 'open-settings') {
        return { action: 'open-settings', target: 'settings', query: raw, label: rule.label };
      }
      if (rule.action === 'open-flashcards') {
        return { action: 'open-flashcards', target: 'toolkit', query: raw, label: rule.label };
      }
      if (rule.action === 'open-focus-studio') {
        return { action: 'open-focus-studio', target: 'toolkit', query: raw, label: rule.label };
      }
      return {
        action: 'navigate',
        target: rule.target,
        query: rule.id === 'faculty' || rule.id === 'pyq' ? extractQuery(raw, rule.stripWords) : raw,
        label: rule.label
      };
    }
  }

  return {
    action: 'command-palette',
    target: 'palette',
    query: raw,
    label: 'Quick Campus Search'
  };
}
