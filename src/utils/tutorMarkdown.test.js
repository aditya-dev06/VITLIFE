import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTutorMarkdown } from './tutorMarkdown.js';

test('Repairs single-line collapsed bullet tables exactly like the DBMS Joins screenshot', () => {
  const broken = [
    '**A. Natural Join ($\\bowtie$)**',
    '- **Operation:** Combines tuples from both relations.',
    '- **Result Table:** | Emp_ID | Emp_Name | Dept_ID | Dept_Name | | :--- | :--- | :--- | :--- | | 1 | Alice | D10 | HR | | 2 | Bob | D20 | IT |',
    '- *Rows Kept:* Only matching rows.',
  ].join('\n');

  const fixed = normalizeTutorMarkdown(broken);
  assert.ok(fixed.includes('- **Result Table:**\n\n| Emp_ID | Emp_Name | Dept_ID | Dept_Name |'));
  assert.ok(fixed.includes('| :--- | :--- | :--- | :--- |'));
  assert.ok(fixed.includes('| 1 | Alice | D10 | HR |'));
  assert.ok(fixed.includes('| 2 | Bob | D20 | IT |'));
});

test('Repairs collapsed tables with wrapped continuation lines (Section C in screenshot)', () => {
  const broken = [
    '- **Result Table:** | Emp_ID | Emp_Name | Dept_ID | Dept_Name | | :--- | :--- | :--- | :--- | | 1 | Alice | D10 | HR | | 2 | Bob | D20 | IT | |',
    'NULL | NULL | D30 | Finance |',
    '- *Rows Kept:* All department rows.',
  ].join('\n');

  const fixed = normalizeTutorMarkdown(broken);
  assert.ok(fixed.includes('| Emp_ID | Emp_Name | Dept_ID | Dept_Name |'));
  assert.ok(fixed.includes('| 1 | Alice | D10 | HR |'));
  assert.ok(fixed.includes('| 2 | Bob | D20 | IT |'));
  assert.ok(fixed.includes('| NULL | NULL | D30 | Finance |'));
});

test('Repairs bullet-indented multi-line tables and prefix-on-header tables', () => {
  const broken = [
    '- **Result Table:** | A | B |',
    '  | -- | -- |',
    '  | 10 | 20 |',
    '  | 30 | 40 |',
    'Next paragraph.',
  ].join('\n');

  const fixed = normalizeTutorMarkdown(broken);
  assert.ok(fixed.includes('- **Result Table:**\n\n| A | B |\n| --- | --- |\n| 10 | 20 |\n| 30 | 40 |\n\nNext paragraph.'));
});

test('Replaces unsupported KaTeX outer join macros (\\leftouter, \\rightouter, \\fullouter) cleanly', () => {
  const input = [
    'B. Left Outer Join ($\\leftouter \\bowtie$)',
    'C. Right Outer Join ($\\bowtie \\rightouter$)',
    'D. Full Outer Join ($\\leftouter \\bowtie \\rightouter$)',
  ].join('\n');

  const fixed = normalizeTutorMarkdown(input);
  assert.equal(fixed.includes('\\leftouter'), false);
  assert.equal(fixed.includes('\\rightouter'), false);
  assert.ok(fixed.includes('⟕'));
  assert.ok(fixed.includes('⟖'));
  assert.ok(fixed.includes('⟗'));
});

test('Repairs collapsed tables that contain inline code backticks inside cells', () => {
  const broken = '- **Result Table:** | Emp_ID | Emp_Name | Dept_ID | Dept_Name | | :--- | :--- | :--- | :--- | | 3 | Charlie | `NULL` | `NULL` |';
  const fixed = normalizeTutorMarkdown(broken);
  assert.ok(fixed.includes('- **Result Table:**\n\n| Emp_ID | Emp_Name | Dept_ID | Dept_Name |'));
  assert.ok(fixed.includes('| 3 | Charlie | `NULL` | `NULL` |'));
});

test('Preserves fenced code blocks and ASCII diagrams completely untouched', () => {
  const input = [
    '```diagram',
    '| A | B | | --- | --- |',
    '\\leftouter \\bowtie',
    '```',
  ].join('\n');

  const fixed = normalizeTutorMarkdown(input);
  assert.equal(fixed, input);
});
