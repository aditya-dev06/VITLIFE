/**
 * Pure study, attendance simulation, leave-impact, exam countdown,
 * syllabus readiness, and focus-streak analytics helpers for VIT Life.
 * Zero side effects and zero external dependencies.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const SHORT_DAY_LABELS = Object.freeze(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);

/**
 * Formats a Date as a local calendar day key (YYYY-MM-DD).
 * @param {Date} date
 * @returns {string}
 */
function toLocalDayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Simulates a course's attendance after hypothetically attending or missing classes.
 *
 * @param {number} attended
 * @param {number} total
 * @param {number} [targetPct=75]
 * @param {number} [attendDelta=0]
 * @param {number} [missDelta=0]
 * @returns {{
 *   attended: number,
 *   total: number,
 *   pct: number,
 *   basePct: number,
 *   deltaPct: number,
 *   isSafe: boolean,
 *   canSkip: number,
 *   mustAttend: number
 * }}
 */
export function simulateCourseAttendance(attended, total, targetPct = 75, attendDelta = 0, missDelta = 0) {
  const safeBaseTotal = Math.max(0, Math.floor(Number(total) || 0));
  const safeBaseAttended = Math.min(safeBaseTotal, Math.max(0, Math.floor(Number(attended) || 0)));
  const safeTargetPct = Math.min(100, Math.max(1, Number(targetPct) || 75));
  const t = safeTargetPct / 100;

  const basePct = safeBaseTotal > 0 ? (safeBaseAttended / safeBaseTotal) * 100 : 100;

  const addAttend = Math.max(0, Math.floor(Number(attendDelta) || 0));
  const addMiss = Math.max(0, Math.floor(Number(missDelta) || 0));

  const nextAttended = safeBaseAttended + addAttend;
  const nextTotal = safeBaseTotal + addAttend + addMiss;
  const nextPct = nextTotal > 0 ? (nextAttended / nextTotal) * 100 : 100;
  const deltaPct = Number((nextPct - basePct).toFixed(1));
  const isSafe = nextPct >= safeTargetPct;

  let canSkip = 0;
  let mustAttend = 0;

  if (nextTotal > 0) {
    if (isSafe) {
      canSkip = Math.max(0, Math.floor((nextAttended - t * nextTotal) / t));
    } else if (t >= 1) {
      mustAttend = Infinity;
    } else {
      mustAttend = Math.max(1, Math.ceil((t * nextTotal - nextAttended) / (1 - t)));
    }
  }

  return {
    attended: nextAttended,
    total: nextTotal,
    pct: Number(nextPct.toFixed(1)),
    basePct: Number(basePct.toFixed(1)),
    deltaPct,
    isSafe,
    canSkip,
    mustAttend,
  };
}

/**
 * Computes attendance impact for every tracked course if a student skips all
 * classes scheduled on `selectedDays` (day numbers 1=Mon .. 6=Sat).
 * Newly-endangered courses (crossing below target) are sorted first.
 *
 * @param {Record<string, { attended?: number, total?: number, target?: number }>} attendanceMap
 * @param {Array<{ slot?: string, courseCode?: string, course?: string }>} timetableEntries
 * @param {Record<string, { day: number, start: string, end: string }>} slotMapping
 * @param {number[]} selectedDays
 * @returns {Array<{
 *   code: string,
 *   missedCount: number,
 *   beforePct: number,
 *   afterPct: number,
 *   deltaPct: number,
 *   target: number,
 *   crossesDanger: boolean,
 *   safeAfter: boolean
 * }>}
 */
export function computeLeaveImpact(attendanceMap, timetableEntries, slotMapping, selectedDays) {
  if (!attendanceMap || typeof attendanceMap !== 'object') return [];
  if (!Array.isArray(timetableEntries) || !slotMapping || !Array.isArray(selectedDays) || selectedDays.length === 0) {
    return [];
  }

  const daySet = new Set(
    selectedDays
      .map((d) => Number(d))
      .filter((d) => Number.isInteger(d) && d >= 1 && d <= 6)
  );
  if (daySet.size === 0) return [];

  const missedCounts = new Map();
  for (const entry of timetableEntries) {
    if (!entry || typeof entry !== 'object') continue;
    const slotKey = String(entry.slot || '').trim().toUpperCase();
    const slotInfo = slotMapping[slotKey];
    if (!slotInfo || !daySet.has(slotInfo.day)) continue;
    const code = String(entry.courseCode || entry.course || '').trim().toUpperCase();
    if (!code) continue;
    missedCounts.set(code, (missedCounts.get(code) || 0) + 1);
  }

  const results = [];
  for (const [rawCode, stat] of Object.entries(attendanceMap)) {
    const code = String(rawCode || '').trim().toUpperCase();
    const missedCount = missedCounts.get(code) || 0;
    if (!code || missedCount === 0 || !stat || typeof stat !== 'object') continue;

    const target = Math.min(100, Math.max(50, Number(stat.target) || 75));
    const beforeSim = simulateCourseAttendance(stat.attended, stat.total, target, 0, 0);
    const afterSim = simulateCourseAttendance(stat.attended, stat.total, target, 0, missedCount);

    const crossesDanger = beforeSim.isSafe && !afterSim.isSafe;
    results.push({
      code,
      missedCount,
      beforePct: beforeSim.pct,
      afterPct: afterSim.pct,
      deltaPct: Number((afterSim.pct - beforeSim.pct).toFixed(1)),
      target,
      crossesDanger,
      safeAfter: afterSim.isSafe,
    });
  }

  results.sort((a, b) => {
    if (a.crossesDanger !== b.crossesDanger) return a.crossesDanger ? -1 : 1;
    if (a.safeAfter !== b.safeAfter) return a.safeAfter ? 1 : -1;
    if (a.deltaPct !== b.deltaPct) return a.deltaPct - b.deltaPct;
    return a.code.localeCompare(b.code);
  });

  return results;
}

/**
 * Computes human-friendly exam countdown and urgency level from a YYYY-MM-DD or ISO string.
 *
 * @param {string} dateIso
 * @param {number} [nowMs=Date.now()]
 * @returns {{
 *   daysLeft: number,
 *   hoursLeft: number,
 *   isPast: boolean,
 *   isToday: boolean,
 *   urgency: 'urgent' | 'soon' | 'upcoming' | 'past',
 *   label: string
 * }}
 */
export function computeExamCountdown(dateIso, nowMs = Date.now()) {
  if (!dateIso || typeof dateIso !== 'string') {
    return { daysLeft: 0, hoursLeft: 0, isPast: true, isToday: false, urgency: 'past', label: 'No date' };
  }

  const trimmed = dateIso.trim();
  let targetMs;
  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]) - 1;
    const day = Number(ymdMatch[3]);
    // Use local 09:00 AM exam start (or end-of-day check for "Today")
    targetMs = new Date(year, month, day, 23, 59, 59, 999).getTime();
    const nowDate = new Date(nowMs);
    const isSameLocalDay =
      nowDate.getFullYear() === year &&
      nowDate.getMonth() === month &&
      nowDate.getDate() === day;

    if (isSameLocalDay) {
      return {
        daysLeft: 0,
        hoursLeft: Math.max(0, Math.floor((targetMs - nowMs) / HOUR_MS)),
        isPast: false,
        isToday: true,
        urgency: 'urgent',
        label: 'Today',
      };
    }

    const startOfToday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
    const startOfTarget = new Date(year, month, day).getTime();
    const dayDiff = Math.round((startOfTarget - startOfToday) / DAY_MS);

    if (dayDiff < 0) {
      return { daysLeft: dayDiff, hoursLeft: 0, isPast: true, isToday: false, urgency: 'past', label: 'Passed' };
    }

    const hoursRemaining = Math.max(0, Math.floor((startOfTarget + 9 * HOUR_MS - nowMs) / HOUR_MS));
    const daysLeft = dayDiff;
    const hoursLeft = hoursRemaining % 24;
    const urgency = daysLeft <= 2 ? 'urgent' : daysLeft <= 7 ? 'soon' : 'upcoming';
    const label = daysLeft === 1 ? 'Tomorrow' : `${daysLeft}d ${hoursLeft}h left`;

    return { daysLeft, hoursLeft, isPast: false, isToday: false, urgency, label };
  }

  targetMs = Date.parse(trimmed);
  if (Number.isNaN(targetMs)) {
    return { daysLeft: 0, hoursLeft: 0, isPast: true, isToday: false, urgency: 'past', label: 'Invalid date' };
  }

  const diffMs = targetMs - nowMs;
  if (diffMs < 0) {
    return { daysLeft: Math.floor(diffMs / DAY_MS), hoursLeft: 0, isPast: true, isToday: false, urgency: 'past', label: 'Passed' };
  }

  const totalHours = Math.floor(diffMs / HOUR_MS);
  const daysLeft = Math.floor(totalHours / 24);
  const hoursLeft = totalHours % 24;
  const nowDate = new Date(nowMs);
  const targetDate = new Date(targetMs);
  const isToday = toLocalDayKey(nowDate) === toLocalDayKey(targetDate);
  const urgency = isToday || daysLeft <= 2 ? 'urgent' : daysLeft <= 7 ? 'soon' : 'upcoming';
  const label = isToday
    ? (hoursLeft > 0 ? `Today · ${hoursLeft}h` : 'Today')
    : `${daysLeft}d ${hoursLeft}h left`;

  return { daysLeft, hoursLeft, isPast: false, isToday, urgency, label };
}

/**
 * Computes readiness percentage across VIT's standard 5-module syllabus.
 *
 * @param {boolean[]} [modulesCompleted=[]]
 * @returns {{ doneCount: number, total: number, pct: number }}
 */
export function computeSyllabusReadiness(modulesCompleted = []) {
  const total = 5;
  const list = Array.isArray(modulesCompleted) ? modulesCompleted.slice(0, total) : [];
  let doneCount = 0;
  for (let i = 0; i < total; i++) {
    if (list[i] === true) doneCount++;
  }
  return {
    doneCount,
    total,
    pct: Math.round((doneCount / total) * 100),
  };
}

/**
 * Computes today's focused minutes, total minutes, consecutive-day streak,
 * and a 7-day bar chart series (oldest -> newest) in local calendar time.
 *
 * @param {Array<{ id?: string, courseCode?: string, minutes?: number, completedAt?: string }>} [sessions=[]]
 * @param {Date} [nowDate=new Date()]
 * @returns {{
 *   todayMinutes: number,
 *   totalMinutes: number,
 *   currentStreakDays: number,
 *   last7Days: Array<{ dayKey: string, label: string, minutes: number }>
 * }}
 */
export function computeFocusStreakAndChart(sessions = [], nowDate = new Date()) {
  const ref = nowDate instanceof Date && !Number.isNaN(nowDate.getTime()) ? nowDate : new Date();
  const safeSessions = Array.isArray(sessions) ? sessions : [];

  const minutesByDay = new Map();
  let totalMinutes = 0;

  for (const s of safeSessions) {
    if (!s || typeof s !== 'object') continue;
    const mins = Math.max(0, Number(s.minutes) || 0);
    if (mins <= 0) continue;
    const d = s.completedAt ? new Date(s.completedAt) : null;
    if (!d || Number.isNaN(d.getTime())) continue;
    const key = toLocalDayKey(d);
    minutesByDay.set(key, (minutesByDay.get(key) || 0) + mins);
    totalMinutes += mins;
  }

  const todayKey = toLocalDayKey(ref);
  const todayMinutes = minutesByDay.get(todayKey) || 0;

  // Streak: consecutive local calendar days ending today (or yesterday if none today yet)
  let currentStreakDays = 0;
  const cursor = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  if ((minutesByDay.get(toLocalDayKey(cursor)) || 0) === 0) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while ((minutesByDay.get(toLocalDayKey(cursor)) || 0) > 0) {
    currentStreakDays++;
    cursor.setDate(cursor.getDate() - 1);
    if (currentStreakDays > 3650) break;
  }

  // Build last 7 days oldest -> newest
  const last7Days = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - offset);
    const dayKey = toLocalDayKey(d);
    last7Days.push({
      dayKey,
      label: offset === 0 ? 'Today' : SHORT_DAY_LABELS[d.getDay()],
      minutes: Math.round(minutesByDay.get(dayKey) || 0),
    });
  }

  return {
    todayMinutes: Math.round(todayMinutes),
    totalMinutes: Math.round(totalMinutes),
    currentStreakDays,
    last7Days,
  };
}
