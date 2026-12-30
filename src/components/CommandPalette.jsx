import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Search,
  LayoutDashboard,
  Calculator,
  CalendarDays,
  MessageSquare,
  Building2,
  Target,
  ShoppingBag,
  Users,
  PartyPopper,
  BookOpen,
  Settings,
  Sun,
  Moon,
  Zap,
  Layers,
  Copy,
  Check
} from 'lucide-react';
import { useTheme } from './theme-provider';
import { useToast } from '../hooks/useToast';
import { recordPyqSearch } from '../utils/pyqRecency';
import './CommandPalette.css';

export default function CommandPalette({
  isOpen,
  onClose,
  onNavigate,
  onOpenSettings,
  onOpenFeedback,
  user,
  guideVisible,
  clubs = [],
  events = [],
  opportunities = []
}) {
  const { theme, setTheme, reducedMotion, setReducedMotion } = useTheme();
  const { showToast } = useToast();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [facultyList, setFacultyList] = useState([]);
  const [copiedId, setCopiedId] = useState(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  // Lazy-load 151 KB facultyDirectory only when Command Palette is first opened
  useEffect(() => {
    if (!isOpen || facultyList.length > 0) return;
    let mounted = true;
    import('../data/facultyDirectory')
      .then((mod) => {
        if (mounted && Array.isArray(mod.FACULTY_DIRECTORY)) {
          setFacultyList(mod.FACULTY_DIRECTORY);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [isOpen, facultyList.length]);

  useEffect(() => {
    if (!isOpen) return;
    try {
      const prefill = sessionStorage.getItem('vitlife_search_prefill');
      if (prefill && prefill.trim()) {
        sessionStorage.removeItem('vitlife_search_prefill');
        setQuery(prefill.trim());
        setSelectedIndex(0);
      }
    } catch {
      /* ignore storage error */
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      cancelAnimationFrame(timer);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const baseItems = useMemo(() => {
    const pages = [
      { id: 'nav-dashboard', group: 'Pages', title: 'Dashboard', sub: 'Live classes, mess menu, and highlights', icon: LayoutDashboard, badge: 'Home', run: () => onNavigate('dashboard') },
      { id: 'nav-toolkit', group: 'Pages', title: 'Attendance & GPA Toolkit', sub: '75% bunk calculator and VIT CGPA planner', icon: Calculator, badge: 'Tool', run: () => onNavigate('toolkit') },
      { id: 'nav-timetable', group: 'Pages', title: 'Timetable Schedule', sub: 'Weekly grid and VTOP slot parser', icon: CalendarDays, badge: 'Schedule', run: () => onNavigate('timetable') },
      { id: 'nav-chats', group: 'Pages', title: 'Student Chat & DMs', sub: 'Channels, private chats, and vitChat AI', icon: MessageSquare, badge: 'Chat', run: () => onNavigate('chats') },
      { id: 'nav-community', group: 'Pages', title: 'PYQ Hub & Community', sub: 'Past exam papers and Ask-Me-PYQ tutor', icon: Users, badge: 'PYQs', run: () => onNavigate('community') },
      { id: 'nav-faculty', group: 'Pages', title: 'Faculty Cabins', sub: 'Search 494 faculty members in AB1 & AB2', icon: Building2, badge: 'Directory', run: () => onNavigate('faculty') },
      { id: 'nav-marketplace', group: 'Pages', title: 'Buy & Sell Marketplace', sub: 'Student P2P textbooks and essentials', icon: ShoppingBag, badge: 'Market', run: () => onNavigate('marketplace') },
      { id: 'nav-opportunities', group: 'Pages', title: 'Opportunities Hub', sub: 'Hackathons, internships, and certificates', icon: Target, badge: 'Careers', run: () => onNavigate('opportunities') },
      { id: 'nav-campus', group: 'Pages', title: 'College Life (Clubs & Events)', sub: 'Explore campus clubs, fests, and recruitments', icon: PartyPopper, badge: 'Campus', run: () => onNavigate('campus') },
    ];
    if (guideVisible || user?.role === 'admin') {
      pages.push({ id: 'nav-guide', group: 'Pages', title: 'VIT Bhopal Guide', sub: 'Campus handbook and semester roadmap', icon: BookOpen, badge: 'Guide', run: () => onNavigate('guide') });
    }

    const actions = [
      {
        id: 'act-flashcards',
        group: 'Quick Actions',
        title: 'Flashcard Revision Deck',
        sub: '3D-flip active recall cards, bulk import & mastery tracking',
        icon: Layers,
        badge: 'Study',
        run: () => {
          try { sessionStorage.setItem('vitlife_toolkit_tab', 'flashcards'); } catch { /* ignore */ }
          onNavigate('toolkit');
          window.dispatchEvent(new CustomEvent('vitlife-toolkit-tab', { detail: 'flashcards' }));
        }
      },
      {
        id: 'act-focus-studio',
        group: 'Quick Actions',
        title: 'Pomodoro Focus Studio & Soundscapes',
        sub: 'Drift-free study timer with ambient noise and streaks',
        icon: Zap,
        badge: 'Focus',
        run: () => {
          try { sessionStorage.setItem('vitlife_toolkit_tab', 'focus'); } catch { /* ignore */ }
          onNavigate('toolkit');
          window.dispatchEvent(new CustomEvent('vitlife-toolkit-tab', { detail: 'focus' }));
        }
      },
      {
        id: 'act-exam-countdown',
        group: 'Quick Actions',
        title: 'Exam Countdown & Syllabus Tracker',
        sub: 'Track CAT/FAT dates and M1–M5 module readiness',
        icon: Calculator,
        badge: 'Exams',
        run: () => {
          try { sessionStorage.setItem('vitlife_toolkit_tab', 'focus'); } catch { /* ignore */ }
          onNavigate('toolkit');
          window.dispatchEvent(new CustomEvent('vitlife-toolkit-tab', { detail: 'focus' }));
        }
      },
      {
        id: 'act-theme',
        group: 'Quick Actions',
        title: `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`,
        sub: 'Update app appearance immediately',
        icon: theme === 'dark' ? Sun : Moon,
        badge: 'Theme',
        run: () => setTheme(theme === 'dark' ? 'light' : 'dark')
      },
      {
        id: 'act-motion',
        group: 'Quick Actions',
        title: reducedMotion ? 'Enable Full Animations' : 'Enable Lite / Reduced Motion Mode',
        sub: 'Save battery and reduce background WebGL effects',
        icon: Zap,
        badge: 'Performance',
        run: () => {
          setReducedMotion(!reducedMotion);
          showToast(reducedMotion ? 'Full animations enabled' : 'Lite reduced-motion mode enabled', 'info');
        }
      },
      {
        id: 'act-feedback',
        group: 'Quick Actions',
        title: 'Send Feedback or Report Bug',
        sub: 'Share ideas directly with the VIT Life team',
        icon: MessageSquare,
        badge: 'Feedback',
        run: () => onOpenFeedback?.()
      }
    ];

    if (onOpenSettings) {
      actions.unshift({
        id: 'act-settings',
        group: 'Quick Actions',
        title: user && !user.isGuest ? 'Account, Password & Security Settings' : 'Settings & Preferences',
        sub: user && !user.isGuest
          ? 'Change password, manage active sessions, export data'
          : 'Theme, motion, and profile preferences',
        icon: Settings,
        badge: user && !user.isGuest ? 'Security' : 'Settings',
        run: () => onOpenSettings()
      });
    }

    return [...pages, ...actions];
  }, [guideVisible, user, theme, reducedMotion, onNavigate, setTheme, setReducedMotion, showToast, onOpenSettings, onOpenFeedback]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return baseItems.slice(0, 12);

    const matched = [];
    const rawTrimmed = query.trim();
    if (rawTrimmed.length >= 2) {
      matched.push({
        id: 'act-search-pyq',
        group: 'PYQ Archive',
        title: `Search PYQs for "${rawTrimmed}"`,
        sub: 'Open PYQ Hub filtered by course code or subject title',
        icon: Search,
        badge: 'PYQs',
        run: () => {
          recordPyqSearch(rawTrimmed);
          try {
            sessionStorage.setItem('vitlife_pyq_prefill', rawTrimmed);
          } catch {
            /* ignore storage error */
          }
          onNavigate('community');
          window.dispatchEvent(new CustomEvent('vitlife-pyq-prefill', { detail: rawTrimmed }));
        }
      });
    }
    for (const item of baseItems) {
      if (`${item.title} ${item.sub} ${item.badge}`.toLowerCase().includes(q)) {
        matched.push(item);
      }
    }

    // Match Faculty Cabins (up to 6)
    let facultyHits = 0;
    for (const f of facultyList) {
      if (facultyHits >= 6) break;
      const hay = `${f.name || ''} ${f.school || ''} ${f.roomNo || ''} ${f.cabinNo || ''} ${f.building || ''}`.toLowerCase();
      if (hay.includes(q)) {
        const locationLabel = `${f.building || ''} ${f.roomNo || ''} Cabin ${f.cabinNo || ''}`.trim();
        matched.push({
          id: `fac-${f.sNo || f.name}`,
          group: 'Faculty Cabins',
          title: f.name,
          sub: `${f.school || 'Faculty'} · ${locationLabel}`,
          icon: Building2,
          copyText: `${f.name}: ${locationLabel}${f.email ? ' (' + f.email + ')' : ''}`,
          run: () => {
            try {
              sessionStorage.setItem('vitlife_faculty_prefill', f.name);
            } catch {
              /* ignore storage error */
            }
            onNavigate('faculty');
            window.dispatchEvent(new CustomEvent('vitlife-faculty-prefill', { detail: f.name }));
          }
        });
        facultyHits++;
      }
    }

    // Match Events (up to 4)
    let eventHits = 0;
    for (const ev of events) {
      if (eventHits >= 4) break;
      if (`${ev.title || ''} ${ev.organizer || ''} ${ev.category || ''}`.toLowerCase().includes(q)) {
        matched.push({
          id: `ev-${ev.id || ev.title}`,
          group: 'Events',
          title: ev.title,
          sub: `${ev.organizer || 'Campus Event'} · ${ev.date || 'Upcoming'}`,
          icon: PartyPopper,
          badge: 'Event',
          run: () => onNavigate('campus')
        });
        eventHits++;
      }
    }

    // Match Clubs (up to 4)
    let clubHits = 0;
    for (const cl of clubs) {
      if (clubHits >= 4) break;
      if (`${cl.name || ''} ${cl.category || ''}`.toLowerCase().includes(q)) {
        matched.push({
          id: `club-${cl.id || cl.name}`,
          group: 'Clubs',
          title: cl.name,
          sub: cl.category || 'Student Club',
          icon: Users,
          badge: 'Club',
          run: () => onNavigate('campus')
        });
        clubHits++;
      }
    }

    // Match Opportunities (up to 4)
    let oppHits = 0;
    for (const op of opportunities) {
      if (oppHits >= 4) break;
      if (`${op.title || ''} ${op.organization || ''} ${op.type || ''}`.toLowerCase().includes(q)) {
        matched.push({
          id: `opp-${op.id || op.title}`,
          group: 'Opportunities',
          title: op.title,
          sub: `${op.organization || ''} · ${op.deadline || 'Open'}`,
          icon: Target,
          badge: op.type || 'Opp',
          run: () => onNavigate('opportunities')
        });
        oppHits++;
      }
    }

    return matched.slice(0, 18);
  }, [query, baseItems, facultyList, events, clubs, opportunities, onNavigate]);

  const executeItem = useCallback((item) => {
    if (!item) return;
    item.run?.();
    onClose();
  }, [onClose]);

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (results.length > 0 ? (prev - 1 + results.length) % results.length : 0));
    } else if (e.key === 'Enter' && results[selectedIndex]) {
      e.preventDefault();
      executeItem(results[selectedIndex]);
    }
  };

  useEffect(() => {
    const activeEl = listRef.current?.querySelector(`[data-cmdk-idx="${selectedIndex}"]`);
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  const handleCopyFaculty = (e, item) => {
    e.stopPropagation();
    if (!item.copyText || !navigator.clipboard) return;
    navigator.clipboard.writeText(item.copyText).then(() => {
      setCopiedId(item.id);
      showToast('Copied cabin details to clipboard', 'success');
      setTimeout(() => setCopiedId(null), 1500);
    }).catch(() => {});
  };

  if (!isOpen) return null;

  let lastGroup = '';

  return (
    <div className="cmdk-overlay" onClick={onClose}>
      <div
        className="cmdk-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Global Quick Search"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="cmdk-input-row">
          <Search size={18} className="cmdk-search-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            className="cmdk-input"
            placeholder="Search pages, 494 faculty cabins, events, clubs, or actions..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            aria-label="Search VIT Life"
          />
          <button type="button" className="cmdk-esc-kbd" onClick={onClose}>
            ESC
          </button>
        </div>

        <div className="cmdk-list" role="listbox" ref={listRef}>
          {results.length === 0 ? (
            <div className="cmdk-empty">
              No matching pages, faculty cabins, events, or actions found for "{query}".
            </div>
          ) : (
            results.map((item, idx) => {
              const Icon = item.icon || Search;
              const showGroup = item.group !== lastGroup;
              lastGroup = item.group;
              return (
                <div key={item.id}>
                  {showGroup && <div className="cmdk-group-label">{item.group}</div>}
                  <button
                    type="button"
                    role="option"
                    aria-selected={idx === selectedIndex}
                    data-cmdk-idx={idx}
                    className={`cmdk-item ${idx === selectedIndex ? 'selected' : ''}`}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => executeItem(item)}
                  >
                    <span className="cmdk-item-icon" aria-hidden="true">
                      <Icon size={16} />
                    </span>
                    <span className="cmdk-item-body">
                      <div className="cmdk-item-title">{item.title}</div>
                      {item.sub && <div className="cmdk-item-sub">{item.sub}</div>}
                    </span>
                    {item.copyText ? (
                      <span
                        role="button"
                        tabIndex={0}
                        className="cmdk-copy-btn"
                        onClick={(e) => handleCopyFaculty(e, item)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') handleCopyFaculty(e, item);
                        }}
                      >
                        {copiedId === item.id ? <Check size={12} /> : <Copy size={12} />} {copiedId === item.id ? 'Copied' : 'Copy'}
                      </span>
                    ) : (
                      item.badge && <span className="cmdk-item-badge">{item.badge}</span>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="cmdk-footer">
          <span>Use Up/Down arrows and Enter to jump anywhere</span>
          <span>Ctrl+K / Cmd+K</span>
        </div>
      </div>
    </div>
  );
}
