import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePromptIntent } from './promptRouter.js';

test('Strict VIT course codes route straight to PYQ Hub with normalized code', () => {
  const res = resolvePromptIntent('find cse 2003 cat-1 paper', 'auto');
  assert.equal(res.action, 'navigate');
  assert.equal(res.target, 'community');
  assert.equal(res.query, 'CSE2003');

  const dashCode = resolvePromptIntent('MAT-1001 tee', 'auto');
  assert.equal(dashCode.target, 'community');
  assert.equal(dashCode.query, 'MAT1001');
});

test('Room, block, and year tokens never falsely match as PYQ course codes', () => {
  assert.equal(resolvePromptIntent('LHC102', 'auto').target, 'faculty');
  assert.equal(resolvePromptIntent('ROOM204', 'auto').target, 'faculty');
  assert.equal(resolvePromptIntent('AB1', 'auto').target, 'faculty');

  const yearOnly = resolvePromptIntent('YEAR2024', 'auto');
  assert.equal(yearOnly.action, 'command-palette');
  assert.equal(yearOnly.target, 'palette');

  const semOnly = resolvePromptIntent('SEM2026', 'auto');
  assert.equal(semOnly.action, 'command-palette');
  assert.equal(semOnly.target, 'palette');
});

test('Faculty cabin queries route to Faculty Directory with clean query', () => {
  const res = resolvePromptIntent('where is cabin AB1', 'auto');
  assert.equal(res.action, 'navigate');
  assert.equal(res.target, 'faculty');
  assert.equal(res.query, 'AB1');

  assert.equal(resolvePromptIntent('Dr. Sharma', 'auto').target, 'faculty');
  assert.equal(resolvePromptIntent('academic block 2', 'auto').target, 'faculty');
});

test('Subject keywords and PYQ phrases route to PYQ Archive', () => {
  assert.equal(resolvePromptIntent('architecture', 'auto').target, 'community');
  assert.equal(resolvePromptIntent('discrete math', 'auto').target, 'community');
  assert.equal(resolvePromptIntent('machine learning cat-2', 'auto').target, 'community');
  assert.equal(resolvePromptIntent('data structures', 'auto').target, 'community');
  assert.equal(resolvePromptIntent('operating systems', 'auto').target, 'community');
});

test('Action intents route accurately (upload, mess, theme, settings, guide)', () => {
  assert.equal(resolvePromptIntent('upload a pyq paper', 'auto').action, 'upload-pyq');
  assert.equal(resolvePromptIntent('what is for lunch in mess', 'auto').action, 'scroll-mess');
  assert.equal(resolvePromptIntent('breakfast menu', 'auto').action, 'scroll-mess');
  assert.equal(resolvePromptIntent('mayuri dinner', 'auto').action, 'scroll-mess');

  const light = resolvePromptIntent('switch to light mode', 'auto');
  assert.equal(light.action, 'toggle-theme');
  assert.equal(light.query, 'light');

  const dark = resolvePromptIntent('dark mode', 'auto');
  assert.equal(dark.action, 'toggle-theme');
  assert.equal(dark.query, 'dark');

  assert.equal(resolvePromptIntent('change password', 'auto').action, 'open-settings');
  assert.equal(resolvePromptIntent('active devices', 'auto').action, 'open-settings');
  assert.equal(resolvePromptIntent('fresher guide', 'auto').target, 'guide');
});

test('Tool keywords route to Attendance & GPA Toolkit and Timetable', () => {
  assert.equal(resolvePromptIntent('calculate my 75% attendance', 'auto').target, 'toolkit');
  assert.equal(resolvePromptIntent('start pomodoro timer', 'auto').action, 'open-focus-studio');
  assert.equal(resolvePromptIntent('open focus studio', 'auto').target, 'toolkit');
  assert.equal(resolvePromptIntent('exam countdown', 'auto').action, 'open-focus-studio');
  assert.equal(resolvePromptIntent('syllabus readiness', 'auto').action, 'open-focus-studio');
  assert.equal(resolvePromptIntent('flashcards', 'auto').action, 'open-flashcards');
  assert.equal(resolvePromptIntent('flashcards', 'auto').target, 'toolkit');
  assert.equal(resolvePromptIntent('open revision deck', 'auto').action, 'open-flashcards');
  assert.equal(resolvePromptIntent('quiz cards for dbms', 'auto').action, 'open-flashcards');
  assert.equal(resolvePromptIntent('show my timetable', 'auto').target, 'timetable');
  assert.equal(resolvePromptIntent('open student chat', 'auto').target, 'chats');
  assert.equal(resolvePromptIntent('buy a cycle', 'auto').target, 'marketplace');
  assert.equal(resolvePromptIntent('hackathon internships', 'auto').target, 'opportunities');
  assert.equal(resolvePromptIntent('upcoming club events', 'auto').target, 'campus');
});

test('Forced modes override auto routing', () => {
  const pyqForced = resolvePromptIntent('hello world', 'pyq');
  assert.equal(pyqForced.target, 'community');
  assert.equal(pyqForced.query, 'hello world');

  const facForced = resolvePromptIntent('find cabin Sharma', 'faculty');
  assert.equal(facForced.target, 'faculty');
  assert.equal(facForced.query, 'Sharma');

  const searchForced = resolvePromptIntent('CSE2003', 'search');
  assert.equal(searchForced.action, 'command-palette');
  assert.equal(searchForced.query, 'CSE2003');
});

test('Unknown general keywords fall back to Command Palette with query preserved', () => {
  const general = resolvePromptIntent('Sharmila', 'auto');
  assert.equal(general.action, 'command-palette');
  assert.equal(general.query, 'Sharmila');
});
