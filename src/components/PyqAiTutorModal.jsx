import { useState, useEffect, useRef, useCallback } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  RotateCcw,
  Send,
  Sparkles,
  Square,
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
import './PyqAiTutorModal.css';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const EXAM_TARGETS = ['Auto', 'CAT-1', 'CAT-2', 'TEE / FAT'];

const STARTER_PROMPTS = [
  {
    id: 'solutions',
    title: 'Step-by-Step Solutions',
    desc: 'Complete worked-out answer key for questions in this paper.',
    query: 'Provide a complete step-by-step answer key for all questions in this paper.',
    mode: 'solutions',
    icon: BookOpen
  },
  {
    id: 'quiz',
    title: '5-Question Mock Quiz',
    desc: 'Exam-style practice problems with answers grouped at the end.',
    query: 'Generate a 5-question practice quiz based on key concepts in this paper.',
    mode: 'quiz',
    icon: HelpCircle
  },
  {
    id: 'topics',
    title: 'High-Weightage Topics',
    desc: 'Ranked recurring exam patterns and scoring topics.',
    query: 'List the top 5 high-weightage topics and recurring question patterns in this exam.',
    mode: 'topics',
    icon: Flame
  },
  {
    id: 'formulas',
    title: 'Formula & Concept Sheet',
    desc: 'Quick revision sheet with key definitions and derivations.',
    query: 'Create a concise revision sheet of important formulas, theorems, and definitions for this paper.',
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
    const raf = requestAnimationFrame(() => {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    });
    return () => cancelAnimationFrame(raf);
  }, [history.length, isStreaming]);

  useEffect(() => {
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
      abortControllerRef.current?.abort();
    };
  }, [onClose]);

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

  return (
    <div className={`ai-tutor-overlay ${isLight ? 'light' : 'dark'}`} onClick={onClose}>
      <div
        className="ai-tutor-shell"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-tutor-heading"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="ai-tutor-header">
          <div className="ai-tutor-header-left">
            <button type="button" className="ai-tutor-icon-btn" onClick={onClose} aria-label="Back to papers">
              <ArrowLeft size={18} />
            </button>
            <div className="ai-tutor-title-group">
              <div className="ai-tutor-title-row">
                <Sparkles size={16} color="#818cf8" aria-hidden="true" />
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
                <span>Paper</span>
              </a>
            )}

            {history.length > 0 && !confirmClear && (
              <button
                type="button"
                className="ai-tutor-pill-btn"
                onClick={() => setConfirmClear(true)}
                title="Clear conversation history"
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

            <button type="button" className="ai-tutor-icon-btn" onClick={onClose} aria-label="Close AI Tutor">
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
                <Sparkles size={28} color="#818cf8" aria-hidden="true" />
                <h3>Study {paper.courseCode || 'this course'} smarter</h3>
                <p>
                  Ask about any question from {paper.examType || 'this paper'} {paper.year || ''}, request full derivations with KaTeX math, or generate quick practice quizzes.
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
                        <Icon size={15} color="#818cf8" aria-hidden="true" />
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
                        <ReactMarkdown remarkPlugins={[remarkMath, remarkGfm]} rehypePlugins={[rehypeKatex]}>
                          {msg.text}
                        </ReactMarkdown>
                      ) : (
                        <span style={{ color: 'var(--tutor-muted)' }}>Analyzing paper and drafting solution...</span>
                      )}
                      {msg.streaming && <span className="ai-stream-cursor" aria-hidden="true" />}
                    </div>

                    {!msg.streaming && msg.text && (
                      <div className="ai-tutor-msg-actions">
                        <button type="button" className="ai-tutor-mini-btn" onClick={() => handleCopy(idx, msg.text)}>
                          {copiedMsgIdx === idx ? <Check size={12} /> : <Copy size={12} />}
                          <span>{copiedMsgIdx === idx ? 'Copied' : 'Copy'}</span>
                        </button>
                        <button type="button" className="ai-tutor-mini-btn" onClick={() => handleRegenerate(idx)}>
                          <RotateCcw size={12} />
                          <span>Regenerate</span>
                        </button>
                        <span style={{ marginLeft: 'auto' }}>
                          {msg.transport === 'ws' || lastTransport === 'ws' ? 'WS Stream' : 'SSE Stream'}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
          <div ref={scrollEndRef} style={{ height: '1px' }} />
        </div>

        <div className="ai-tutor-composer-wrap">
          <form
            className="ai-tutor-composer"
            onSubmit={(e) => {
              e.preventDefault();
              runPrompt(query, 'explain');
            }}
          >
            <textarea
              ref={inputRef}
              className="ai-tutor-textarea"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 132)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (!isStreaming && query.trim()) {
                    runPrompt(query, 'explain');
                  }
                }
              }}
              placeholder={`Ask about ${paper.courseCode || 'this paper'}...`}
              rows={1}
              aria-label="Ask a question about this paper"
            />
            {isStreaming ? (
              <button type="button" className="ai-tutor-send-btn stop" onClick={handleStop} aria-label="Stop generation">
                <Square size={15} />
              </button>
            ) : (
              <button type="submit" className="ai-tutor-send-btn" disabled={!query.trim()} aria-label="Send question">
                <Send size={16} />
              </button>
            )}
          </form>
          <div className="ai-tutor-disclaimer">
            Ask Me PYQ can make mistakes. Verify formulas and steps against your syllabus.
          </div>
        </div>
      </div>
    </div>
  );
}
