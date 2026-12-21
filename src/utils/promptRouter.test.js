import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePromptIntent } from './promptRouter.js';

test('Course codes route straight to PYQ Hub with normalized code', () => {
  const res = resolvePromptIntent('find cse 2003 cat-1 paper', 'auto');
  assert.equal(res.action, 'navigate');
  assert.equal(res.target, 'community');
  assert.equal(res.query, 'CSE2003');
});

test('Faculty cabin queries route to Faculty Directory with clean query', () => {
  const res = resolvePromptIntent('where is cabin AB1', 'auto');
  assert.equal(res.action, 'navigate');
  assert.equal(res.target, 'faculty');
  assert.equal(res.query, 'AB1');
});

test('Tool keywords route to Attendance & GPA Toolkit and Timetable', () => {
  assert.equal(resolvePromptIntent('calculate my 75% attendance', 'auto').target, 'toolkit');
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

  const searchForced = resolvePromptIntent('CSE2003', 'search');
  assert.equal(searchForced.action, 'command-palette');
  assert.equal(searchForced.query, 'CSE2003');
});

test('Unknown general keywords fall back to Command Palette with query preserved', () => {
  const res = resolvePromptIntent('Dr. Sharma', 'auto');
  assert.equal(res.target, 'faculty');

  const general = resolvePromptIntent('Sharmila', 'auto');
  assert.equal(general.action, 'command-palette');
  assert.equal(general.query, 'Sharmila');
});
