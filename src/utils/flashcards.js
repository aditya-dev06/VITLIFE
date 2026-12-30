/**
 * Pure flashcard creation, Leitner review state transitions, bulk import parsing,
 * deck analytics, and safe localStorage helpers for VIT Life.
 * Zero external dependencies.
 */

export const FLASHCARDS_STORAGE_KEY = 'vitlife_flashcards_v1';
export const MAX_FLASHCARDS = 300;
const MAX_BULK_IMPORT = 50;

function makeStarter(id, deck, front, back) {
  return Object.freeze({
    id,
    deck,
    front,
    back,
    mastered: false,
    reviews: 0,
    streak: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
    lastReviewedAt: null,
  });
}

export const STARTER_FLASHCARDS = Object.freeze([
  makeStarter(
    'fc_dbms_1',
    'DBMS',
    'What distinguishes 3NF from BCNF?',
    '3NF allows a functional dependency X -> A when A is a prime attribute. BCNF requires X to be a superkey for every non-trivial dependency X -> A.'
  ),
  makeStarter(
    'fc_dbms_2',
    'DBMS',
    'What are the four ACID transaction properties?',
    'Atomicity (all-or-nothing), Consistency (valid state transitions), Isolation (concurrent transactions do not interfere), Durability (committed changes persist).'
  ),
  makeStarter(
    'fc_dbms_3',
    'DBMS',
    'When does a B+ Tree outperform a Hash Index?',
    'B+ Trees support efficient range queries, ORDER BY, and prefix lookups in O(log n + k). Hash indexes only support exact equality (=) lookups in O(1).'
  ),
  makeStarter(
    'fc_dsa_1',
    'DSA',
    'Compare worst-case time complexity of QuickSort vs MergeSort.',
    'QuickSort is O(n^2) worst-case (O(n log n) average, O(log n) space). MergeSort is guaranteed O(n log n) worst-case and stable, using O(n) auxiliary space.'
  ),
  makeStarter(
    'fc_dsa_2',
    'DSA',
    'What is the key condition for applying Dijkstra’s algorithm?',
    'All edge weights must be non-negative. With negative edges, use Bellman-Ford (O(VE)) to handle negative weights and detect negative cycles.'
  ),
  makeStarter(
    'fc_dsa_3',
    'DSA',
    'How does a Binary Heap maintain insert and extract-min speed?',
    'A complete binary tree stored in an array gives O(log n) insert (sift-up), O(log n) extract-min (sift-down), O(1) peek, and O(n) build-heap.'
  ),
  makeStarter(
    'fc_os_1',
    'OS',
    'Name the four Coffman conditions for deadlock.',
    'Mutual Exclusion, Hold and Wait, No Preemption, and Circular Wait. Breaking any single condition prevents deadlock.'
  ),
  makeStarter(
    'fc_os_2',
    'OS',
    'What is Belady’s Anomaly in page replacement?',
    'With FIFO page replacement, increasing the number of physical page frames can counterintuitively increase the number of page faults. LRU and Optimal are immune.'
  ),
  makeStarter(
    'fc_os_3',
    'OS',
    'Process vs Thread: what is shared and what is private?',
    'Threads within a process share code, data, heap, and open files, while each thread keeps its own stack, registers, and program counter.'
  ),
  makeStarter(
    'fc_cn_1',
    'CN',
    'Explain the TCP 3-way handshake.',
    'Client sends SYN(x) -> Server replies SYN(y), ACK(x+1) -> Client sends ACK(y+1). Establishes initial sequence numbers and full-duplex reliability.'
  ),
  makeStarter(
    'fc_cn_2',
    'CN',
    'How does TCP congestion control avoid collapse?',
    'Starts in Slow Start (exponential cwnd growth up to ssthresh), switches to Congestion Avoidance (additive increase), and cuts rate on packet loss (AIMD).'
  ),
  makeStarter(
    'fc_cn_3',
    'CN',
    'State the difference between OSI Layer 2 and Layer 3 addressing.',
    'Layer 2 (Data Link) uses 48-bit MAC addresses for hop-to-hop delivery inside a local LAN. Layer 3 (Network) uses IP addresses for end-to-end routing across networks.'
  ),
]);

/**
 * Normalizes a deck label to uppercase, bounded to 24 chars.
 * @param {unknown} rawDeck
 * @returns {string}
 */
export function normalizeDeckName(rawDeck) {
  const cleaned = String(rawDeck || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .slice(0, 24);
  return cleaned || 'GENERAL';
}

/**
 * Creates a sanitized, immutable flashcard object or returns null if front/back is empty.
 * @param {{ deck?: string, front?: string, back?: string, id?: string }} input
 * @returns {object | null}
 */
export function createFlashcard({ deck = 'GENERAL', front = '', back = '', id = '' } = {}) {
  const cleanFront = String(front || '').trim().slice(0, 280);
  const cleanBack = String(back || '').trim().slice(0, 900);
  if (!cleanFront || !cleanBack) return null;

  return {
    id: id ? String(id).slice(0, 64) : `fc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    deck: normalizeDeckName(deck),
    front: cleanFront,
    back: cleanBack,
    mastered: false,
    reviews: 0,
    streak: 0,
    createdAt: new Date().toISOString(),
    lastReviewedAt: null,
  };
}

/**
 * Pure immutable review transition following simple Leitner mastery tracking.
 * @param {object} card
 * @param {boolean} gotIt
 * @param {string} [nowIso]
 * @returns {object}
 */
export function reviewFlashcard(card, gotIt, nowIso = new Date().toISOString()) {
  if (!card || typeof card !== 'object') return card;
  const currentReviews = Math.max(0, Number(card.reviews) || 0);
  const currentStreak = Math.max(0, Number(card.streak) || 0);
  const passed = Boolean(gotIt);

  return {
    ...card,
    reviews: currentReviews + 1,
    streak: passed ? currentStreak + 1 : 0,
    mastered: passed,
    lastReviewedAt: nowIso,
  };
}

/**
 * Parses lines formatted as `Front :: Back` (or `Front | Back`) into flashcard objects.
 * Skips blank or malformed lines and enforces a 50-card cap per import.
 *
 * @param {string} rawText
 * @param {string} [defaultDeck='GENERAL']
 * @returns {Array<object>}
 */
export function parseBulkFlashcards(rawText, defaultDeck = 'GENERAL') {
  if (typeof rawText !== 'string' || !rawText.trim()) return [];
  const deck = normalizeDeckName(defaultDeck);
  const lines = rawText.split(/\r?\n/);
  const parsed = [];

  for (let i = 0; i < lines.length && parsed.length < MAX_BULK_IMPORT; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    let sepIdx = line.indexOf('::');
    let sepLen = 2;
    if (sepIdx === -1) {
      sepIdx = line.indexOf('|');
      sepLen = 1;
    }
    if (sepIdx === -1) continue;

    const front = line.slice(0, sepIdx).trim();
    const back = line.slice(sepIdx + sepLen).trim();
    const card = createFlashcard({
      deck,
      front,
      back,
      id: `fc_bulk_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`,
    });
    if (card) parsed.push(card);
  }

  return parsed;
}

/**
 * Computes summary counts and per-deck mastery stats.
 * @param {Array<object>} cards
 * @param {string} [deckFilter='ALL']
 * @returns {{
 *   total: number,
 *   mastered: number,
 *   needsReview: number,
 *   masteryPct: number,
 *   decks: Array<{ name: string, count: number, mastered: number }>
 * }}
 */
export function computeDeckStats(cards, deckFilter = 'ALL') {
  const safeCards = Array.isArray(cards) ? cards : [];
  const deckMap = new Map();

  for (const card of safeCards) {
    if (!card || typeof card !== 'object') continue;
    const name = normalizeDeckName(card.deck);
    const existing = deckMap.get(name) || { name, count: 0, mastered: 0 };
    existing.count += 1;
    if (card.mastered) existing.mastered += 1;
    deckMap.set(name, existing);
  }

  const normalizedFilter = deckFilter && deckFilter !== 'ALL' ? normalizeDeckName(deckFilter) : 'ALL';
  const scoped = normalizedFilter === 'ALL'
    ? safeCards
    : safeCards.filter((c) => normalizeDeckName(c?.deck) === normalizedFilter);

  const total = scoped.length;
  const mastered = scoped.filter((c) => Boolean(c?.mastered)).length;
  const needsReview = Math.max(0, total - mastered);
  const masteryPct = total > 0 ? Math.round((mastered / total) * 100) : 0;

  const decks = Array.from(deckMap.values()).sort((a, b) => a.name.localeCompare(b.name));

  return { total, mastered, needsReview, masteryPct, decks };
}

/**
 * Safely loads flashcards from localStorage, seeding starter decks only when key is absent.
 * Safe in Node/SSR where localStorage is undefined.
 * @returns {Array<object>}
 */
export function loadFlashcards() {
  if (typeof localStorage === 'undefined') {
    return STARTER_FLASHCARDS.map((c) => ({ ...c }));
  }
  try {
    const raw = localStorage.getItem(FLASHCARDS_STORAGE_KEY);
    if (raw === null) {
      const seeded = STARTER_FLASHCARDS.map((c) => ({ ...c }));
      saveFlashcards(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : STARTER_FLASHCARDS.map((c) => ({ ...c }));
  } catch {
    return STARTER_FLASHCARDS.map((c) => ({ ...c }));
  }
}

/**
 * Safely persists flashcards to localStorage (capped at MAX_FLASHCARDS).
 * @param {Array<object>} cards
 */
export function saveFlashcards(cards) {
  if (typeof localStorage === 'undefined') return;
  try {
    const safe = Array.isArray(cards) ? cards.slice(0, MAX_FLASHCARDS) : [];
    localStorage.setItem(FLASHCARDS_STORAGE_KEY, JSON.stringify(safe));
  } catch {
    /* ignore storage quota error */
  }
}

/**
 * Appends a single flashcard to localStorage, deduplicating by exact (deck + front) case-insensitively.
 * @param {{ deck?: string, front?: string, back?: string }} input
 * @returns {{ ok: boolean, duplicate?: boolean, card?: object }}
 */
export function appendFlashcardToStorage({ deck = 'GENERAL', front = '', back = '' } = {}) {
  const newCard = createFlashcard({ deck, front, back });
  if (!newCard) return { ok: false };

  const existing = loadFlashcards();
  const frontLower = newCard.front.toLowerCase();
  const isDuplicate = existing.some(
    (c) => normalizeDeckName(c?.deck) === newCard.deck && String(c?.front || '').trim().toLowerCase() === frontLower
  );
  if (isDuplicate) {
    return { ok: true, duplicate: true, card: newCard };
  }

  const next = [newCard, ...existing].slice(0, MAX_FLASHCARDS);
  saveFlashcards(next);
  return { ok: true, duplicate: false, card: newCard };
}
