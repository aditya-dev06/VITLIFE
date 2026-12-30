import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
  BookOpen,
  HelpCircle,
  Flame,
  Calculator,
  Lock
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import remarkGfm from 'remark-gfm';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { useTheme } from './theme-provider';
import { wsClient, streamAiTutorQuery } from '../utils/wsClient';
import { normalizeTutorMarkdown, KATEX_CUSTOM_MACROS } from '../utils/tutorMarkdown';
import { appendFlashcardToStorage } from '../utils/flashcards';
import FrozenPromptBar from './ui/FrozenPromptBar';
import './PyqAiTutorModal.css';

function stripMarkdownForCard(raw) {
  return String(raw || '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/[#*_`>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 450);
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const EXAM_TARGETS = ['Auto', 'CAT-1', 'CAT-2', 'TEE / FAT'];

const STARTER_PROMPTS = [
  {
    id: 'solutions',
    title: 'Step-by-Step Solutions',
    desc: 'Worked solutions with equations, matrices, and labeled diagrams.',
    query: 'Provide a structured step-by-step answer key with headings, KaTeX equations/matrices, tables where relevant, and diagrams for all questions in this paper.',
    mode: 'solutions',
    icon: BookOpen
  },
  {
    id: 'quiz',
    title: '5-Question Mock Quiz',
    desc: 'Exam-style practice problems with a summary answer table.',
    query: 'Generate a structured 5-question practice quiz based on key concepts in this paper, including a final answer comparison table.',
    mode: 'quiz',
    icon: HelpCircle
  },
  {
    id: 'topics',
    title: 'Topic Weightage Table',
    desc: 'Structured breakdown of high-yield modules and patterns.',
    query: 'Create a structured Markdown table ranking the top high-weightage topics, mark patterns, and core formulas/illustrations for this exam.',
    mode: 'topics',
    icon: Flame
  },
  {
    id: 'formulas',
    title: 'Formula & Matrix Sheet',
    desc: 'Quick revision sheet with equations, theorems, and examples.',
    query: 'Build a structured revision sheet with categorized formulas, KaTeX matrices/theorems, key comparisons table, and diagram illustrations.',
    mode: 'formulas',
    icon: Calculator
  }
];

function sanitizePaperLink(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const first = rawUrl.split(',')[0].trim();
  if (/^https?:\/\//i.test(first) || first.startsWith('/uploads/')) return first;
  return '';
}

function loadCourseHistory(courseCode) {
  if (!courseCode) return [];
  try {
    const raw = localStorage.getItem(`ai_chat_${courseCode}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cutoff = Date.now() - SEVEN_DAYS_MS;
    return parsed.filter(m => m && m.timestamp && m.timestamp > cutoff);
  } catch {
    return [];
  }
}

function TutorMarkdownContent({ text }) {
  const normalized = useMemo(() => normalizeTutorMarkdown(text), [text]);
  const [copiedCodeKey, setCopiedCodeKey] = useState(null);

  const components = useMemo(() => ({
    table({ children, ...props }) {
      return (
        <div className="ai-tutor-table-wrap">
          <table {...props}>{children}</table>
        </div>
      );
    },
    pre({ children }) {
      const codeEl = Array.isArray(children) ? children[0] : children;
      const className = codeEl?.props?.className || '';
      const langMatch = /language-([\w-]+)/.exec(className);
      const lang = langMatch ? langMatch[1] : 'diagram';
      const rawCode = typeof codeEl?.props?.children === 'string'
        ? codeEl.props.children.replace(/\n$/, '')
        : Array.isArray(codeEl?.props?.children)
          ? codeEl.props.children.join('')
          : '';
      const codeKey = `${lang}:${rawCode.slice(0, 32)}`;

      return (
        <div className="ai-tutor-code-block">
          <div className="ai-tutor-code-header">
            <span className="ai-tutor-code-lang">{lang}</span>
            {rawCode && (
              <button
                type="button"
                className="ai-tutor-code-copy"
                onClick={() => {
                  navigator.clipboard?.writeText(rawCode).then(() => {
                    setCopiedCodeKey(codeKey);
                    setTimeout(() => setCopiedCodeKey(null), 1500);
                  }).catch(() => {});
                }}
              >
                {copiedCodeKey === codeKey ? <Check size={12} /> : <Copy size={12} />}
                <span>{copiedCodeKey === codeKey ? 'Copied' : 'Copy'}</span>
              </button>
            )}
          </div>
          <pre>{children}</pre>
        </div>
      );
    }
  }), [copiedCodeKey]);

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[[rehypeKatex, { strict: false, throwOnError: false, macros: KATEX_CUSTOM_MACROS }]]}
      components={components}
    >
      {normalized}
    </ReactMarkdown>
  );
}

export default function PyqAiTutorModal({ paper, user, onClose, onRequireAuth }) {
  const { theme } = useTheme();
  const isLight = theme === 'light' || (theme === 'system' && typeof window !== 'undefined' && !window.matchMedia('(prefers-color-scheme: dark)').matches);

  const courseCode = paper?.courseCode || '';
  const [history, setHistory] = useState(() => loadCourseHistory(courseCode));
  const [query, setQuery] = useState('');
  const [examTarget, setExamTarget] = useState('Auto');
  const [isStreaming, setIsStreaming] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [copiedMsgIdx, setCopiedMsgIdx] = useState(null);
  const [flashcardEditorIdx, setFlashcardEditorIdx] = useState(null);
  const [fcDraft, setFcDraft] = useState({ deck: '', front: '', back: '' });
  const [savedCardIdxs, setSavedCardIdxs] = useState({});
  const [viewMode, setViewMode] = useState('fullscreen'); // 'fullscreen' | 'windowed' | 'minimized'
  const [expandedViewMode, setExpandedViewMode] = useState('fullscreen');
  const [wsSnapshot, setWsSnapshot] = useState(() => wsClient.getSnapshot());
  const [lastTransport, setLastTransport] = useState(wsSnapshot.status === 'connected' ? 'ws' : 'sse');

  const scrollEndRef = useRef(null);
  const inputRef = useRef(null);
  const abortControllerRef = useRef(null);
  const prevCourseRef = useRef(courseCode);

  if (prevCourseRef.current !== courseCode) {
    prevCourseRef.current = courseCode;
    setHistory(loadCourseHistory(courseCode));
    setConfirmClear(false);
    setQuery('');
  }

  useEffect(() => {
    const unsub = wsClient.onStatusChange((snap) => setWsSnapshot(snap));
    return unsub;
  }, []);

  useEffect(() => {
    if (!courseCode) return;
    try {
      localStorage.setItem(`ai_chat_${courseCode}`, JSON.stringify(history));
    } catch {
      /* ignore quota error */
    }
  }, [history, courseCode]);

  useEffect(() => {
    if (viewMode === 'minimized') return;
    const raf = requestAnimationFrame(() => {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    });
    return () => cancelAnimationFrame(raf);
  }, [history.length, isStreaming, viewMode]);

  useEffect(() => {
    if (viewMode === 'minimized') return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = requestAnimationFrame(() => inputRef.current?.focus());

    const handleKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      cancelAnimationFrame(focusTimer);
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose, viewMode]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleExportNotes = () => {
    if (history.length === 0) return;
    const header = `# ${paper?.courseCode || 'PYQ'} Study Notes\n\n> Exported from VIT Life Ask Me PYQ${paper?.examType ? ` · ${paper.examType}` : ''}${paper?.year ? ` ${paper.year}` : ''}\n\n---\n\n`;
    const body = history
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && m.text)
      .map((m) => (m.role === 'user' ? `## Question\n\n${m.text}\n` : `### Solution\n\n${m.text}\n`))
      .join('\n---\n\n');
    const blob = new Blob([header + body], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeCode = String(paper?.courseCode || 'pyq').replace(/[^a-zA-Z0-9_-]/g, '_');
    link.download = `${safeCode}-study-notes.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleOpenFlashcardDraft = (assistantIdx) => {
    let question = '';
    for (let i = assistantIdx - 1; i >= 0; i -= 1) {
      if (history[i]?.role === 'user' && history[i].text) {
        question = history[i].text;
        break;
      }
    }
    const answerText = history[assistantIdx]?.text || '';
    setFcDraft({
      deck: paper?.courseCode || 'PYQ',
      front: (question || `Key concept from ${paper?.courseCode || 'PYQ'}`).slice(0, 280),
      back: stripMarkdownForCard(answerText),
    });
    setFlashcardEditorIdx(assistantIdx);
  };

  const handleSaveFlashcardDraft = (assistantIdx) => {
    const res = appendFlashcardToStorage(fcDraft);
    if (res?.ok) {
      setSavedCardIdxs((prev) => ({ ...prev, [assistantIdx]: res.duplicate ? 'dup' : 'saved' }));
      setFlashcardEditorIdx(null);
    }
  };

  const handleMinimizeToTray = () => {
    if (viewMode !== 'minimized') {
      setExpandedViewMode(viewMode);
      setViewMode('minimized');
    }
  };

  const handleRestoreFromTray = () => {
    setViewMode(expandedViewMode || 'fullscreen');
  };

  const handleToggleWindowSize = () => {
    const next = viewMode === 'fullscreen' ? 'windowed' : 'fullscreen';
    setExpandedViewMode(next);
    setViewMode(next);
  };

  const runPrompt = useCallback(async (rawText, mode = 'explain') => {
    const cleanText = (rawText || '').trim();
    if (!cleanText || !paper || isStreaming) return;

    const token = localStorage.getItem('ds_ai_token');
    if (!user || user.isGuest || !token) {
      setHistory(prev => [
        ...prev,
        { role: 'user', text: cleanText, timestamp: Date.now() },
        { role: 'auth-prompt', timestamp: Date.now() }
      ]);
      setQuery('');
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const ac = new AbortController();
    abortControllerRef.current = ac;

    const userTs = Date.now();
    const assistantTs = userTs + 1;

    setHistory(prev => [
      ...prev,
      { role: 'user', text: cleanText, timestamp: userTs },
      { role: 'assistant', text: '', timestamp: assistantTs, streaming: true, transport: wsClient.isConnected() ? 'ws' : 'sse' }
    ]);
    setQuery('');
    if (inputRef.current) inputRef.current.style.height = 'auto';
    setIsStreaming(true);

    try {
      const fullText = await streamAiTutorQuery({
        paperId: paper._id,
        courseCode: paper.courseCode,
        userQuery: cleanText,
        mode,
        examTarget,
        token,
        signal: ac.signal,
        onTransport: (t) => setLastTransport(t),
        onChunk: (delta) => {
          setHistory(prev =>
            prev.map(m =>
              m.timestamp === assistantTs && m.role === 'assistant'
                ? { ...m, text: (m.text || '') + delta }
                : m
            )
          );
        }
      });

      setHistory(prev =>
        prev.map(m =>
          m.timestamp === assistantTs && m.role === 'assistant'
            ? { ...m, text: fullText || m.text || 'Done.', streaming: false }
            : m
        )
      );
    } catch (err) {
      if (err?.name === 'AbortError') {
        setHistory(prev =>
          prev.map(m =>
            m.timestamp === assistantTs && m.role === 'assistant'
              ? { ...m, text: m.text ? `${m.text}\n\n*(Generation stopped)*` : '*(Generation stopped)*', streaming: false }
              : m
          )
        );
      } else if (err?.authRequired) {
        setHistory(prev =>
          prev
            .filter(m => !(m.timestamp === assistantTs && m.role === 'assistant'))
            .concat({ role: 'auth-prompt', timestamp: Date.now() })
        );
      } else {
        setHistory(prev =>
          prev.map(m =>
            m.timestamp === assistantTs && m.role === 'assistant'
              ? { ...m, text: `Unable to generate response: ${err.message || 'Please try again.'}`, streaming: false, isError: true }
              : m
          )
        );
      }
    } finally {
      abortControllerRef.current = null;
      setIsStreaming(false);
    }
  }, [paper, isStreaming, user, examTarget]);

  const handleStop = () => {
    abortControllerRef.current?.abort();
  };

  const handleCopy = (idx, text) => {
    if (!navigator.clipboard || !text) return;
    navigator.clipboard.writeText(text).then(() => {
      setCopiedMsgIdx(idx);
      setTimeout(() => setCopiedMsgIdx(null), 1500);
    }).catch(() => { /* ignore clipboard failure */ });
  };

  const handleRegenerate = (assistantIdx) => {
    if (isStreaming) return;
    for (let i = assistantIdx - 1; i >= 0; i -= 1) {
      if (history[i]?.role === 'user' && history[i].text) {
        runPrompt(history[i].text, 'explain');
        break;
      }
    }
  };

  const handleClearHistory = () => {
    setHistory([]);
    setConfirmClear(false);
    setFlashcardEditorIdx(null);
    setSavedCardIdxs({});
    if (courseCode) {
      try {
        localStorage.removeItem(`ai_chat_${courseCode}`);
      } catch {
        /* ignore */
      }
    }
  };

  if (!paper) return null;

  const safePaperUrl = sanitizePaperLink(paper.url);
  const wsLive = wsSnapshot.status === 'connected';

  if (viewMode === 'minimized') {
    return (
      <div className={`ai-tutor-minimized-dock ${isLight ? 'light' : 'dark'}`} role="region" aria-label="Minimized Ask Me PYQ Tutor">
        <button
          type="button"
          className="ai-tutor-minimized-main"
          onClick={handleRestoreFromTray}
          title="Restore Ask Me PYQ"
        >
          <span className={`ai-tutor-minimized-badge ${isStreaming ? 'streaming' : ''}`}>
            <Sparkles size={14} aria-hidden="true" />
          </span>
          <span className="ai-tutor-minimized-info">
            <strong>Ask Me PYQ {paper.courseCode ? `· ${paper.courseCode}` : ''}</strong>
            <span>{isStreaming ? 'Generating structured solution...' : `${history.length} message${history.length === 1 ? '' : 's'} · Tap to expand`}</span>
          </span>
        </button>
        <div className="ai-tutor-minimized-actions">
          <button type="button" className="ai-tutor-icon-btn" onClick={handleRestoreFromTray} aria-label="Restore full screen" title="Restore">
            <Maximize2 size={14} />
          </button>
          <button type="button" className="ai-tutor-icon-btn" onClick={onClose} aria-label="Close AI Tutor" title="Close">
            <X size={14} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`ai-tutor-overlay ${isLight ? 'light' : 'dark'} ${viewMode === 'fullscreen' ? 'is-fullscreen' : 'is-windowed'}`}
      onClick={viewMode === 'windowed' ? onClose : undefined}
    >
      <div
        className={`ai-tutor-shell ${viewMode === 'fullscreen' ? 'fullscreen' : 'windowed'}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-tutor-heading"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="ai-tutor-header">
          <div className="ai-tutor-header-left">
            <button type="button" className="ai-tutor-icon-btn" onClick={onClose} aria-label="Back to papers" title="Back">
              <ArrowLeft size={18} />
            </button>
            <div className="ai-tutor-title-group">
              <div className="ai-tutor-title-row">
                <Sparkles size={16} color="var(--tutor-accent)" aria-hidden="true" />
                <h2 id="ai-tutor-heading" className="ai-tutor-title">Ask Me PYQ</h2>
                {paper.courseCode && <span className="ai-tutor-course-pill">{paper.courseCode}</span>}
              </div>
              <div className="ai-tutor-subtitle">
                {paper.courseTitle || 'VIT Bhopal Exam Prep'} {paper.examType ? `· ${paper.examType}` : ''} {paper.year || ''}
              </div>
            </div>
          </div>

          <div className="ai-tutor-header-actions">
            <span className={`ai-tutor-status-pill ${wsLive ? 'live' : ''}`} title={wsLive ? 'Streaming via WebSocket' : 'Streaming via HTTP SSE'}>
              <span className="ai-tutor-dot" />
              <span>{wsLive ? 'WS' : 'SSE'}</span>
              <span className="ai-tutor-status-label-full">{wsLive ? 'Live' : 'Stream'}</span>
            </span>

            {safePaperUrl && (
              <a
                href={safePaperUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ai-tutor-pill-btn"
                title="Open exam paper in new tab"
              >
                <ExternalLink size={13} />
                <span className="ai-tutor-pill-label">Paper</span>
              </a>
            )}

            {history.length > 0 && (
              <button
                type="button"
                className="ai-tutor-pill-btn"
                onClick={handleExportNotes}
                title="Export study notes as Markdown (.md)"
                aria-label="Export study notes as Markdown"
              >
                <Download size={13} />
                <span className="ai-tutor-pill-label">Export .md</span>
              </button>
            )}

            {history.length > 0 && !confirmClear && (
              <button
                type="button"
                className="ai-tutor-pill-btn"
                onClick={() => setConfirmClear(true)}
                title="Clear conversation history"
                aria-label="Clear conversation history"
              >
                <Trash2 size={13} />
              </button>
            )}

            {confirmClear && (
              <>
                <button type="button" className="ai-tutor-pill-btn danger" onClick={handleClearHistory}>
                  Clear
                </button>
                <button type="button" className="ai-tutor-pill-btn" onClick={() => setConfirmClear(false)}>
                  Keep
                </button>
              </>
            )}

            <button
              type="button"
              className="ai-tutor-icon-btn"
              onClick={handleMinimizeToTray}
              aria-label="Minimize to corner"
              title="Minimize"
            >
              <Minus size={16} />
            </button>

            <button
              type="button"
              className="ai-tutor-icon-btn ai-tutor-window-toggle"
              onClick={handleToggleWindowSize}
              aria-label={viewMode === 'fullscreen' ? 'Exit full screen' : 'Expand to full screen'}
              title={viewMode === 'fullscreen' ? 'Windowed view' : 'Full screen'}
            >
              {viewMode === 'fullscreen' ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>

            <button type="button" className="ai-tutor-icon-btn ai-tutor-close-btn" onClick={onClose} aria-label="Close AI Tutor" title="Close">
              <X size={17} />
            </button>
          </div>
        </header>

        <div className="ai-tutor-exam-bar">
          <div className="ai-tutor-exam-pills" role="group" aria-label="Exam focus">
            <span className="ai-tutor-exam-label">Focus:</span>
            {EXAM_TARGETS.map((target) => (
              <button
                key={target}
                type="button"
                className={`ai-tutor-exam-chip ${examTarget === target ? 'active' : ''}`}
                onClick={() => setExamTarget(target)}
              >
                {target}
              </button>
            ))}
          </div>
        </div>

        <div className="ai-tutor-body">
          {history.length === 0 ? (
            <div className="ai-tutor-welcome">
              <div className="ai-tutor-welcome-card">
                <Sparkles size={28} color="var(--tutor-accent)" aria-hidden="true" />
                <h3>Study {paper.courseCode || 'this course'} smarter</h3>
                <p>
                  Ask about any question from {paper.examType || 'this paper'} {paper.year || ''}. Solutions include formatted tables, KaTeX equations and matrices, labeled diagrams, and step-by-step derivations.
                </p>
                <p className="ai-tutor-welcome-note">
                  Ask Me PYQ can make mistakes. Verify formulas and steps against your syllabus.
                </p>
              </div>

              <div className="ai-tutor-starter-grid">
                {STARTER_PROMPTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="ai-tutor-starter-card"
                      onClick={() => runPrompt(item.query, item.mode)}
                      disabled={isStreaming}
                    >
                      <span className="ai-tutor-starter-title">
                        <Icon size={15} color="var(--tutor-accent)" aria-hidden="true" />
                        <span>{item.title}</span>
                      </span>
                      <span className="ai-tutor-starter-desc">{item.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            history.map((msg, idx) => (
              <div key={`${msg.timestamp || idx}-${idx}`} className={`ai-tutor-msg ${msg.role === 'user' ? 'user' : 'assistant'}`}>
                {msg.role === 'auth-prompt' ? (
                  <div className="ai-tutor-bubble-assistant" style={{ textAlign: 'center', maxWidth: '440px', margin: '0 auto' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '44px', height: '44px', borderRadius: '12px', background: 'var(--tutor-surface-strong)', border: '1px solid var(--tutor-border)', marginBottom: '0.6rem' }}>
                      <Lock size={20} strokeWidth={1.75} aria-hidden="true" />
                    </div>
                    <h4 style={{ margin: '0 0 0.35rem', fontSize: '1rem' }}>Sign In Required</h4>
                    <p style={{ margin: '0 0 0.85rem', fontSize: '0.86rem', color: 'var(--tutor-muted)' }}>
                      Sign in with your student account to chat with Ask Me PYQ and save course revision threads for 7 days.
                    </p>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => {
                        onClose();
                        onRequireAuth?.();
                      }}
                    >
                      Sign In Now
                    </button>
                  </div>
                ) : msg.role === 'user' ? (
                  <div className="ai-tutor-bubble-user">{msg.text}</div>
                ) : (
                  <div className="ai-tutor-bubble-assistant">
                    <div className="ai-tutor-markdown">
                      {msg.text ? (
                        <TutorMarkdownContent text={msg.text} />
                      ) : (
                        <span style={{ color: 'var(--tutor-muted)' }}>Analyzing paper and structuring solution...</span>
                      )}
                      {msg.streaming && <span className="ai-stream-cursor" aria-hidden="true" />}
                    </div>

                    {!msg.streaming && msg.text && (
                      <>
                        <div className="ai-tutor-msg-actions">
                          <button type="button" className="ai-tutor-mini-btn" onClick={() => handleCopy(idx, msg.text)}>
                            {copiedMsgIdx === idx ? <Check size={12} /> : <Copy size={12} />}
                            <span>{copiedMsgIdx === idx ? 'Copied' : 'Copy'}</span>
                          </button>
                          <button
                            type="button"
                            className="ai-tutor-mini-btn"
                            onClick={() => (flashcardEditorIdx === idx ? setFlashcardEditorIdx(null) : handleOpenFlashcardDraft(idx))}
                          >
                            {savedCardIdxs[idx] ? <Check size={12} /> : <Layers size={12} />}
                            <span>{savedCardIdxs[idx] ? 'Saved!' : 'Save Flashcard'}</span>
                          </button>
                          <button type="button" className="ai-tutor-mini-btn" onClick={() => handleRegenerate(idx)}>
                            <RotateCcw size={12} />
                            <span>Regenerate</span>
                          </button>
                          <span style={{ marginLeft: 'auto' }}>
                            {msg.transport === 'ws' || lastTransport === 'ws' ? 'WS Stream' : 'SSE Stream'}
                          </span>
                        </div>

                        {flashcardEditorIdx === idx && (
                          <div
                            style={{
                              marginTop: '0.6rem',
                              padding: '0.7rem',
                              borderRadius: '10px',
                              border: '1px solid var(--tutor-border)',
                              background: 'var(--tutor-surface-strong)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '0.45rem'
                            }}
                          >
                            <input
                              type="text"
                              value={fcDraft.deck}
                              onChange={(e) => setFcDraft((d) => ({ ...d, deck: e.target.value }))}
                              placeholder="Deck / Course code"
                              maxLength={24}
                              aria-label="Flashcard deck"
                              style={{ padding: '0.4rem 0.6rem', borderRadius: '8px', border: '1px solid var(--tutor-border)', background: 'transparent', color: 'inherit', fontSize: '0.8rem' }}
                            />
                            <input
                              type="text"
                              value={fcDraft.front}
                              onChange={(e) => setFcDraft((d) => ({ ...d, front: e.target.value }))}
                              placeholder="Front (Question)"
                              maxLength={280}
                              aria-label="Flashcard front"
                              style={{ padding: '0.4rem 0.6rem', borderRadius: '8px', border: '1px solid var(--tutor-border)', background: 'transparent', color: 'inherit', fontSize: '0.8rem' }}
                            />
                            <textarea
                              value={fcDraft.back}
                              onChange={(e) => setFcDraft((d) => ({ ...d, back: e.target.value }))}
                              placeholder="Back (Concise answer)"
                              maxLength={900}
                              rows={3}
                              aria-label="Flashcard back"
                              style={{ padding: '0.4rem 0.6rem', borderRadius: '8px', border: '1px solid var(--tutor-border)', background: 'transparent', color: 'inherit', fontSize: '0.8rem', resize: 'vertical' }}
                            />
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.4rem' }}>
                              <button type="button" className="ai-tutor-mini-btn" onClick={() => setFlashcardEditorIdx(null)}>Cancel</button>
                              <button type="button" className="ai-tutor-pill-btn" onClick={() => handleSaveFlashcardDraft(idx)}>
                                Save to Deck
                              </button>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
          <div ref={scrollEndRef} style={{ height: '1px' }} />
        </div>

        <div className="ai-tutor-composer-wrap">
          <FrozenPromptBar
            compact
            value={query}
            onChange={setQuery}
            onSubmit={() => {
              if (!isStreaming && query.trim()) {
                runPrompt(query, 'explain');
              }
            }}
            isStreaming={isStreaming}
            onStop={handleStop}
            placeholder={`Ask about ${paper.courseCode || 'this paper'}...`}
            chipLabel={`Focus: ${examTarget}`}
            onChipClick={() => {
              const idx = EXAM_TARGETS.indexOf(examTarget);
              setExamTarget(EXAM_TARGETS[(idx + 1) % EXAM_TARGETS.length]);
            }}
            inputRef={inputRef}
            ariaLabel="Ask a question about this paper"
          />
          <div className="ai-tutor-disclaimer">
            Ask Me PYQ can make mistakes. Verify formulas and steps against your syllabus.
          </div>
        </div>
      </div>
    </div>
  );
}
