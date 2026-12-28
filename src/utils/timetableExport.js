/**
 * RFC 5545 .ics calendar exporter and weekly workload/free-slot analytics
 * for the VIT Bhopal Timetable. Pure, zero-dependency, side-effect free.
 */

const DAY_NAMES = Object.freeze(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
const ICAL_BYDAY = Object.freeze(['', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']);

/**
 * Escapes text per RFC 5545 Section 3.3.11.
 * @param {unknown} str
 * @returns {string}
 */
export function escapeIcsText(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatIcsLocalDateTime(date, hhmm) {
  const [hStr, mStr] = String(hhmm || '00:00').split(':');
  return (
    `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}` +
    `T${pad2(Number(hStr) || 0)}${pad2(Number(mStr) || 0)}00`
  );
}

function formatIcsUtcStamp(date) {
  return (
    `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}` +
    `T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`
  );
}

function toMinutes(hhmm) {
  const [h, m] = String(hhmm || '0:0').split(':').map((v) => Number(v) || 0);
  return h * 60 + m;
}

/**
 * Generates an RFC 5545 compliant .ics calendar string for a student's timetable.
 *
 * @param {Array<{ slot?: string, courseCode?: string, course?: string, type?: string, room?: string, title?: string, faculty?: string }>} timetableEntries
 * @param {Record<string, { day: number, start: string, end: string }>} slotMapping
 * @param {{ referenceDate?: Date, weeks?: number, calendarName?: string }} [options]
 * @returns {string}
 */
export function generateTimetableIcs(timetableEntries, slotMapping, options = {}) {
  const referenceDate =
    options.referenceDate instanceof Date && !Number.isNaN(options.referenceDate.getTime())
      ? options.referenceDate
      : new Date();
  const weeks = Math.max(1, Math.min(52, Math.floor(Number(options.weeks) || 16)));
  const calendarName = options.calendarName || 'VIT Bhopal Timetable';

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//VIT Life//Timetable//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
    'X-WR-TIMEZONE:Asia/Kolkata',
  ];

  const dtStamp = formatIcsUtcStamp(referenceDate);
  const baseDay = referenceDate.getDay(); // 0=Sun..6=Sat
  const entries = Array.isArray(timetableEntries) ? timetableEntries : [];

  entries.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object' || !slotMapping) return;
    const slotKey = String(entry.slot || '').trim().toUpperCase();
    const slotInfo = slotMapping[slotKey];
    if (!slotInfo || !ICAL_BYDAY[slotInfo.day]) return;

    // Find the first occurrence of slotInfo.day on or after referenceDate
    const deltaDays = (slotInfo.day - baseDay + 7) % 7;
    const firstDate = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate() + deltaDays
    );

    const code = String(entry.courseCode || entry.course || 'CLASS').trim().toUpperCase();
    const type = String(entry.type || 'LT').trim().toUpperCase();
    const room = String(entry.room || '').trim();
    const title = String(entry.title || '').trim();
    const faculty = String(entry.faculty || '').trim();

    const summary = title ? `${code} - ${title} (${type})` : `${code} (${type})`;
    const descParts = [`Slot: ${slotKey}`, `Type: ${type}`];
    if (faculty) descParts.push(`Faculty: ${faculty}`);
    if (room) descParts.push(`Room: ${room}`);
    descParts.push('Exported from VIT Life');

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:vitlife-${slotKey}-${code.replace(/[^A-Z0-9]/g, '')}-${idx}@vitlife.vercel.app`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;TZID=Asia/Kolkata:${formatIcsLocalDateTime(firstDate, slotInfo.start)}`);
    lines.push(`DTEND;TZID=Asia/Kolkata:${formatIcsLocalDateTime(firstDate, slotInfo.end)}`);
    lines.push(`RRULE:FREQ=WEEKLY;COUNT=${weeks};BYDAY=${ICAL_BYDAY[slotInfo.day]}`);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    if (room) {
      lines.push(`LOCATION:${escapeIcsText(room)}`);
    }
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
    lines.push('END:VEVENT');
  });

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

/**
 * Computes weekly class-hour breakdown, busiest day, free slots, back-to-back
 * occupied slots, and the currently live slot code.
 *
 * @param {Array<{ slot?: string, courseCode?: string, course?: string }>} timetableEntries
 * @param {Record<string, { day: number, start: string, end: string }>} slotMapping
 * @param {Array<Array<string | null>>} gridSlotMap
 * @param {Date} [nowDate=new Date()]
 * @returns {{
 *   dailyHours: Array<{ dayIdx: number, dayName: string, classCount: number, hours: number }>,
 *   totalWeeklyHours: number,
 *   totalClasses: number,
 *   busiestDay: { dayIdx: number, dayName: string, classCount: number, hours: number } | null,
 *   freeSlotsByDay: string[][],
 *   totalFreeSlots: number,
 *   longFreeStreaks: Array<{ dayIdx: number, dayName: string, slots: string[] }>,
 *   liveSlotCode: string | null,
 *   backToBackSlots: Set<string>
 * }}
 */
export function computeTimetableAnalytics(timetableEntries, slotMapping, gridSlotMap, nowDate = new Date()) {
  const occupiedSlots = new Set();
  if (Array.isArray(timetableEntries)) {
    for (const entry of timetableEntries) {
      if (!entry || typeof entry !== 'object') continue;
      const key = String(entry.slot || '').trim().toUpperCase();
      if (key && slotMapping?.[key]) {
        occupiedSlots.add(key);
      }
    }
  }

  const dailyHours = DAY_NAMES.map((dayName, dayIdx) => {
    const row = Array.isArray(gridSlotMap?.[dayIdx]) ? gridSlotMap[dayIdx] : [];
    let classCount = 0;
    for (const slotCode of row) {
      if (slotCode && occupiedSlots.has(slotCode)) classCount++;
    }
    return {
      dayIdx,
      dayName,
      classCount,
      hours: Number((classCount * 1.5).toFixed(1)),
    };
  });

  const totalClasses = occupiedSlots.size;
  const totalWeeklyHours = Number(dailyHours.reduce((sum, d) => sum + d.hours, 0).toFixed(1));

  let busiestDay = null;
  for (const d of dailyHours) {
    if (d.classCount > 0 && (!busiestDay || d.classCount > busiestDay.classCount)) {
      busiestDay = d;
    }
  }

  const freeSlotsByDay = [];
  const longFreeStreaks = [];
  const backToBackSlots = new Set();
  let totalFreeSlots = 0;

  for (let dayIdx = 0; dayIdx < DAY_NAMES.length; dayIdx++) {
    const row = Array.isArray(gridSlotMap?.[dayIdx]) ? gridSlotMap[dayIdx] : [];
    const freeForDay = [];
    let currentStreak = [];

    for (let i = 0; i < row.length; i++) {
      const slotCode = row[i];
      if (!slotCode) continue;

      if (occupiedSlots.has(slotCode)) {
        if (currentStreak.length >= 2) {
          longFreeStreaks.push({ dayIdx, dayName: DAY_NAMES[dayIdx], slots: [...currentStreak] });
        }
        currentStreak = [];

        const prevSlot = i > 0 ? row[i - 1] : null;
        const nextSlot = i < row.length - 1 ? row[i + 1] : null;
        if ((prevSlot && occupiedSlots.has(prevSlot)) || (nextSlot && occupiedSlots.has(nextSlot))) {
          backToBackSlots.add(slotCode);
        }
      } else {
        freeForDay.push(slotCode);
        totalFreeSlots++;
        currentStreak.push(slotCode);
      }
    }

    if (currentStreak.length >= 2) {
      longFreeStreaks.push({ dayIdx, dayName: DAY_NAMES[dayIdx], slots: [...currentStreak] });
    }
    freeSlotsByDay.push(freeForDay);
  }

  let liveSlotCode = null;
  if (nowDate instanceof Date && !Number.isNaN(nowDate.getTime()) && slotMapping) {
    const jsDay = nowDate.getDay(); // 1=Mon..6=Sat
    if (jsDay >= 1 && jsDay <= 6) {
      const nowMins = nowDate.getHours() * 60 + nowDate.getMinutes();
      for (const [slotCode, info] of Object.entries(slotMapping)) {
        if (info.day !== jsDay) continue;
        const startMins = toMinutes(info.start);
        const endMins = toMinutes(info.end);
        if (nowMins >= startMins && nowMins < endMins) {
          liveSlotCode = slotCode;
          break;
        }
      }
    }
  }

  return {
    dailyHours,
    totalWeeklyHours,
    totalClasses,
    busiestDay,
    freeSlotsByDay,
    totalFreeSlots,
    longFreeStreaks,
    liveSlotCode,
    backToBackSlots,
  };
}
