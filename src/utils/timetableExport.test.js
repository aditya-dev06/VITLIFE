import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeIcsText,
  generateTimetableIcs,
  computeTimetableAnalytics,
} from './timetableExport.js';
import { SLOT_MAPPING, GRID_SLOT_MAP } from './timetableConstants.js';

test('escapeIcsText escapes backslash, semicolon, comma, and newlines per RFC 5545', () => {
  assert.equal(escapeIcsText('AB-127, Floor 1; Block A\\B\nLine 2'), 'AB-127\\, Floor 1\\; Block A\\\\B\\nLine 2');
  assert.equal(escapeIcsText(''), '');
  assert.equal(escapeIcsText(null), '');
});

test('generateTimetableIcs emits valid RFC 5545 CRLF VCALENDAR with weekly recurrence', () => {
  const entries = [
    { slot: 'A11', courseCode: 'CSE2001', type: 'LT', room: 'AB-127' },
    { slot: 'D11', courseCode: 'MAT2002', type: 'LTP', room: 'AB-204, Wing B', title: 'Discrete Math; Sec A' },
    { slot: 'ZZ9', courseCode: 'INVALID', type: 'LT', room: 'NOPE' },
  ];

  // Monday, Dec 28, 2026
  const ref = new Date(2026, 11, 28, 8, 0, 0);
  const ics = generateTimetableIcs(entries, SLOT_MAPPING, { referenceDate: ref, weeks: 16 });

  assert.equal(ics.includes('\r\n'), true);
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /\r\nEND:VCALENDAR\r\n$/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.ok(ics.includes('X-WR-TIMEZONE:Asia/Kolkata'));
  assert.ok(ics.includes('DTSTART;TZID=Asia/Kolkata:20261228T083000'));
  assert.ok(ics.includes('DTEND;TZID=Asia/Kolkata:20261228T100000'));
  assert.ok(ics.includes('RRULE:FREQ=WEEKLY;COUNT=16;BYDAY=MO'));
  assert.ok(ics.includes('DTSTART;TZID=Asia/Kolkata:20261229T083000'));
  assert.ok(ics.includes('RRULE:FREQ=WEEKLY;COUNT=16;BYDAY=TU'));
  assert.ok(ics.includes('LOCATION:AB-204\\, Wing B'));
  assert.ok(ics.includes('SUMMARY:MAT2002 - Discrete Math\\; Sec A (LTP)'));
});

test('computeTimetableAnalytics calculates hours, busiest day, free streaks, back-to-back, and live slot', () => {
  const entries = [
    { slot: 'A11', courseCode: 'CSE2001' }, // Mon 08:30-10:00
    { slot: 'B11', courseCode: 'CSE2004' }, // Mon 10:05-11:35 (back-to-back with A11)
    { slot: 'D11', courseCode: 'MAT2002' }, // Tue 08:30-10:00
  ];

  // Mon 09:00 -> A11 should be live
  const monMorning = new Date(2026, 11, 28, 9, 0, 0);
  const stats = computeTimetableAnalytics(entries, SLOT_MAPPING, GRID_SLOT_MAP, monMorning);

  assert.equal(stats.totalClasses, 3);
  assert.equal(stats.totalWeeklyHours, 4.5);
  assert.equal(stats.busiestDay?.dayName, 'Monday');
  assert.equal(stats.busiestDay?.classCount, 2);
  assert.equal(stats.liveSlotCode, 'A11');
  assert.equal(stats.backToBackSlots.has('A11'), true);
  assert.equal(stats.backToBackSlots.has('B11'), true);
  assert.equal(stats.backToBackSlots.has('D11'), false);
  assert.equal(stats.totalFreeSlots, 42 - 3);
  assert.ok(stats.longFreeStreaks.some((s) => s.dayName === 'Monday' && s.slots.includes('C11') && s.slots.includes('A21')));

  // Sunday -> no live slot
  const sunday = new Date(2026, 11, 27, 9, 0, 0);
  const sunStats = computeTimetableAnalytics(entries, SLOT_MAPPING, GRID_SLOT_MAP, sunday);
  assert.equal(sunStats.liveSlotCode, null);
});
