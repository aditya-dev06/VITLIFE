import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearPyqRecency,
  getRecentCodeSet,
  readPyqRecency,
  recordPyqCourseOpen,
  recordPyqSearch,
  sortCourseGroupsByRecency
} from './pyqRecency.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

test('Records and deduplicates recently opened courses and searches', () => {
  const store = createMemoryStorage();
  recordPyqCourseOpen('cse2003', store, 100);
  recordPyqCourseOpen('MAT1001', store, 200);
  recordPyqCourseOpen('CSE2003', store, 300);

  recordPyqSearch('a', store, 10); // ignored (too short)
  recordPyqSearch('dbms', store, 100);
  recordPyqSearch('architecture', store, 200);
  recordPyqSearch('DBMS', store, 300);

  const state = readPyqRecency(store);
  assert.deepEqual(state.codes.map((c) => c.code), ['CSE2003', 'MAT1001']);
  assert.deepEqual(state.queries.map((q) => q.q), ['DBMS', 'architecture']);
  assert.equal(getRecentCodeSet(state).has('CSE2003'), true);
  assert.equal(getRecentCodeSet(state).has('PHY1001'), false);

  clearPyqRecency(store);
  assert.deepEqual(readPyqRecency(store), { codes: [], queries: [] });
});

test('Enforces max 24 codes and max 12 queries caps', () => {
  const store = createMemoryStorage();
  for (let i = 0; i < 30; i++) recordPyqCourseOpen(`CSE${1000 + i}`, store, i);
  for (let i = 0; i < 18; i++) recordPyqSearch(`query-${i}`, store, i);

  const state = readPyqRecency(store);
  assert.equal(state.codes.length, 24);
  assert.equal(state.codes[0].code, 'CSE1029');
  assert.equal(state.queries.length, 12);
  assert.equal(state.queries[0].q, 'query-17');
});

test('3-tier sort orders opened codes, then matching recent queries, then original order', () => {
  const groups = [
    { courseCode: 'PHY1001', courseTitle: 'Engineering Physics', searchText: 'phy1001 engineering physics' },
    { courseCode: 'CSE3001', courseTitle: 'Computer Architecture', searchText: 'cse3001 computer architecture' },
    { courseCode: 'MAT1001', courseTitle: 'Calculus', searchText: 'mat1001 calculus' },
    { courseCode: 'CSE2003', courseTitle: 'Data Structures', searchText: 'cse2003 data structures' },
    { courseCode: 'CSE2004', courseTitle: 'DBMS', searchText: 'cse2004 dbms' }
  ];

  const recency = {
    codes: [
      { code: 'CSE2003', ts: 300 },
      { code: 'MAT1001', ts: 200 }
    ],
    queries: [
      { q: 'architecture', ts: 250 },
      { q: 'dbms', ts: 150 }
    ]
  };

  const sorted = sortCourseGroupsByRecency(groups, recency);
  assert.deepEqual(
    sorted.map((g) => g.courseCode),
    ['CSE2003', 'MAT1001', 'CSE3001', 'CSE2004', 'PHY1001']
  );

  // Immutability check: original array is untouched
  assert.equal(groups[0].courseCode, 'PHY1001');
});
