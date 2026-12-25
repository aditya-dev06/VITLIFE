import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveMessageDate,
  getLocalDayKey,
  formatChatDateDivider,
} from './chatDateLabels.js';

test('resolveMessageDate prefers ISO rawTimestamp, ignores clock-only strings, and falls back to msg_ ID epoch', () => {
  const iso = '2026-12-24T18:30:00.000Z';
  assert.equal(
    resolveMessageDate({ timestamp: '03:59 AM', rawTimestamp: iso })?.toISOString(),
    iso
  );

  // Clock-only timestamp without rawTimestamp falls back to msg_<epoch> id
  const epoch = Date.UTC(2026, 11, 20, 10, 0, 0);
  assert.equal(
    resolveMessageDate({ id: `msg_${epoch}_ab12cd34`, timestamp: '03:59 AM' })?.getTime(),
    epoch
  );

  // Clock-only without any full date returns null (never wrongly treats as Today)
  assert.equal(resolveMessageDate({ id: 'temp_123', timestamp: '03:59 AM' }), null);
  assert.equal(resolveMessageDate({ id: 'temp_123', timestamp: 'Just now' }), null);
  assert.equal(resolveMessageDate(null), null);

  // createdAt fallback works
  assert.equal(
    resolveMessageDate({ createdAt: iso })?.toISOString(),
    iso
  );
});

test('getLocalDayKey returns YYYY-MM-DD in local time', () => {
  const d = new Date(2026, 11, 5, 23, 59, 0);
  assert.equal(getLocalDayKey(d), '2026-12-05');
  assert.equal(getLocalDayKey(new Date('invalid')), null);
});

test('formatChatDateDivider produces Today, Yesterday, weekday, and date labels accurately', () => {
  // Saturday, 26 Dec 2026, 04:20 local
  const now = new Date(2026, 11, 26, 4, 20, 0);

  // Same calendar day (even 4 hours earlier at 00:05)
  assert.equal(formatChatDateDivider(new Date(2026, 11, 26, 0, 5, 0), now), 'Today');

  // Yesterday (even just 5 hours ago at 23:55 on Dec 25!)
  assert.equal(formatChatDateDivider(new Date(2026, 11, 25, 23, 55, 0), now), 'Yesterday');

  // 2 days ago (Thursday Dec 24)
  assert.equal(formatChatDateDivider(new Date(2026, 11, 24, 15, 0, 0), now), 'Thursday');

  // 6 days ago (Sunday Dec 20)
  assert.equal(formatChatDateDivider(new Date(2026, 11, 20, 9, 0, 0), now), 'Sunday');

  // 7 days ago, same year (19 Dec)
  assert.equal(formatChatDateDivider(new Date(2026, 11, 19, 12, 0, 0), now), '19 Dec');

  // Previous year (15 Nov 2025)
  assert.equal(formatChatDateDivider(new Date(2025, 10, 15, 12, 0, 0), now), '15 Nov 2025');

  // Invalid
  assert.equal(formatChatDateDivider(null, now), null);
});
