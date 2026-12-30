import test from 'node:test';
import assert from 'node:assert/strict';
import {
  simulateCourseAttendance,
  computeLeaveImpact,
  computeExamCountdown,
  computeSyllabusReadiness,
  computeFocusStreakAndChart,
  solveTargetGrades,
} from './studyToolkit.js';

const TEST_SLOTS = {
  A11: { day: 1, start: '08:30', end: '10:00' },
  B11: { day: 1, start: '10:05', end: '11:35' },
  D11: { day: 2, start: '08:30', end: '10:00' },
  A12: { day: 3, start: '08:30', end: '10:00' },
};

test('simulateCourseAttendance handles safe skips, recovery counts, and empty totals', () => {
  const empty = simulateCourseAttendance(0, 0, 75, 0, 0);
  assert.equal(empty.pct, 100);
  assert.equal(empty.isSafe, true);
  assert.equal(empty.canSkip, 0);
  assert.equal(empty.mustAttend, 0);

  // 16/20 = 80% -> target 75% -> can skip 1 class (16/21 = 76.2%)
  const safe = simulateCourseAttendance(16, 20, 75, 0, 0);
  assert.equal(safe.pct, 80);
  assert.equal(safe.isSafe, true);
  assert.equal(safe.canSkip, 1);
  assert.equal(safe.mustAttend, 0);

  // Simulate missing 2 classes: 16/22 = 72.7%
  const afterMiss = simulateCourseAttendance(16, 20, 75, 0, 2);
  assert.equal(afterMiss.pct, 72.7);
  assert.equal(afterMiss.deltaPct, -7.3);
  assert.equal(afterMiss.isSafe, false);
  assert.equal(afterMiss.mustAttend, 2);

  // Simulate attending 4 classes from 10/16 (62.5%) -> 14/20 (70%)
  const afterAttend = simulateCourseAttendance(10, 16, 75, 4, 0);
  assert.equal(afterAttend.pct, 70);
  assert.equal(afterAttend.deltaPct, 7.5);
  assert.equal(afterAttend.isSafe, false);
  assert.equal(afterAttend.mustAttend, 4);
});

test('computeLeaveImpact flags newly endangered courses first and respects day selection', () => {
  const attendance = {
    CSE2001: { attended: 15, total: 19, target: 75 }, // 78.9%, 2 Mon+Wed classes -> 15/21 = 71.4% (crosses danger!)
    MAT2002: { attended: 18, total: 20, target: 75 }, // 90.0%, 1 Mon class -> 18/21 = 85.7% (stays safe)
    PHY1001: { attended: 10, total: 16, target: 75 }, // 62.5%, 1 Tue class -> not missed on Mon
  };
  const timetable = [
    { slot: 'A11', courseCode: 'CSE2001' },
    { slot: 'B11', courseCode: 'MAT2002' },
    { slot: 'D11', courseCode: 'PHY1001' },
    { slot: 'A12', courseCode: 'CSE2001' },
  ];

  const impact = computeLeaveImpact(attendance, timetable, TEST_SLOTS, [1, 3]);
  assert.equal(impact.length, 2);
  assert.equal(impact[0].code, 'CSE2001');
  assert.equal(impact[0].missedCount, 2);
  assert.equal(impact[0].crossesDanger, true);
  assert.equal(impact[0].safeAfter, false);
  assert.equal(impact[0].afterPct, 71.4);

  assert.equal(impact[1].code, 'MAT2002');
  assert.equal(impact[1].missedCount, 1);
  assert.equal(impact[1].crossesDanger, false);
  assert.equal(impact[1].safeAfter, true);

  assert.deepEqual(computeLeaveImpact(attendance, timetable, TEST_SLOTS, []), []);
});

test('computeExamCountdown accurately classifies today, tomorrow, soon, upcoming, and past', () => {
  const ref = new Date(2026, 11, 28, 10, 0, 0).getTime(); // Dec 28, 2026 10:00 AM local

  const today = computeExamCountdown('2026-12-28', ref);
  assert.equal(today.isToday, true);
  assert.equal(today.isPast, false);
  assert.equal(today.urgency, 'urgent');
  assert.equal(today.label, 'Today');

  const tomorrow = computeExamCountdown('2026-12-29', ref);
  assert.equal(tomorrow.daysLeft, 1);
  assert.equal(tomorrow.urgency, 'urgent');
  assert.equal(tomorrow.label, 'Tomorrow');

  const soon = computeExamCountdown('2027-01-02', ref);
  assert.equal(soon.daysLeft, 5);
  assert.equal(soon.urgency, 'soon');
  assert.match(soon.label, /^5d \d+h left$/);

  const upcoming = computeExamCountdown('2027-01-15', ref);
  assert.equal(upcoming.daysLeft, 18);
  assert.equal(upcoming.urgency, 'upcoming');

  const past = computeExamCountdown('2026-12-20', ref);
  assert.equal(past.isPast, true);
  assert.equal(past.urgency, 'past');
  assert.equal(past.label, 'Passed');
});

test('computeSyllabusReadiness computes exact 5-module percentage', () => {
  assert.deepEqual(computeSyllabusReadiness([]), { doneCount: 0, total: 5, pct: 0 });
  assert.deepEqual(computeSyllabusReadiness([true, false, true, true, false]), { doneCount: 3, total: 5, pct: 60 });
  assert.deepEqual(computeSyllabusReadiness([true, true, true, true, true, true]), { doneCount: 5, total: 5, pct: 100 });
});

test('computeFocusStreakAndChart aggregates minutes, streak, and 7-day chart', () => {
  const now = new Date(2026, 11, 28, 15, 0, 0);
  const dayIso = (offsetDays, hour = 11) => new Date(2026, 11, 28 - offsetDays, hour, 0, 0).toISOString();

  const sessions = [
    { id: '1', courseCode: 'CSE2001', minutes: 25, completedAt: dayIso(0, 9) },
    { id: '2', courseCode: 'MAT2002', minutes: 50, completedAt: dayIso(0, 14) },
    { id: '3', courseCode: 'CSE2001', minutes: 25, completedAt: dayIso(1, 16) },
    { id: '4', courseCode: 'DBMS', minutes: 30, completedAt: dayIso(2, 18) },
    { id: '5', courseCode: 'OLD', minutes: 45, completedAt: dayIso(5, 10) },
  ];

  const stats = computeFocusStreakAndChart(sessions, now);
  assert.equal(stats.todayMinutes, 75);
  assert.equal(stats.totalMinutes, 175);
  assert.equal(stats.currentStreakDays, 3);
  assert.equal(stats.last7Days.length, 7);
  assert.equal(stats.last7Days[6].label, 'Today');
  assert.equal(stats.last7Days[6].minutes, 75);
  assert.equal(stats.last7Days[5].minutes, 25);
  assert.equal(stats.last7Days[4].minutes, 30);
  assert.equal(stats.last7Days[1].minutes, 45);
  assert.equal(stats.last7Days[0].minutes, 0);

  // Streak continues from yesterday if today has no session yet
  const yestOnly = computeFocusStreakAndChart(sessions.slice(2), now);
  assert.equal(yestOnly.todayMinutes, 0);
  assert.equal(yestOnly.currentStreakDays, 2);
});

test('solveTargetGrades computes achievable minimum grades without mutating input', () => {
  const original = [
    { id: 'c1', code: 'CSE2001', credits: 4, grade: 'E' },
    { id: 'c2', code: 'MAT2002', credits: 3, grade: 'E' },
    { id: 'c3', code: 'HUM1001', credits: 2, grade: 'E' },
  ];
  const snapshot = JSON.stringify(original);

  const solved = solveTargetGrades(original, 8.0, 40, 8.2);
  assert.equal(JSON.stringify(original), snapshot); // immutable
  assert.equal(solved.achievable, true);
  assert.ok(solved.projectedCgpa >= 8.195);
  assert.ok(solved.courses.every((c) => ['E', 'D', 'C', 'B', 'A', 'S'].includes(c.grade)));

  // Unreachable target (above all-S max)
  const impossible = solveTargetGrades(original, 7.0, 60, 9.5);
  assert.equal(impossible.achievable, false);
  assert.ok(impossible.courses.every((c) => c.grade === 'S'));
  assert.equal(impossible.projectedCgpa, impossible.maxPossibleCgpa);

  // Freshman semester 1 (0 completed credits)
  const fresh = solveTargetGrades(
    [
      { id: 'f1', code: 'CSE1001', credits: 4, grade: 'C' },
      { id: 'f2', code: 'MAT1001', credits: 4, grade: 'C' },
    ],
    0,
    0,
    8.5
  );
  assert.equal(fresh.achievable, true);
  assert.ok(fresh.projectedCgpa >= 8.5);
  assert.equal(fresh.requiredSemGpa, 8.5);
});
