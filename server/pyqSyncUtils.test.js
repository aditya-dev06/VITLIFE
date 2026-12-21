import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeExamType,
  parseAcademicYear,
  inferDepartment,
  inferSemester,
  detectPaperMimeType,
  normalizeCreatedAtIso,
} from './pyqSyncUtils.js';

test('normalizeExamType maps PassVitian CAT 1, CAT 2, TEE, and MTE accurately', () => {
  assert.equal(normalizeExamType('CAT 1'), 'CAT-1');
  assert.equal(normalizeExamType('cat-1'), 'CAT-1');
  assert.equal(normalizeExamType('CAT1'), 'CAT-1');
  assert.equal(normalizeExamType('CAT 2'), 'CAT-2');
  assert.equal(normalizeExamType('cat-2'), 'CAT-2');
  assert.equal(normalizeExamType('TEE'), 'TEE');
  assert.equal(normalizeExamType('fat'), 'TEE');
  assert.equal(normalizeExamType('MTE'), 'MTE');
  assert.equal(normalizeExamType(''), 'MTE');
});

test('parseAcademicYear assigns Fall/Winter dates to YYYY-(YY+1) and Jan-Jul dates to (YYYY-1)-YY', () => {
  assert.equal(parseAcademicYear('2026-12-16'), '2026-27');
  assert.equal(parseAcademicYear('2026-08-17'), '2026-27');
  assert.equal(parseAcademicYear('2026-07-09'), '2025-26');
  assert.equal(parseAcademicYear('2026-03-14'), '2025-26');
  assert.equal(parseAcademicYear('2025-11-04'), '2025-26');
  assert.equal(parseAcademicYear('CAT-1 2026-27'), '2026-27');
  assert.equal(parseAcademicYear('2025'), '2024-25');
  assert.equal(parseAcademicYear('', '2025-26'), '2025-26');
});

test('inferDepartment and inferSemester classify VIT Bhopal course codes', () => {
  assert.equal(inferDepartment('CSE2003'), 'CSE');
  assert.equal(inferDepartment('CSA2002'), 'CSE');
  assert.equal(inferDepartment('MAT3002'), 'DSA');
  assert.equal(inferDepartment('MAT2005'), 'AIM');
  assert.equal(inferDepartment('CHY1005'), 'CHY');
  assert.equal(inferDepartment('ECE2002'), 'ECE');

  assert.equal(inferSemester('CHY1005'), 1);
  assert.equal(inferSemester('CSE2003'), 3);
  assert.equal(inferSemester('MAT3002'), 5);
  assert.equal(inferSemester('CSE4001'), 7);
});

test('detectPaperMimeType respects Content-Type header and URL extension', () => {
  assert.equal(detectPaperMimeType('https://example.com/file.pdf', 'application/pdf; charset=utf-8'), 'application/pdf');
  assert.equal(detectPaperMimeType('https://example.com/file.png', ''), 'image/png');
  assert.equal(detectPaperMimeType('https://example.com/file.webp', ''), 'image/webp');
  assert.equal(detectPaperMimeType('https://example.com/file.jpg', 'image/jpeg'), 'image/jpeg');
});

test('normalizeCreatedAtIso converts Date objects and timestamps to uniform ISO strings', () => {
  const d = new Date('2026-08-19T08:23:52.904Z');
  assert.equal(normalizeCreatedAtIso(d), '2026-08-19T08:23:52.904Z');
  assert.equal(normalizeCreatedAtIso('2026-12-20T11:49:25.846Z'), '2026-12-20T11:49:25.846Z');
  assert.equal(typeof normalizeCreatedAtIso('invalid-date'), 'string');
  assert.match(normalizeCreatedAtIso(null), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
});
