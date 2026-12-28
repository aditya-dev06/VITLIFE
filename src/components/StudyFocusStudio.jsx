import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  SkipForward,
  Volume2,
  VolumeX,
  Flame,
  Calendar,
  Plus,
  Trash2,
  ArrowRight,
  Check,
  Target,
  Headphones,
} from 'lucide-react';
import { useToast } from '../hooks/useToast';
import {
  computeExamCountdown,
  computeSyllabusReadiness,
  computeFocusStreakAndChart,
} from '../utils/studyToolkit';
import { focusAudioEngine } from '../utils/focusAudioEngine';
import './StudyFocusStudio.css';

const FOCUS_SESSIONS_KEY = 'vit_focus_sessions_v1';
const EXAM_TRACKER_KEY = 'vit_exam_tracker_v1';
const DAILY_GOAL_MINUTES = 120;
const MAX_SESSIONS = 200;
const MAX_EXAMS = 30;

const PRESETS = [
  { id: 'pomodoro', label: '25 / 5', focusMin: 25, breakMin: 5, name: 'Pomodoro' },
  { id: 'deep', label: '50 / 10', focusMin: 50, breakMin: 10, name: 'Deep Work' },
  { id: 'sprint', label: '15 / 3', focusMin: 15, breakMin: 3, name: 'Quick Sprint' },
];

const SOUND_MODES = [
  { id: 'off', label: 'Off' },
  { id: 'brown', label: 'Brown Noise' },
  { id: 'rain', label: 'Rain' },
  { id: 'lofi', label: 'Lo-Fi Drone' },
  { id: 'alpha', label: 'Alpha Waves' },
];

const EXAM_TYPES = ['CAT-1', 'CAT-2', 'FAT / TEE', 'Lab FAT', 'DA / Quiz'];
const RING_RADIUS = 88;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function safeLoadArray(key) {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function safeSaveArray(key, arr) {
  try {
    localStorage.setItem(key, JSON.stringify(arr));
  } catch {
    /* ignore storage quota error */
  }
}

function formatClock(totalSeconds) {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function StudyFocusStudio({ user, onNavigate }) {
  const { showToast } = useToast();

  const timetableCodes = useMemo(() => {
    const list = Array.isArray(user?.timetable) ? user.timetable : [];
    const seen = new Set();
    const out = [];
    for (const entry of list) {
      const code = String(entry?.courseCode || entry?.course || '').trim().toUpperCase();
      if (code && !seen.has(code)) {
        seen.add(code);
        out.push(code);
      }
    }
    return out;
  }, [user]);

  // --- Drift-free Pomodoro Timer ---
  const [presetId, setPresetId] = useState('pomodoro');
  const [phase, setPhase] = useState('focus'); // 'focus' | 'break'
  const activePreset = PRESETS.find((p) => p.id === presetId) || PRESETS[0];
  const phaseDurationSec = (phase === 'focus' ? activePreset.focusMin : activePreset.breakMin) * 60;

  const [isRunning, setIsRunning] = useState(false);
  const [remainingMs, setRemainingMs] = useState(phaseDurationSec * 1000);
  const [selectedTag, setSelectedTag] = useState('General Study');
  const [customTag, setCustomTag] = useState('');

  // Soundscape state
  const [soundMode, setSoundMode] = useState('off');
  const [soundVolume, setSoundVolume] = useState(0.28);

  // Focus sessions & exams persistence
  const [sessions, setSessions] = useState(() => safeLoadArray(FOCUS_SESSIONS_KEY));
  const [exams, setExams] = useState(() => safeLoadArray(EXAM_TRACKER_KEY));
  const [hoveredDayKey, setHoveredDayKey] = useState(null);

  // Exam creation form
  const [examCourse, setExamCourse] = useState('');
  const [examType, setExamType] = useState('CAT-1');
  const [examDate, setExamDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [examRoom, setExamRoom] = useState('');

  const endTimeMsRef = useRef(0);
  const phaseRef = useRef(phase);
  const presetRef = useRef(activePreset);
  const tagRef = useRef(selectedTag);
  const customTagRef = useRef(customTag);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    presetRef.current = activePreset;
  }, [activePreset]);
  useEffect(() => {
    tagRef.current = selectedTag;
    customTagRef.current = customTag;
  }, [selectedTag, customTag]);

  // Keep exam countdowns fresh every 60s
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, []);

  // Always stop ambient audio cleanly on unmount
  useEffect(() => {
    return () => {
      focusAudioEngine.stop();
    };
  }, []);

  const recordCompletedFocus = useCallback((minutes) => {
    const resolvedTag = (tagRef.current === '__custom__' ? customTagRef.current : tagRef.current).trim().toUpperCase() || 'GENERAL';
    const newEntry = {
      id: `fs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      courseCode: resolvedTag,
      minutes,
      completedAt: new Date().toISOString(),
    };
    setSessions((prev) => {
      const next = [...prev, newEntry].slice(-MAX_SESSIONS);
      safeSaveArray(FOCUS_SESSIONS_KEY, next);
      return next;
    });
  }, []);

  const finishCurrentPhase = useCallback(() => {
    setIsRunning(false);
    endTimeMsRef.current = 0;
    focusAudioEngine.playSprintCompleteChime();

    if (phaseRef.current === 'focus') {
      const completedMins = presetRef.current.focusMin;
      recordCompletedFocus(completedMins);
      showToast(`Sprint complete! Logged ${completedMins}m of focus.`, 'success');
      const nextBreakMs = presetRef.current.breakMin * 60 * 1000;
      setPhase('break');
      setRemainingMs(nextBreakMs);
    } else {
      showToast('Break finished — ready for the next sprint!', 'info');
      const nextFocusMs = presetRef.current.focusMin * 60 * 1000;
      setPhase('focus');
      setRemainingMs(nextFocusMs);
    }
  }, [recordCompletedFocus, showToast]);

  // Drift-free interval + visibility recalculation
  useEffect(() => {
    if (!isRunning) return undefined;

    const syncClock = () => {
      const left = endTimeMsRef.current - Date.now();
      if (left <= 0) {
        finishCurrentPhase();
      } else {
        setRemainingMs(left);
      }
    };

    const interval = window.setInterval(syncClock, 250);
    const onVisibility = () => {
      if (!document.hidden) syncClock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isRunning, finishCurrentPhase]);

  const handleToggleRun = () => {
    if (isRunning) {
      const left = Math.max(0, endTimeMsRef.current - Date.now());
      setRemainingMs(left);
      setIsRunning(false);
      endTimeMsRef.current = 0;
    } else {
      const baseMs = remainingMs > 0 ? remainingMs : phaseDurationSec * 1000;
      endTimeMsRef.current = Date.now() + baseMs;
      setRemainingMs(baseMs);
      setIsRunning(true);
    }
  };

  const handleReset = () => {
    setIsRunning(false);
    endTimeMsRef.current = 0;
    setRemainingMs(phaseDurationSec * 1000);
  };

  const handleSelectPreset = (nextPresetId) => {
    const found = PRESETS.find((p) => p.id === nextPresetId);
    if (!found) return;
    setPresetId(nextPresetId);
    setIsRunning(false);
    endTimeMsRef.current = 0;
    const nextSec = (phase === 'focus' ? found.focusMin : found.breakMin) * 60;
    setRemainingMs(nextSec * 1000);
  };

  const handleSwitchPhase = (nextPhase) => {
    if (nextPhase === phase) return;
    setPhase(nextPhase);
    setIsRunning(false);
    endTimeMsRef.current = 0;
    const nextSec = (nextPhase === 'focus' ? activePreset.focusMin : activePreset.breakMin) * 60;
    setRemainingMs(nextSec * 1000);
  };

  const handleSkipPhase = () => {
    const nextPhase = phase === 'focus' ? 'break' : 'focus';
    setPhase(nextPhase);
    setIsRunning(false);
    endTimeMsRef.current = 0;
    const nextSec = (nextPhase === 'focus' ? activePreset.focusMin : activePreset.breakMin) * 60;
    setRemainingMs(nextSec * 1000);
  };

  const handleSelectSound = (mode) => {
    setSoundMode(mode);
    focusAudioEngine.playMode(mode, soundVolume);
  };

  const handleVolumeChange = (e) => {
    const nextVol = Math.min(1, Math.max(0, Number(e.target.value) || 0));
    setSoundVolume(nextVol);
    if (soundMode !== 'off') {
      focusAudioEngine.setVolume(nextVol);
    }
  };

  const progressRatio = phaseDurationSec > 0
    ? Math.min(1, Math.max(0, 1 - remainingMs / (phaseDurationSec * 1000)))
    : 0;
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - progressRatio);

  const focusStats = useMemo(() => computeFocusStreakAndChart(sessions), [sessions]);
  const maxChartMinutes = useMemo(
    () => Math.max(30, ...focusStats.last7Days.map((d) => d.minutes)),
    [focusStats.last7Days]
  );
  const dailyGoalPct = Math.min(100, Math.round((focusStats.todayMinutes / DAILY_GOAL_MINUTES) * 100));

  // --- Exam Countdown & Syllabus Readiness ---
  const handleAddExam = (e) => {
    e.preventDefault();
    const code = examCourse.trim().toUpperCase();
    if (!code || !examDate) return;
    const newExam = {
      id: `exam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      courseCode: code,
      examType,
      date: examDate,
      room: examRoom.trim().slice(0, 40),
      modules: [false, false, false, false, false],
    };
    setExams((prev) => {
      const next = [newExam, ...prev].slice(0, MAX_EXAMS);
      safeSaveArray(EXAM_TRACKER_KEY, next);
      return next;
    });
    setExamCourse('');
    setExamRoom('');
    showToast(`Added ${code} (${examType}) countdown`, 'success');
  };

  const handleToggleModule = (examId, modIdx) => {
    setExams((prev) => {
      const next = prev.map((ex) => {
        if (ex.id !== examId) return ex;
        const currMods = Array.isArray(ex.modules) && ex.modules.length === 5
          ? ex.modules
          : [false, false, false, false, false];
        const nextMods = currMods.map((done, i) => (i === modIdx ? !done : done));
        return { ...ex, modules: nextMods };
      });
      safeSaveArray(EXAM_TRACKER_KEY, next);
      return next;
    });
  };

  const handleDeleteExam = (examId) => {
    setExams((prev) => {
      const next = prev.filter((ex) => ex.id !== examId);
      safeSaveArray(EXAM_TRACKER_KEY, next);
      return next;
    });
  };

  const handlePracticePyqs = (courseCode) => {
    try {
      sessionStorage.setItem('vitlife_pyq_prefill', courseCode);
    } catch {
      /* ignore */
    }
    if (onNavigate) onNavigate('community');
    window.dispatchEvent(new CustomEvent('vitlife-pyq-prefill', { detail: courseCode }));
  };

  const sortedExams = useMemo(() => {
    return [...exams]
      .map((ex) => ({ ex, countdown: computeExamCountdown(ex.date, nowTick) }))
      .sort((a, b) => {
        if (a.countdown.isPast !== b.countdown.isPast) return a.countdown.isPast ? 1 : -1;
        return a.countdown.daysLeft - b.countdown.daysLeft;
      });
  }, [exams, nowTick]);

  const hoveredDay = focusStats.last7Days.find((d) => d.dayKey === hoveredDayKey) || null;

  return (
    <div className="focus-studio-grid">
      {/* LEFT PANEL: Drift-Free Pomodoro Focus Studio */}
      <div className="focus-panel">
        <div className="focus-panel-head">
          <div>
            <h2 className="focus-panel-title">Pomodoro Focus Studio</h2>
            <p className="focus-panel-sub">Drift-free study timer with built-in ambient soundscapes.</p>
          </div>
          <div className="focus-streak-badge" title="Consecutive days with a completed focus sprint">
            <Flame size={14} />
            <span>{focusStats.currentStreakDays}d streak</span>
          </div>
        </div>

        {/* Phase & Preset controls */}
        <div className="focus-controls-row">
          <div className="focus-segmented" role="group" aria-label="Timer phase">
            <button
              type="button"
              className={`focus-seg-btn ${phase === 'focus' ? 'active' : ''}`}
              onClick={() => handleSwitchPhase('focus')}
            >
              Focus
            </button>
            <button
              type="button"
              className={`focus-seg-btn ${phase === 'break' ? 'active' : ''}`}
              onClick={() => handleSwitchPhase('break')}
            >
              Break
            </button>
          </div>

          <div className="focus-preset-row" role="group" aria-label="Timer presets">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`focus-chip-btn ${presetId === p.id ? 'active' : ''}`}
                onClick={() => handleSelectPreset(p.id)}
                title={p.name}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Circular SVG Ring */}
        <div className="focus-ring-wrap">
          <svg
            className="focus-ring-svg"
            viewBox="0 0 210 210"
            width="210"
            height="210"
            aria-hidden="true"
          >
            <circle
              className="focus-ring-track"
              cx="105"
              cy="105"
              r={RING_RADIUS}
              fill="none"
              strokeWidth="10"
            />
            <circle
              className={`focus-ring-progress ${phase === 'break' ? 'is-break' : ''}`}
              cx="105"
              cy="105"
              r={RING_RADIUS}
              fill="none"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={strokeDashoffset}
              transform="rotate(-90 105 105)"
            />
          </svg>
          <div className="focus-ring-center">
            <span className="focus-phase-label">{phase === 'focus' ? 'FOCUS SPRINT' : 'RECOVERY BREAK'}</span>
            <span className="focus-clock-readout" aria-live="polite">
              {formatClock(Math.ceil(remainingMs / 1000))}
            </span>
            <span className="focus-active-tag">
              {selectedTag === '__custom__' ? (customTag.trim().toUpperCase() || 'CUSTOM') : selectedTag}
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="focus-action-bar">
          <button
            type="button"
            className="toolkit-btn focus-icon-btn"
            onClick={handleReset}
            aria-label="Reset timer"
            title="Reset timer"
          >
            <RotateCcw size={16} />
          </button>
          <button
            type="button"
            className="toolkit-btn toolkit-btn-primary focus-play-btn"
            onClick={handleToggleRun}
          >
            {isRunning ? <Pause size={17} /> : <Play size={17} />}
            <span>{isRunning ? 'Pause' : 'Start Focus'}</span>
          </button>
          <button
            type="button"
            className="toolkit-btn focus-icon-btn"
            onClick={handleSkipPhase}
            aria-label="Skip to next phase"
            title="Skip to next phase"
          >
            <SkipForward size={16} />
          </button>
        </div>

        {/* Course Tag Picker */}
        <div className="focus-tag-row">
          <label htmlFor="focus-course-select" className="focus-field-label">Study Tag</label>
          <select
            id="focus-course-select"
            className="toolkit-input focus-select"
            value={selectedTag}
            onChange={(e) => setSelectedTag(e.target.value)}
          >
            <option value="General Study">General Study</option>
            {timetableCodes.map((code) => (
              <option key={code} value={code}>{code}</option>
            ))}
            <option value="__custom__">+ Custom Course / Topic</option>
          </select>
          {selectedTag === '__custom__' && (
            <input
              type="text"
              className="toolkit-input focus-custom-input"
              placeholder="e.g. CSE3001"
              maxLength={24}
              value={customTag}
              onChange={(e) => setCustomTag(e.target.value)}
            />
          )}
        </div>

        {/* Ambient Soundscape Synthesizer */}
        <div className="focus-sound-box">
          <div className="focus-sound-head">
            <span className="focus-field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <Headphones size={13} /> Ambient Soundscape
            </span>
            <div className="focus-vol-wrap">
              {soundMode === 'off' || soundVolume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
              <input
                type="range"
                min="0"
                max="1"
                step="0.02"
                value={soundVolume}
                onChange={handleVolumeChange}
                aria-label="Soundscape volume"
                className="focus-vol-slider"
              />
            </div>
          </div>
          <div className="focus-sound-pills" role="group" aria-label="Ambient sound modes">
            {SOUND_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`focus-chip-btn ${soundMode === m.id ? 'active' : ''}`}
                onClick={() => handleSelectSound(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Daily Goal & 7-Day Activity Bar Chart */}
        <div className="focus-chart-box">
          <div className="focus-chart-head">
            <span className="focus-field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <Target size={13} /> Daily Goal: {focusStats.todayMinutes} / {DAILY_GOAL_MINUTES} min ({dailyGoalPct}%)
            </span>
            <span className="focus-chart-tooltip">
              {hoveredDay ? `${hoveredDay.label}: ${hoveredDay.minutes}m` : `Total: ${focusStats.totalMinutes}m`}
            </span>
          </div>
          <div className="toolkit-progress-track" style={{ marginBottom: '0.85rem' }}>
            <div
              className="toolkit-progress-fill"
              style={{
                width: `${dailyGoalPct}%`,
                background: dailyGoalPct >= 100 ? 'hsl(var(--success))' : 'hsl(var(--primary))',
              }}
            />
          </div>
          <div className="focus-bars-row" role="img" aria-label="Last 7 days focus minutes chart">
            {focusStats.last7Days.map((day) => {
              const barPct = day.minutes > 0 ? Math.max(10, Math.round((day.minutes / maxChartMinutes) * 100)) : 4;
              const isHovered = hoveredDayKey === day.dayKey;
              return (
                <button
                  key={day.dayKey}
                  type="button"
                  className={`focus-bar-col ${isHovered ? 'hovered' : ''}`}
                  onMouseEnter={() => setHoveredDayKey(day.dayKey)}
                  onMouseLeave={() => setHoveredDayKey(null)}
                  onFocus={() => setHoveredDayKey(day.dayKey)}
                  onBlur={() => setHoveredDayKey(null)}
                  title={`${day.label}: ${day.minutes} min`}
                >
                  <span className="focus-bar-min">{day.minutes > 0 ? `${day.minutes}` : ''}</span>
                  <div className="focus-bar-track">
                    <div
                      className={`focus-bar-fill ${day.minutes > 0 ? 'has-data' : ''}`}
                      style={{ height: `${barPct}%` }}
                    />
                  </div>
                  <span className="focus-bar-day">{day.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* RIGHT PANEL: Exam Countdown & 5-Module Syllabus Readiness */}
      <div className="focus-panel">
        <div className="focus-panel-head">
          <div>
            <h2 className="focus-panel-title">Exams &amp; Syllabus Readiness</h2>
            <p className="focus-panel-sub">Track countdowns, tick off Modules M1–M5, and jump straight to PYQs.</p>
          </div>
          <div className="focus-exam-count">
            <Calendar size={14} />
            <span>{sortedExams.filter((x) => !x.countdown.isPast).length} upcoming</span>
          </div>
        </div>

        {/* Add Exam Form */}
        <form className="focus-exam-form" onSubmit={handleAddExam}>
          <div className="focus-exam-form-grid">
            <input
              type="text"
              className="toolkit-input"
              list="focus-timetable-codes"
              placeholder="Course (CSE2001)"
              value={examCourse}
              onChange={(e) => setExamCourse(e.target.value)}
              maxLength={20}
              required
              aria-label="Exam course code"
            />
            <datalist id="focus-timetable-codes">
              {timetableCodes.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <select
              className="toolkit-input"
              value={examType}
              onChange={(e) => setExamType(e.target.value)}
              aria-label="Exam type"
            >
              {EXAM_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <input
              type="date"
              className="toolkit-input"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              required
              aria-label="Exam date"
            />
            <input
              type="text"
              className="toolkit-input"
              placeholder="Room / Slot"
              value={examRoom}
              onChange={(e) => setExamRoom(e.target.value)}
              maxLength={40}
              aria-label="Exam slot or room"
            />
          </div>
          <button type="submit" className="toolkit-btn toolkit-btn-primary focus-add-exam-btn">
            <Plus size={15} /> Add Exam Countdown
          </button>
        </form>

        {/* Exam Cards List */}
        {sortedExams.length === 0 ? (
          <div className="focus-empty-exams">
            <Calendar size={30} style={{ opacity: 0.55 }} />
            <strong>No exams added yet</strong>
            <span>Add your upcoming CAT-1, CAT-2, or FAT dates above to track 5-module readiness.</span>
          </div>
        ) : (
          <div className="focus-exam-list">
            {sortedExams.map(({ ex, countdown }) => {
              const mods = Array.isArray(ex.modules) && ex.modules.length === 5
                ? ex.modules
                : [false, false, false, false, false];
              const readiness = computeSyllabusReadiness(mods);

              return (
                <article key={ex.id} className={`focus-exam-card urgency-${countdown.urgency}`}>
                  <div className="focus-exam-top">
                    <div className="focus-exam-meta">
                      <div className="focus-exam-title-row">
                        <span className="focus-exam-code">{ex.courseCode}</span>
                        <span className="focus-exam-type-pill">{ex.examType}</span>
                      </div>
                      <div className="focus-exam-sub">
                        {ex.date}{ex.room ? ` · ${ex.room}` : ''}
                      </div>
                    </div>
                    <span className={`focus-countdown-pill urgency-${countdown.urgency}`}>
                      {countdown.label}
                    </span>
                  </div>

                  {/* Syllabus Readiness Progress */}
                  <div className="focus-readiness-row">
                    <span className="focus-readiness-label">
                      Syllabus Readiness: <strong>{readiness.doneCount}/5 modules ({readiness.pct}%)</strong>
                    </span>
                  </div>
                  <div className="toolkit-progress-track">
                    <div
                      className="toolkit-progress-fill"
                      style={{
                        width: `${readiness.pct}%`,
                        background: readiness.pct === 100
                          ? 'hsl(var(--success))'
                          : readiness.pct >= 60
                            ? 'hsl(var(--primary))'
                            : '#f59e0b',
                      }}
                    />
                  </div>

                  {/* Interactive M1-M5 Checklist Pills */}
                  <div className="focus-modules-row" role="group" aria-label={`Modules for ${ex.courseCode}`}>
                    {mods.map((done, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className={`focus-module-pill ${done ? 'done' : ''}`}
                        onClick={() => handleToggleModule(ex.id, idx)}
                        aria-pressed={done}
                      >
                        {done && <Check size={11} strokeWidth={2.5} />}
                        <span>M{idx + 1}</span>
                      </button>
                    ))}
                  </div>

                  {/* Exam Actions */}
                  <div className="focus-exam-actions">
                    <button
                      type="button"
                      className="toolkit-btn focus-pyq-btn"
                      onClick={() => handlePracticePyqs(ex.courseCode)}
                    >
                      <span>Practice PYQs</span>
                      <ArrowRight size={13} />
                    </button>
                    <button
                      type="button"
                      className="toolkit-btn focus-del-btn"
                      onClick={() => handleDeleteExam(ex.id)}
                      aria-label={`Remove ${ex.courseCode} ${ex.examType}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
