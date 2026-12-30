import { useState, useMemo, useRef, useEffect } from 'react';
import {
  Calculator,
  CheckCircle2,
  Plus,
  RefreshCw,
  Trash2,
  GraduationCap,
  Timer,
  CalendarDays,
  SlidersHorizontal,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Layers,
  Sparkles,
} from 'lucide-react';
import { useToast } from '../hooks/useToast';
import { SLOT_MAPPING } from '../utils/timetableConstants';
import { simulateCourseAttendance, computeLeaveImpact, solveTargetGrades } from '../utils/studyToolkit';
import StudyFocusStudio from './StudyFocusStudio';
import FlashcardDeck from './FlashcardDeck';
import './AcademicToolkit.css';

const LEAVE_DAY_CHIPS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
];

const VALID_TOOLKIT_TABS = new Set(['attendance', 'gpa', 'focus', 'flashcards']);

const GRADE_POINTS = {
  S: 10,
  A: 9,
  B: 8,
  C: 7,
  D: 6,
  E: 5,
  F: 0
};

const ATTENDANCE_STORAGE_KEY = 'vit_attendance_v1';
const GPA_STORAGE_KEY = 'vit_gpa_v1';

const DEFAULT_GPA_STATE = {
  currentCgpa: 8.2,
  completedCredits: 60,
  targetCgpa: 8.5,
  courses: [
    { id: 'c1', code: 'CSE2001', name: 'Data Structures & Algorithms', credits: 4, grade: 'S' },
    { id: 'c2', code: 'CSE2004', name: 'Database Management Systems', credits: 4, grade: 'A' },
    { id: 'c3', code: 'MAT2002', name: 'Discrete Mathematics', credits: 3, grade: 'A' }
  ]
};

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export default function AcademicToolkit({ user, onSaveProfileData, onNavigate }) {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState(() => {
    try {
      const saved = sessionStorage.getItem('vitlife_toolkit_tab');
      if (saved && VALID_TOOLKIT_TABS.has(saved)) {
        sessionStorage.removeItem('vitlife_toolkit_tab');
        return saved;
      }
    } catch { /* ignore storage error */ }
    return 'attendance';
  });

  // Listen for direct tab switches dispatched by FrozenPromptBar / CommandPalette
  useEffect(() => {
    const onTabSwitch = (e) => {
      const next = e?.detail;
      if (typeof next === 'string' && VALID_TOOLKIT_TABS.has(next)) {
        setSubTab(next);
        try { sessionStorage.removeItem('vitlife_toolkit_tab'); } catch { /* ignore */ }
      }
    };
    window.addEventListener('vitlife-toolkit-tab', onTabSwitch);
    return () => window.removeEventListener('vitlife-toolkit-tab', onTabSwitch);
  }, []);

  const [showLeavePlanner, setShowLeavePlanner] = useState(false);
  const [leaveDays, setLeaveDays] = useState([]);
  const [openSimulators, setOpenSimulators] = useState({});
  const [simDeltas, setSimDeltas] = useState({});

  const [attendance, setAttendance] = useState(() => {
    if (user?.attendance && Object.keys(user.attendance).length > 0) return user.attendance;
    return loadJson(ATTENDANCE_STORAGE_KEY, {});
  });

  const [gpaState, setGpaState] = useState(() => {
    if (user?.gpaHistory && Array.isArray(user.gpaHistory.courses) && user.gpaHistory.courses.length > 0) {
      return user.gpaHistory;
    }
    return loadJson(GPA_STORAGE_KEY, DEFAULT_GPA_STATE);
  });

  const [newCourseCode, setNewCourseCode] = useState('');
  const [newAttended, setNewAttended] = useState('0');
  const [newTotal, setNewTotal] = useState('0');
  const [newTarget, setNewTarget] = useState('75');

  // Sync from user profile when authenticated data arrives (without setState-in-effect)
  const prevAttRef = useRef(user?.attendance);
  if (user?.attendance !== prevAttRef.current) {
    prevAttRef.current = user?.attendance;
    if (user?.attendance && Object.keys(user.attendance).length > 0) {
      setAttendance(user.attendance);
    }
  }
  const prevGpaRef = useRef(user?.gpaHistory);
  if (user?.gpaHistory !== prevGpaRef.current) {
    prevGpaRef.current = user?.gpaHistory;
    if (user?.gpaHistory?.courses?.length > 0) {
      setGpaState(user.gpaHistory);
    }
  }

  const persistAttendance = (nextAttendance) => {
    setAttendance(nextAttendance);
    try {
      localStorage.setItem(ATTENDANCE_STORAGE_KEY, JSON.stringify(nextAttendance));
    } catch { /* ignore storage error */ }
    if (user && !user.isGuest && onSaveProfileData) {
      onSaveProfileData({ attendance: nextAttendance });
    }
  };

  const persistGpa = (nextGpa) => {
    setGpaState(nextGpa);
    try {
      localStorage.setItem(GPA_STORAGE_KEY, JSON.stringify(nextGpa));
    } catch { /* ignore storage error */ }
    if (user && !user.isGuest && onSaveProfileData) {
      onSaveProfileData({ gpaHistory: nextGpa });
    }
  };

  const handleSyncFromTimetable = () => {
    const timetable = Array.isArray(user?.timetable) ? user.timetable : [];
    const uniqueCodes = [];
    for (const entry of timetable) {
      const code = String(entry?.courseCode || entry?.course || '').trim().toUpperCase();
      if (code && !uniqueCodes.includes(code)) {
        uniqueCodes.push(code);
      }
    }
    if (uniqueCodes.length === 0) {
      showToast('No courses found in your Timetable yet. Add your VTOP schedule first!', 'info');
      return;
    }
    const next = { ...attendance };
    let added = 0;
    for (const code of uniqueCodes) {
      if (!next[code]) {
        next[code] = { attended: 0, total: 0, target: 75 };
        added++;
      }
    }
    persistAttendance(next);
    showToast(added > 0 ? `Imported ${added} course(s) from your timetable` : 'All timetable courses are already tracked', 'success');
  };

  const handleAddAttendanceCourse = (e) => {
    e.preventDefault();
    const code = newCourseCode.trim().toUpperCase();
    if (!code) return;
    const total = Math.max(0, parseInt(newTotal, 10) || 0);
    const attended = Math.min(total, Math.max(0, parseInt(newAttended, 10) || 0));
    const target = Math.min(100, Math.max(50, parseInt(newTarget, 10) || 75));

    const next = {
      ...attendance,
      [code]: { attended, total, target }
    };
    persistAttendance(next);
    setNewCourseCode('');
    setNewAttended('0');
    setNewTotal('0');
    showToast(`Added ${code} to Attendance Tracker`, 'success');
  };

  const adjustAttendance = (code, attendedDelta, totalDelta) => {
    const curr = attendance[code] || { attended: 0, total: 0, target: 75 };
    const nextTotal = Math.max(0, curr.total + totalDelta);
    const nextAttended = Math.min(nextTotal, Math.max(0, curr.attended + attendedDelta));
    persistAttendance({
      ...attendance,
      [code]: { ...curr, attended: nextAttended, total: nextTotal }
    });
  };

  const updateCourseTarget = (code, targetVal) => {
    const curr = attendance[code];
    if (!curr) return;
    persistAttendance({
      ...attendance,
      [code]: { ...curr, target: Math.min(100, Math.max(50, parseInt(targetVal, 10) || 75)) }
    });
  };

  const deleteAttendanceCourse = (code) => {
    const next = { ...attendance };
    delete next[code];
    persistAttendance(next);
  };

  const attendanceEntries = Object.entries(attendance);

  const leaveImpact = useMemo(
    () => computeLeaveImpact(attendance, user?.timetable || [], SLOT_MAPPING, leaveDays),
    [attendance, user?.timetable, leaveDays]
  );

  const toggleLeaveDay = (dayNum) => {
    setLeaveDays((prev) =>
      prev.includes(dayNum) ? prev.filter((d) => d !== dayNum) : [...prev, dayNum]
    );
  };

  const applyWhatIfDelta = (code, delta) => {
    if (!delta) return;
    const curr = attendance[code] || { attended: 0, total: 0, target: 75 };
    const attendDelta = delta > 0 ? delta : 0;
    const missDelta = delta < 0 ? Math.abs(delta) : 0;
    const nextSim = simulateCourseAttendance(curr.attended, curr.total, curr.target, attendDelta, missDelta);
    persistAttendance({
      ...attendance,
      [code]: { ...curr, attended: nextSim.attended, total: nextSim.total },
    });
    setSimDeltas((prev) => ({ ...prev, [code]: 0 }));
    showToast(`Applied ${delta > 0 ? `+${delta} attended` : `${Math.abs(delta)} missed`} to ${code}`, 'success');
  };

  const summaryKpis = useMemo(() => {
    let totalClasses = 0;
    let totalAttended = 0;
    let safeCount = 0;
    let riskCount = 0;

    for (const [, stat] of attendanceEntries) {
      totalClasses += stat.total || 0;
      totalAttended += stat.attended || 0;
      const pct = stat.total > 0 ? (stat.attended / stat.total) * 100 : 100;
      if (pct >= (stat.target || 75)) safeCount++;
      else riskCount++;
    }

    const overallPct = totalClasses > 0 ? ((totalAttended / totalClasses) * 100).toFixed(1) : '--';
    return { overallPct, safeCount, riskCount };
  }, [attendanceEntries]);

  const computeBunkGuidance = (attended, total, targetPct) => {
    const t = (targetPct || 75) / 100;
    if (total === 0) return { safe: true, text: 'No classes logged yet. Tap Attended or Missed to start.' };
    const pct = (attended / total) * 100;
    if (pct >= targetPct) {
      const canSkip = Math.max(0, Math.floor((attended - t * total) / t));
      return {
        safe: true,
        text: canSkip > 0
          ? `Safe to skip ${canSkip} more ${canSkip === 1 ? 'class' : 'classes'} and stay above ${targetPct}%`
          : `Right on ${targetPct}% border. Attend the next class to build margin.`
      };
    }
    const mustAttend = Math.max(1, Math.ceil((t * total - attended) / Math.max(0.01, 1 - t)));
    return {
      safe: false,
      text: `Attend the next ${mustAttend} ${mustAttend === 1 ? 'class' : 'classes'} straight to reach ${targetPct}%`
    };
  };

  // GPA calculations
  const gpaMetrics = useMemo(() => {
    const courses = gpaState.courses || [];
    let semCredits = 0;
    let weightedPts = 0;
    for (const c of courses) {
      const cr = Math.max(0, Number(c.credits) || 0);
      const pts = GRADE_POINTS[c.grade] ?? 0;
      semCredits += cr;
      weightedPts += cr * pts;
    }
    const semGpa = semCredits > 0 ? weightedPts / semCredits : 0;
    const prevCredits = Math.max(0, Number(gpaState.completedCredits) || 0);
    const prevCgpa = Math.min(10, Math.max(0, Number(gpaState.currentCgpa) || 0));
    const totalCredits = prevCredits + semCredits;
    const projectedCgpa = totalCredits > 0 ? ((prevCgpa * prevCredits) + weightedPts) / totalCredits : semGpa;

    const target = Math.min(10, Math.max(0, Number(gpaState.targetCgpa) || 0));
    const requiredSemGpa = semCredits > 0
      ? ((target * totalCredits) - (prevCgpa * prevCredits)) / semCredits
      : 0;

    return {
      semCredits,
      semGpa: semGpa.toFixed(2),
      projectedCgpa: projectedCgpa.toFixed(2),
      requiredSemGpa: requiredSemGpa.toFixed(2),
      isAchievable: requiredSemGpa <= 10
    };
  }, [gpaState]);

  const handleImportGpaCourses = () => {
    const timetable = Array.isArray(user?.timetable) ? user.timetable : [];
    const seen = new Set((gpaState.courses || []).map(c => (c.code || '').toUpperCase()));
    const extra = [];
    for (const entry of timetable) {
      const code = String(entry?.courseCode || entry?.course || '').trim().toUpperCase();
      if (code && !seen.has(code)) {
        seen.add(code);
        extra.push({ id: `tt_${code}_${Date.now()}`, code, name: entry?.title || code, credits: 3, grade: 'A' });
      }
    }
    if (extra.length === 0) {
      showToast('No new timetable courses available to import', 'info');
      return;
    }
    persistGpa({ ...gpaState, courses: [...(gpaState.courses || []), ...extra] });
    showToast(`Imported ${extra.length} course(s) into GPA planner`, 'success');
  };

  const handleAutoSolveGrades = () => {
    const courses = gpaState.courses || [];
    if (courses.length === 0) {
      showToast('Add at least one course before auto-solving grades.', 'info');
      return;
    }
    const solved = solveTargetGrades(
      courses,
      gpaState.currentCgpa,
      gpaState.completedCredits,
      gpaState.targetCgpa
    );
    persistGpa({ ...gpaState, courses: solved.courses });
    if (solved.achievable) {
      showToast(`Solved minimum grades for ${solved.projectedCgpa.toFixed(2)} CGPA!`, 'success');
    } else {
      showToast(`Even all S reaches ${solved.maxPossibleCgpa.toFixed(2)} CGPA — applied max grades.`, 'info');
    }
  };

  return (
    <section className="toolkit-page">
      <div className="toolkit-header">
        <div>
          <h1 className="toolkit-title">Academic Toolkit</h1>
          <p className="toolkit-subtitle">Track your 75% attendance margin and plan your VIT GPA & CGPA targets.</p>
        </div>

        <div className="toolkit-tabs" role="tablist" aria-label="Toolkit tools">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'attendance'}
            className={`toolkit-tab-btn ${subTab === 'attendance' ? 'active' : ''}`}
            onClick={() => setSubTab('attendance')}
          >
            <CheckCircle2 size={16} />
            75% Attendance
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'gpa'}
            className={`toolkit-tab-btn ${subTab === 'gpa' ? 'active' : ''}`}
            onClick={() => setSubTab('gpa')}
          >
            <GraduationCap size={16} />
            CGPA &amp; GPA
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'focus'}
            className={`toolkit-tab-btn ${subTab === 'focus' ? 'active' : ''}`}
            onClick={() => setSubTab('focus')}
          >
            <Timer size={16} />
            Focus &amp; Exams
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'flashcards'}
            className={`toolkit-tab-btn ${subTab === 'flashcards' ? 'active' : ''}`}
            onClick={() => setSubTab('flashcards')}
          >
            <Layers size={16} />
            Flashcards
          </button>
        </div>
      </div>

      {subTab === 'flashcards' ? (
        <FlashcardDeck user={user} />
      ) : subTab === 'focus' ? (
        <StudyFocusStudio user={user} onNavigate={onNavigate} />
      ) : subTab === 'attendance' ? (
        <div>
          <div className="toolkit-kpi-grid">
            <div className="toolkit-kpi-card">
              <div className="toolkit-kpi-label">Overall Attendance</div>
              <div className="toolkit-kpi-value">
                {summaryKpis.overallPct === '--' ? '--' : `${summaryKpis.overallPct}%`}
              </div>
            </div>
            <div className="toolkit-kpi-card">
              <div className="toolkit-kpi-label">Courses Safe</div>
              <div className="toolkit-kpi-value" style={{ color: 'hsl(var(--success))' }}>{summaryKpis.safeCount}</div>
            </div>
            <div className="toolkit-kpi-card">
              <div className="toolkit-kpi-label">Needs Attention</div>
              <div className="toolkit-kpi-value" style={{ color: summaryKpis.riskCount > 0 ? 'hsl(var(--danger))' : 'inherit' }}>
                {summaryKpis.riskCount}
              </div>
            </div>
          </div>

          <div className="toolkit-toolbar">
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="toolkit-btn" onClick={handleSyncFromTimetable}>
                <RefreshCw size={14} /> Sync from Timetable
              </button>
              <button
                type="button"
                className={`toolkit-btn ${showLeavePlanner ? 'toolkit-btn-primary' : ''}`}
                onClick={() => setShowLeavePlanner((v) => !v)}
              >
                <CalendarDays size={14} /> Plan a Leave
                {showLeavePlanner ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {onNavigate && (
                <button type="button" className="toolkit-btn" onClick={() => onNavigate('timetable')}>
                  Open Timetable
                </button>
              )}
            </div>
            <span style={{ fontSize: '0.78rem', color: 'hsl(var(--text-muted))' }}>
              {user && !user.isGuest ? 'Synced automatically to your account' : 'Saved locally on this device'}
            </span>
          </div>

          {/* Collapsible Multi-Day Leave Impact Simulator */}
          {showLeavePlanner && (
            <div className="toolkit-leave-panel">
              <div className="toolkit-leave-head">
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'hsl(var(--text-primary))' }}>
                    Multi-Day Leave Simulator
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'hsl(var(--text-muted))' }}>
                    Select days you plan to skip to preview attendance impact from your timetable.
                  </div>
                </div>
                {leaveDays.length > 0 && (
                  <button type="button" className="toolkit-btn" onClick={() => setLeaveDays([])}>
                    Clear Days
                  </button>
                )}
              </div>

              <div className="toolkit-leave-days" role="group" aria-label="Days to skip">
                {LEAVE_DAY_CHIPS.map(({ day, label }) => {
                  const selected = leaveDays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      className={`toolkit-day-chip ${selected ? 'active' : ''}`}
                      onClick={() => toggleLeaveDay(day)}
                      aria-pressed={selected}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {leaveDays.length === 0 ? (
                <div className="toolkit-leave-hint">Pick one or more days (Mon–Sat) to simulate skipping classes.</div>
              ) : !Array.isArray(user?.timetable) || user.timetable.length === 0 ? (
                <div className="toolkit-leave-hint">
                  Add your classes in Timetable first so we can count which courses fall on those days.
                </div>
              ) : leaveImpact.length === 0 ? (
                <div className="toolkit-leave-hint">
                  No tracked courses match your timetable on the selected day(s). Try &ldquo;Sync from Timetable&rdquo;.
                </div>
              ) : (
                <div className="toolkit-leave-results">
                  {leaveImpact.map((item) => (
                    <div
                      key={item.code}
                      className={`toolkit-leave-row ${item.crossesDanger ? 'danger' : item.safeAfter ? 'safe' : 'warn'}`}
                    >
                      <div className="toolkit-leave-row-left">
                        <strong>{item.code}</strong>
                        <span className="toolkit-leave-missed">
                          -{item.missedCount} {item.missedCount === 1 ? 'class' : 'classes'}
                        </span>
                        {item.crossesDanger && (
                          <span className="toolkit-leave-flag">
                            <AlertTriangle size={11} /> Drops below {item.target}%
                          </span>
                        )}
                      </div>
                      <div className="toolkit-leave-row-right">
                        <span>{item.beforePct.toFixed(1)}% → <strong>{item.afterPct.toFixed(1)}%</strong></span>
                        <span className="toolkit-sim-delta neg">{item.deltaPct.toFixed(1)}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <form className="toolkit-form-row" onSubmit={handleAddAttendanceCourse} style={{ alignItems: 'flex-end', paddingBottom: '0.25rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: '1 1 180px' }}>
              <label htmlFor="tk-course-code" style={{ fontSize: '0.72rem', fontWeight: 600, color: 'hsl(var(--text-muted))' }}>Course Code</label>
              <input
                id="tk-course-code"
                type="text"
                className="toolkit-input"
                placeholder="e.g. CSE2001"
                value={newCourseCode}
                onChange={(e) => setNewCourseCode(e.target.value)}
                style={{ width: '100%' }}
                required
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="tk-attended" style={{ fontSize: '0.72rem', fontWeight: 600, color: 'hsl(var(--text-muted))' }}>Attended</label>
              <input
                id="tk-attended"
                type="number"
                min="0"
                className="toolkit-input"
                placeholder="0"
                value={newAttended}
                onChange={(e) => setNewAttended(e.target.value)}
                style={{ width: '96px' }}
                aria-label="Classes attended"
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="tk-total" style={{ fontSize: '0.72rem', fontWeight: 600, color: 'hsl(var(--text-muted))' }}>Total Held</label>
              <input
                id="tk-total"
                type="number"
                min="0"
                className="toolkit-input"
                placeholder="0"
                value={newTotal}
                onChange={(e) => setNewTotal(e.target.value)}
                style={{ width: '96px' }}
                aria-label="Total classes held"
              />
            </div>
            <select
              className="toolkit-input"
              value={newTarget}
              onChange={(e) => setNewTarget(e.target.value)}
              aria-label="Target attendance percentage"
            >
              <option value="75">Target 75%</option>
              <option value="80">Target 80%</option>
              <option value="85">Target 85%</option>
            </select>
            <button type="submit" className="toolkit-btn toolkit-btn-primary">
              <Plus size={15} /> Add Course
            </button>
          </form>

          {attendanceEntries.length === 0 ? (
            <div className="toolkit-gpa-panel" style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
              <Calculator size={32} style={{ opacity: 0.6, marginBottom: '0.5rem' }} />
              <div style={{ fontWeight: 700, fontSize: '1rem', marginBottom: '0.3rem' }}>No courses tracked yet</div>
              <p style={{ margin: 0, fontSize: '0.86rem', color: 'hsl(var(--text-muted))' }}>
                Tap "Sync from Timetable" above or add your first course to calculate safe bunks.
              </p>
            </div>
          ) : (
            <div className="toolkit-cards-grid">
              {attendanceEntries.map(([code, stat]) => {
                const attended = stat.attended || 0;
                const total = stat.total || 0;
                const target = stat.target || 75;
                const pct = total > 0 ? (attended / total) * 100 : 100;
                const isSafe = pct >= target;
                const guidance = computeBunkGuidance(attended, total, target);
                const simOpen = Boolean(openSimulators[code]);
                const simVal = Number(simDeltas[code] || 0);
                const simResult = simulateCourseAttendance(
                  attended,
                  total,
                  target,
                  simVal > 0 ? simVal : 0,
                  simVal < 0 ? Math.abs(simVal) : 0
                );

                return (
                  <div key={code} className="toolkit-course-card">
                    <div className="toolkit-course-top">
                      <div>
                        <div className="toolkit-course-code">{code}</div>
                        <div className="toolkit-course-name">
                          {attended} / {total} classes attended
                        </div>
                      </div>
                      <span className={`toolkit-pct-pill ${isSafe ? 'safe' : 'risk'}`}>
                        {pct.toFixed(1)}%
                      </span>
                    </div>

                    <div className="toolkit-progress-track">
                      <div
                        className="toolkit-progress-fill"
                        style={{
                          width: `${Math.min(100, pct)}%`,
                          background: isSafe ? 'hsl(var(--success))' : 'hsl(var(--danger))'
                        }}
                      />
                    </div>

                    <div
                      className="toolkit-guidance"
                      style={{ color: isSafe ? 'hsl(var(--success))' : 'hsl(var(--danger))' }}
                    >
                      {guidance.text}
                    </div>

                    <div className="toolkit-course-actions">
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          className="toolkit-btn toolkit-btn-success"
                          onClick={() => adjustAttendance(code, 1, 1)}
                        >
                          + Attended
                        </button>
                        <button
                          type="button"
                          className="toolkit-btn toolkit-btn-danger"
                          onClick={() => adjustAttendance(code, 0, 1)}
                        >
                          + Missed
                        </button>
                      </div>

                      <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                        <select
                          className="toolkit-input"
                          value={target}
                          onChange={(e) => updateCourseTarget(code, e.target.value)}
                          style={{ padding: '0.35rem 0.5rem', fontSize: '0.78rem' }}
                          aria-label={`Target percentage for ${code}`}
                        >
                          <option value={75}>75%</option>
                          <option value={80}>80%</option>
                          <option value={85}>85%</option>
                        </select>
                        <button
                          type="button"
                          className="toolkit-btn"
                          onClick={() => adjustAttendance(code, -1, -1)}
                          title="Undo last entry"
                          aria-label={`Decrement ${code} counts`}
                          style={{ padding: '0.4rem 0.55rem' }}
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          className="toolkit-btn"
                          onClick={() => deleteAttendanceCourse(code)}
                          aria-label={`Remove ${code}`}
                          style={{ padding: '0.4rem 0.55rem', color: 'hsl(var(--danger))' }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Inline What-If Simulator */}
                    <div className="toolkit-sim-wrap">
                      <button
                        type="button"
                        className="toolkit-sim-toggle"
                        onClick={() =>
                          setOpenSimulators((prev) => ({ ...prev, [code]: !prev[code] }))
                        }
                        aria-expanded={simOpen}
                      >
                        <SlidersHorizontal size={12} />
                        <span>What-If Simulator</span>
                        {simOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>

                      {simOpen && (
                        <div className="toolkit-sim-body">
                          <div className="toolkit-sim-meta">
                            <span>
                              {simVal === 0
                                ? 'Drag to test missing or attending classes'
                                : simVal > 0
                                  ? `If you attend +${simVal} more`
                                  : `If you miss ${Math.abs(simVal)} more`}
                            </span>
                            <span className={`toolkit-sim-delta ${simResult.deltaPct > 0 ? 'pos' : simResult.deltaPct < 0 ? 'neg' : ''}`}>
                              {simResult.pct.toFixed(1)}% ({simResult.deltaPct > 0 ? '+' : ''}{simResult.deltaPct.toFixed(1)}%)
                            </span>
                          </div>
                          <input
                            type="range"
                            min="-5"
                            max="8"
                            step="1"
                            value={simVal}
                            onChange={(e) =>
                              setSimDeltas((prev) => ({ ...prev, [code]: Number(e.target.value) }))
                            }
                            aria-label={`What-if simulator slider for ${code}`}
                            className="toolkit-sim-slider"
                          />
                          <div className="toolkit-progress-track" style={{ height: '5px' }}>
                            <div
                              className="toolkit-progress-fill"
                              style={{
                                width: `${Math.min(100, simResult.pct)}%`,
                                background: simResult.isSafe ? 'hsl(var(--success))' : 'hsl(var(--danger))',
                              }}
                            />
                          </div>
                          <div className="toolkit-sim-actions">
                            <span style={{ fontSize: '0.72rem', color: 'hsl(var(--text-muted))' }}>
                              Projected: {simResult.attended}/{simResult.total}
                            </span>
                            <div style={{ display: 'flex', gap: '0.35rem' }}>
                              <button
                                type="button"
                                className="toolkit-btn"
                                style={{ padding: '0.25rem 0.55rem', fontSize: '0.72rem' }}
                                onClick={() => setSimDeltas((prev) => ({ ...prev, [code]: 0 }))}
                                disabled={simVal === 0}
                              >
                                Reset
                              </button>
                              <button
                                type="button"
                                className="toolkit-btn toolkit-btn-primary"
                                style={{ padding: '0.25rem 0.6rem', fontSize: '0.72rem' }}
                                onClick={() => applyWhatIfDelta(code, simVal)}
                                disabled={simVal === 0}
                              >
                                Apply
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div>
          <div className="toolkit-kpi-grid">
            <div className="toolkit-kpi-card">
              <div className="toolkit-kpi-label">Semester GPA ({gpaMetrics.semCredits} Credits)</div>
              <div className="toolkit-kpi-value">{gpaMetrics.semGpa}</div>
            </div>
            <div className="toolkit-kpi-card">
              <div className="toolkit-kpi-label">Projected New CGPA</div>
              <div className="toolkit-kpi-value" style={{ color: 'hsl(var(--primary))' }}>{gpaMetrics.projectedCgpa}</div>
            </div>
            <div className="toolkit-kpi-card">
              <div className="toolkit-kpi-label">Needed GPA for Target ({gpaState.targetCgpa})</div>
              <div className="toolkit-kpi-value" style={{ color: gpaMetrics.isAchievable ? 'hsl(var(--success))' : 'hsl(var(--danger))' }}>
                {gpaMetrics.requiredSemGpa}
              </div>
            </div>
          </div>

          <div className="toolkit-gpa-panel">
            <div style={{ fontWeight: 700, marginBottom: '0.75rem', fontSize: '0.95rem' }}>
              Previous Semesters & Target CGPA
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
                Current CGPA (0 - 10)
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="10"
                  className="toolkit-input"
                  value={gpaState.currentCgpa}
                  onChange={(e) => persistGpa({ ...gpaState, currentCgpa: e.target.value })}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
                Completed Credits
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="300"
                  className="toolkit-input"
                  value={gpaState.completedCredits}
                  onChange={(e) => persistGpa({ ...gpaState, completedCredits: e.target.value })}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem' }}>
                Target CGPA
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="10"
                  className="toolkit-input"
                  value={gpaState.targetCgpa}
                  onChange={(e) => persistGpa({ ...gpaState, targetCgpa: e.target.value })}
                />
              </label>
            </div>
          </div>

          {/* Visual CGPA Trajectory Bar */}
          {(() => {
            const cur = Math.min(10, Math.max(0, Number(gpaState.currentCgpa) || 0));
            const proj = Math.min(10, Math.max(0, Number(gpaMetrics.projectedCgpa) || 0));
            const tgt = Math.min(10, Math.max(0, Number(gpaState.targetCgpa) || 0));
            const delta = proj - cur;
            const projPct = Math.round((proj / 10) * 100);
            const tgtPct = Math.round((tgt / 10) * 100);
            return (
              <div className="toolkit-gpa-panel toolkit-traj-panel">
                <div className="toolkit-traj-head">
                  <div className="toolkit-traj-flow">
                    <span>Current <strong>{cur.toFixed(2)}</strong></span>
                    <span aria-hidden="true">→</span>
                    <span>Projected <strong>{proj.toFixed(2)}</strong></span>
                    <span className={`toolkit-sim-delta ${delta > 0 ? 'pos' : delta < 0 ? 'neg' : ''}`}>
                      ({delta >= 0 ? '+' : ''}{delta.toFixed(2)})
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.76rem', color: 'hsl(var(--text-muted))' }}>
                      Target: <strong>{tgt.toFixed(2)}</strong>
                    </span>
                    <button
                      type="button"
                      className="toolkit-btn toolkit-btn-primary"
                      onClick={handleAutoSolveGrades}
                      style={{ padding: '0.38rem 0.78rem', fontSize: '0.78rem' }}
                    >
                      <Sparkles size={13} /> Auto-Solve Grades
                    </button>
                  </div>
                </div>
                <div className="toolkit-traj-track">
                  <div
                    className="toolkit-traj-fill"
                    style={{
                      width: `${projPct}%`,
                      background: proj + 0.005 >= tgt ? 'hsl(var(--success))' : 'hsl(var(--primary))',
                    }}
                  />
                  <div
                    className="toolkit-traj-marker"
                    style={{ left: `${tgtPct}%` }}
                    title={`Target CGPA: ${tgt.toFixed(2)}`}
                  />
                </div>
              </div>
            );
          })()}

          <div className="toolkit-gpa-panel">
            <div className="toolkit-toolbar" style={{ marginBottom: '0.85rem' }}>
              <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Current Semester Courses</div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="button" className="toolkit-btn" onClick={handleImportGpaCourses}>
                  <RefreshCw size={14} /> Import from Timetable
                </button>
                <button
                  type="button"
                  className="toolkit-btn toolkit-btn-primary"
                  onClick={() =>
                    persistGpa({
                      ...gpaState,
                      courses: [
                        ...(gpaState.courses || []),
                        { id: `course_${Date.now()}`, code: '', name: '', credits: 3, grade: 'A' }
                      ]
                    })
                  }
                >
                  <Plus size={14} /> Add Course
                </button>
              </div>
            </div>

            {(gpaState.courses || []).map((course, idx) => (
              <div key={course.id || idx} className="toolkit-gpa-card-row">
                <div className="toolkit-gpa-row-main">
                  <input
                    type="text"
                    className="toolkit-input"
                    placeholder="Course code or name"
                    value={course.code || course.name || ''}
                    onChange={(e) => {
                      const nextCourses = (gpaState.courses || []).map((c, i) =>
                        i === idx ? { ...c, code: e.target.value } : c
                      );
                      persistGpa({ ...gpaState, courses: nextCourses });
                    }}
                  />
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="10"
                    className="toolkit-input"
                    value={course.credits}
                    onChange={(e) => {
                      const nextCourses = (gpaState.courses || []).map((c, i) =>
                        i === idx ? { ...c, credits: e.target.value } : c
                      );
                      persistGpa({ ...gpaState, courses: nextCourses });
                    }}
                    aria-label="Course credits"
                  />
                  <button
                    type="button"
                    className="toolkit-btn"
                    onClick={() => {
                      const nextCourses = (gpaState.courses || []).filter((_, i) => i !== idx);
                      persistGpa({ ...gpaState, courses: nextCourses });
                    }}
                    aria-label="Delete course row"
                    style={{ padding: '0.5rem', color: 'hsl(var(--danger))' }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <div className="toolkit-grade-pills" role="radiogroup" aria-label={`Grade for ${course.code || `course ${idx + 1}`}`}>
                  {Object.entries(GRADE_POINTS).map(([g, pt]) => {
                    const active = course.grade === g;
                    return (
                      <button
                        key={g}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`toolkit-grade-pill ${active ? 'active' : ''}`}
                        onClick={() => {
                          const nextCourses = (gpaState.courses || []).map((c, i) =>
                            i === idx ? { ...c, grade: g } : c
                          );
                          persistGpa({ ...gpaState, courses: nextCourses });
                        }}
                        title={`${g} (${pt} pts)`}
                      >
                        {g}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
