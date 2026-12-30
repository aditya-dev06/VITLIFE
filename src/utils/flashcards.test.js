import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STARTER_FLASHCARDS,
  createFlashcard,
  reviewFlashcard,
  parseBulkFlashcards,
  computeDeckStats,
  appendFlashcardToStorage,
  FLASHCARDS_STORAGE_KEY,
} from './flashcards.js';

test('STARTER_FLASHCARDS seeds 12 cards across DBMS, DSA, OS, and CN', () => {
  assert.equal(STARTER_FLASHCARDS.length, 12);
  const stats = computeDeckStats(STARTER_FLASHCARDS);
  assert.equal(stats.total, 12);
  assert.equal(stats.mastered, 0);
  assert.equal(stats.needsReview, 12);
  assert.deepEqual(
    stats.decks.map((d) => d.name),
    ['CN', 'DBMS', 'DSA', 'OS']
  );
});

test('createFlashcard sanitizes deck, bounds lengths, and rejects empty entries', () => {
  assert.equal(createFlashcard({ deck: 'dbms', front: '   ', back: 'ok' }), null);
  assert.equal(createFlashcard({ deck: 'dbms', front: 'ok', back: '' }), null);

  const card = createFlashcard({
    deck: '  cse  2004  ',
    front: 'A'.repeat(400),
    back: 'B'.repeat(1200),
  });
  assert.equal(card.deck, 'CSE 2004');
  assert.equal(card.front.length, 280);
  assert.equal(card.back.length, 900);
  assert.equal(card.mastered, false);
  assert.equal(card.reviews, 0);
});

test('reviewFlashcard updates streak and mastery immutably', () => {
  const base = createFlashcard({ deck: 'OS', front: 'Q1', back: 'A1' });
  const r1 = reviewFlashcard(base, true, '2026-12-30T10:00:00.000Z');
  assert.equal(base.reviews, 0);
  assert.equal(base.mastered, false);
  assert.equal(r1.reviews, 1);
  assert.equal(r1.streak, 1);
  assert.equal(r1.mastered, true);

  const r2 = reviewFlashcard(r1, false, '2026-12-30T11:00:00.000Z');
  assert.equal(r2.reviews, 2);
  assert.equal(r2.streak, 0);
  assert.equal(r2.mastered, false);
});

test('parseBulkFlashcards supports :: and | delimiters, skips bad lines, and caps at 50', () => {
  const raw = [
    'What is SQL? :: Structured Query Language',
    'No delimiter here',
    'TCP vs UDP | TCP is connection-oriented, UDP is connectionless',
    '   ',
    'Empty back ::   ',
  ].join('\n');

  const cards = parseBulkFlashcards(raw, 'cse3001');
  assert.equal(cards.length, 2);
  assert.equal(cards[0].deck, 'CSE3001');
  assert.equal(cards[0].front, 'What is SQL?');
  assert.equal(cards[1].back, 'TCP is connection-oriented, UDP is connectionless');

  const many = Array.from({ length: 70 }, (_, i) => `Q${i} :: A${i}`).join('\n');
  assert.equal(parseBulkFlashcards(many, 'TEST').length, 50);
});

test('appendFlashcardToStorage deduplicates exact deck+front entries safely', () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  try {
    const first = appendFlashcardToStorage({ deck: 'DBMS', front: 'Unique Q?', back: 'Unique A' });
    assert.equal(first.ok, true);
    assert.equal(first.duplicate, false);

    const dup = appendFlashcardToStorage({ deck: 'dbms', front: 'unique q?', back: 'Different A' });
    assert.equal(dup.ok, true);
    assert.equal(dup.duplicate, true);

    const saved = JSON.parse(store.get(FLASHCARDS_STORAGE_KEY));
    assert.equal(saved.length, STARTER_FLASHCARDS.length + 1);
  } finally {
    delete globalThis.localStorage;
  }
});
