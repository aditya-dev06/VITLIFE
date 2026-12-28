import { useState, useEffect, useMemo, memo } from 'react';
import { motion } from 'motion/react';
import {
  Search,
  Building2,
  Mail,
  Phone,
  Check,
  Copy,
  Lock,
  Star,
  ChevronDown,
  X,
} from 'lucide-react';
import { FACULTY_DIRECTORY } from '../data/facultyDirectory';
import { SkeletonGrid, FacultyCardSkeleton } from './SkeletonLoader';
import { useTheme } from './theme-provider';
import { InputGroup, InputGroupInput, InputGroupAddon } from './ui/InputGroup';
import './FacultyDirectory.css';

const PINNED_FACULTY_KEY = 'vit_pinned_faculty_v1';
const EMAIL_TEMPLATES = [
  {
    id: 'doubt',
    label: 'Doubt / Cabin Slot',
    subject: (name) => `Request for Doubt Clarification - ${name}`,
    body: (name, student) =>
      `Respected ${name},\n\nI hope you are doing well. Could you please let me know a convenient time to visit your cabin for a quick doubt clarification regarding the course?\n\nRegards,\n${student}`
  },
  {
    id: 'leave',
    label: 'Attendance / Leave',
    subject: () => 'Request Regarding Attendance / Leave',
    body: (name, student) =>
      `Respected ${name},\n\nI am writing to inform you regarding my recent/upcoming absence and kindly request your guidance on the attendance requirement.\n\nRegards,\n${student}`
  },
  {
    id: 'project',
    label: 'Project Review',
    subject: () => 'Project Review / Guidance Request',
    body: (name, student) =>
      `Respected ${name},\n\nWe would like to schedule a brief slot at your convenience to discuss our project progress and get your feedback.\n\nRegards,\n${student}`
  }
];

function getFacultyPinKey(f) {
  return String(f?.empId || f?.sNo || f?.name || '').trim();
}

function loadPinnedFaculty() {
  try {
    const raw = localStorage.getItem(PINNED_FACULTY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string' && x).slice(0, 30) : [];
  } catch {
    return [];
  }
}

const FacultyDirectory = memo(function FacultyDirectory({ user: propUser, onRequireAuth }) {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const user = useMemo(() => {
    if (propUser && typeof propUser === 'object') return propUser;
    try {
      const saved = localStorage.getItem('ds_ai_user');
      return saved ? JSON.parse(saved) : null;
    } catch (e) {
      return null;
    }
  }, [propUser]);

  const [search, setSearch] = useState('');
  const [selectedSchool, setSelectedSchool] = useState('ALL');
  const [selectedBuilding, setSelectedBuilding] = useState('ALL');
  const [pinnedIds, setPinnedIds] = useState(() => loadPinnedFaculty());
  const [openEmailMenuKey, setOpenEmailMenuKey] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [visibleCount, setVisibleCount] = useState(36);
  const isAuthenticated = Boolean(user && !user.isGuest);

  const buildingOptions = useMemo(() => {
    const set = new Set();
    for (const f of FACULTY_DIRECTORY) {
      const b = String(f?.building || '').trim();
      if (b && b !== 'N/A') set.add(b);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, []);

  const togglePinFaculty = (pinKey) => {
    if (!pinKey) return;
    setPinnedIds((prev) => {
      const exists = prev.includes(pinKey);
      const next = exists ? prev.filter((id) => id !== pinKey) : [pinKey, ...prev].slice(0, 30);
      try {
        localStorage.setItem(PINNED_FACULTY_KEY, JSON.stringify(next));
      } catch {
        /* ignore storage error */
      }
      return next;
    });
  };

  // Consume faculty cabin prefill query routed from Dashboard FrozenPromptBar
  useEffect(() => {
    const applyPrefill = (override) => {
      try {
        const prefill = typeof override === 'string'
          ? override
          : sessionStorage.getItem('vitlife_faculty_prefill');
        if (prefill && prefill.trim()) {
          sessionStorage.removeItem('vitlife_faculty_prefill');
          setSelectedSchool('ALL');
          setSearch(prefill.trim());
          setVisibleCount(36);
        }
      } catch {
        /* ignore storage error */
      }
    };
    applyPrefill();
    const onEvt = (e) => applyPrefill(e?.detail);
    window.addEventListener('vitlife-faculty-prefill', onEvt);
    return () => window.removeEventListener('vitlife-faculty-prefill', onEvt);
  }, []);

  const filteredFaculty = useMemo(() => {
    let list = FACULTY_DIRECTORY;

    if (selectedSchool !== 'ALL') {
      if (selectedSchool === 'PINNED') {
        list = list.filter((f) => pinnedIds.includes(getFacultyPinKey(f)));
      } else if (selectedSchool === 'LEADERSHIP') {
        list = list.filter(
          (f) =>
            f.role &&
            (f.role.includes('Dean') ||
              f.role.includes('Programme Chair') ||
              f.role.includes('Division Head') ||
              f.role.includes('Coordinator'))
        );
      } else {
        list = list.filter((f) => f.school && f.school.includes(selectedSchool));
      }
    }

    if (selectedBuilding !== 'ALL') {
      list = list.filter((f) => String(f.building || '').trim() === selectedBuilding);
    }

    if (search.trim()) {
      const q = search.toLowerCase().trim();
      list = list.filter(
        (f) =>
          (f.name && f.name.toLowerCase().includes(q)) ||
          (f.building && f.building.toLowerCase().includes(q)) ||
          (f.cabinNo && f.cabinNo.toLowerCase().includes(q)) ||
          (f.roomNo && f.roomNo.toLowerCase().includes(q)) ||
          (f.empId && f.empId.toLowerCase().includes(q)) ||
          (isAuthenticated && f.phone && f.phone.includes(q)) ||
          (isAuthenticated && f.email && f.email.toLowerCase().includes(q)) ||
          (f.role && f.role.toLowerCase().includes(q)) ||
          (f.school && f.school.toLowerCase().includes(q))
      );
    }

    return list;
  }, [search, selectedSchool, selectedBuilding, pinnedIds, isAuthenticated]);

  const handleCopy = (text, id) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="faculty-container">
      {/* Header Banner */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="faculty-header"
      >
        <div className="faculty-header-title">
          <div className="faculty-header-icon">
            <Building2 size={24} className="text-cyan-400" />
          </div>
          <div>
            <h1>Faculty &amp; Cabin Finder</h1>
            <p>Search faculty cabins, phone numbers, and official email addresses across VIT Bhopal</p>
          </div>
        </div>
      </motion.div>

      {/* Controls & Search Bar */}
      <div className="faculty-controls">
        <div className="faculty-search-wrapper">
          <InputGroup>
            <InputGroupAddon align="inline-start">
              <Search size={18} />
            </InputGroupAddon>
            <InputGroupInput
              type="text"
              placeholder="Search by faculty name, cabin, room no, phone no, or EMP ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search faculty directory"
            />
            {search && (
              <InputGroupAddon align="inline-end">
                <button onClick={() => setSearch('')} aria-label="Clear search">
                  <X size={16} />
                </button>
              </InputGroupAddon>
            )}
          </InputGroup>
        </div>

        {/* Filter Pills */}
        <div className="faculty-filters">
          <button
            className={`filter-pill ${selectedSchool === 'ALL' ? 'active' : ''}`}
            onClick={() => setSelectedSchool('ALL')}
          >
            All Faculty ({FACULTY_DIRECTORY.length})
          </button>
          <button
            className={`filter-pill faculty-pin-filter ${selectedSchool === 'PINNED' ? 'active' : ''}`}
            onClick={() => setSelectedSchool('PINNED')}
          >
            <Star size={12} fill={selectedSchool === 'PINNED' || pinnedIds.length > 0 ? 'currentColor' : 'none'} style={{ marginRight: '4px', verticalAlign: '-1px' }} />
            Pinned ({pinnedIds.length})
          </button>
          <button
            className={`filter-pill ${selectedSchool === 'SCOPE' ? 'active' : ''}`}
            onClick={() => setSelectedSchool('SCOPE')}
          >
            SCOPE
          </button>
          <button
            className={`filter-pill ${selectedSchool === 'SCAI' ? 'active' : ''}`}
            onClick={() => setSelectedSchool('SCAI')}
          >
            SCAI
          </button>
          <button
            className={`filter-pill ${selectedSchool === 'LEADERSHIP' ? 'active' : ''}`}
            onClick={() => setSelectedSchool('LEADERSHIP')}
          >
            Deans &amp; Leadership
          </button>
        </div>

        {/* Building / Block Quick Filters */}
        {buildingOptions.length > 0 && (
          <div className="faculty-filters faculty-block-filters" role="group" aria-label="Filter by building">
            <button
              type="button"
              className={`filter-pill block-pill ${selectedBuilding === 'ALL' ? 'active' : ''}`}
              onClick={() => setSelectedBuilding('ALL')}
            >
              All Blocks
            </button>
            {buildingOptions.map((block) => (
              <button
                key={block}
                type="button"
                className={`filter-pill block-pill ${selectedBuilding === block ? 'active' : ''}`}
                onClick={() => setSelectedBuilding(selectedBuilding === block ? 'ALL' : block)}
              >
                {block}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Results Header */}
      <div className="results-count-bar">
        <span>
          Showing <strong>{filteredFaculty.length}</strong> active faculty entries
        </span>
        {search && (
          <button className="clear-search-link" onClick={() => setSearch('')}>
            Clear Search
          </button>
        )}
      </div>

      {/* Faculty Cards Grid */}
      {filteredFaculty.length > 0 ? (
        <>
        <div className="faculty-grid">
          {filteredFaculty.slice(0, visibleCount).map((f, idx) => {
            const cardKey = `fac-${f.sNo}-${f.cabinNo}`;
            const pinKey = getFacultyPinKey(f);
            const isPinned = pinnedIds.includes(pinKey);
            const emailMenuOpen = openEmailMenuKey === cardKey;
            const studentSignature = user?.name
              ? `${user.name}${user.registrationNumber ? ` (${user.registrationNumber})` : ''}`
              : 'VIT Bhopal Student';
            const isLeadership =
              f.role &&
              (f.role.includes('Dean') ||
                f.role.includes('Programme Chair') ||
                f.role.includes('Division Head'));
            const initials = (f.name || 'F')
              .replace(/^(Dr\.|Prof\.|Mr\.|Ms\.|Mrs\.)\s*/i, '')
              .trim()
              .slice(0, 2)
              .toUpperCase() || 'FC';

            return (
              <motion.div
                key={cardKey}
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.15, delay: Math.min(idx * 0.01, 0.18) }}
                className={`faculty-card ${isLeadership ? 'leadership-card' : ''}`}
              >
                <div className="faculty-card-header">
                  <div className="faculty-avatar" style={{ fontSize: '0.82rem', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                    {initials}
                  </div>
                  <div className="faculty-meta">
                    <h3 className="faculty-name">{f.name}</h3>
                    <p className="faculty-role">{f.role || 'Faculty Member'}</p>
                  </div>
                  <button
                    type="button"
                    className={`faculty-pin-btn ${isPinned ? 'pinned' : ''}`}
                    onClick={() => togglePinFaculty(pinKey)}
                    aria-label={isPinned ? `Unpin ${f.name}` : `Pin ${f.name}`}
                    aria-pressed={isPinned}
                    title={isPinned ? 'Unpin faculty' : 'Pin faculty for quick access'}
                  >
                    <Star size={14} fill={isPinned ? 'currentColor' : 'none'} />
                  </button>
                </div>

                <div className="faculty-details">
                  {/* Metadata Pills */}
                  <div className="detail-row">
                    {f.empId && <span className="emp-pill">EMP #{f.empId}</span>}
                    {f.school && (
                      <span className={`school-pill ${f.school.toLowerCase().includes('scope') ? 'scope' : f.school.toLowerCase().includes('sasl') ? 'sasl' : 'scai'}`}>
                        {f.school}
                      </span>
                    )}
                  </div>

                  {/* Location Banner (Prominent & Un-truncated at bottom) */}
                  <div className="location-item prominent-location">
                    <Building2 size={15} className="detail-icon" style={{ color: 'hsl(var(--primary))' }} />
                    <span className="location-tag">
                      <strong style={{ color: 'hsl(var(--primary))' }}>{f.building || 'Block AB1'}</strong>
                      {f.roomNo && f.roomNo !== 'N/A' && (
                        <> • <strong style={{ color: 'hsl(var(--text-primary))' }}>Room {f.roomNo}</strong></>
                      )}
                      {f.cabinNo && f.cabinNo !== 'N/A' ? (
                        <> • <strong style={{ color: 'hsl(var(--secondary))' }}>Cabin {f.cabinNo}</strong></>
                      ) : (
                        <> • <span style={{ opacity: 0.7 }}>Cabin N/A</span></>
                      )}
                    </span>
                  </div>

                  {/* Phone & Email Action Box */}
                  <div className="contact-actions-grid">
                    {/* Phone Row */}
                    {f.phone ? (
                      (!user || user?.isGuest) ? (
                        <div 
                          className="contact-action-box guest-blurred"
                          onClick={() => { if (onRequireAuth) onRequireAuth(); else setShowAuthModal(true); }}
                          title="Log in to view phone number"
                        >
                          <div className="guest-blur-content" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', width: '100%', filter: 'blur(4px)', userSelect: 'none', pointerEvents: 'none' }} aria-hidden="true">
                            <Phone size={14} className="contact-icon text-cyan-400" />
                            <span className="contact-link">••••••••••</span>
                          </div>
                          <div className="guest-lock-overlay" style={{ display: 'flex', flexDirection: 'row', gap: '8px', alignItems: 'center', background: isLight ? 'rgba(248, 250, 252, 0.92)' : 'rgba(12, 13, 17, 0.88)', color: isLight ? '#1f1f1f' : '#ececec' }}>
                            <span style={{ fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}><Lock size={12} /> Login to View Phone</span>
                            <button className="btn-skeleton-signin">Sign In</button>
                          </div>
                        </div>
                      ) : (
                        <div className="contact-action-box">
                          <Phone size={14} className="contact-icon text-cyan-400" />
                          <a href={`tel:${f.phone}`} className="contact-link" title="Click to call">
                            {f.phone}
                          </a>
                          <button
                            className="copy-btn"
                            onClick={() => handleCopy(f.phone, `${cardKey}-phone`)}
                            title="Copy phone number"
                          >
                            {copiedId === `${cardKey}-phone` ? (
                              <Check size={13} className="text-emerald-400" />
                            ) : (
                              <Copy size={13} />
                            )}
                          </button>
                        </div>
                      )
                    ) : (
                      <div className="contact-action-box disabled">
                        <Phone size={14} className="contact-icon opacity-40" />
                        <span className="contact-text opacity-40">Phone N/A</span>
                      </div>
                    )}

                    {/* Email Row */}
                    {f.email ? (
                      (!user || user?.isGuest) ? (
                        <div 
                          className="contact-action-box guest-blurred"
                          onClick={() => { if (onRequireAuth) onRequireAuth(); else setShowAuthModal(true); }}
                          title="Log in to view email address"
                        >
                          <div className="guest-blur-content" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', width: '100%', filter: 'blur(4px)', userSelect: 'none', pointerEvents: 'none' }} aria-hidden="true">
                            <Mail size={14} className="contact-icon text-purple-400" />
                            <span className="contact-link">••••••@vitbhopal.ac.in</span>
                          </div>
                          <div className="guest-lock-overlay" style={{ display: 'flex', flexDirection: 'row', gap: '8px', alignItems: 'center', background: isLight ? 'rgba(248, 250, 252, 0.92)' : 'rgba(12, 13, 17, 0.88)', color: isLight ? '#1f1f1f' : '#ececec' }}>
                            <span style={{ fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}><Lock size={12} /> Login to View Email</span>
                            <button className="btn-skeleton-signin">Sign In</button>
                          </div>
                        </div>
                      ) : (
                        <div className="faculty-email-wrap">
                          <div className="contact-action-box">
                            <Mail size={14} className="contact-icon text-purple-400" />
                            <a href={`mailto:${f.email}`} className="contact-link" title="Click to email">
                              {f.email}
                            </a>
                            <button
                              type="button"
                              className="copy-btn faculty-tpl-btn"
                              onClick={() => setOpenEmailMenuKey(emailMenuOpen ? null : cardKey)}
                              title="Quick email templates"
                              aria-label={`Quick email templates for ${f.name}`}
                              aria-expanded={emailMenuOpen}
                            >
                              <ChevronDown size={12} />
                            </button>
                            <button
                              className="copy-btn"
                              onClick={() => handleCopy(f.email, `${cardKey}-email`)}
                              title="Copy email address"
                            >
                              {copiedId === `${cardKey}-email` ? (
                                <Check size={13} className="text-emerald-400" />
                              ) : (
                                <Copy size={13} />
                              )}
                            </button>
                          </div>
                          {emailMenuOpen && (
                            <div className="faculty-email-menu" role="menu">
                              {EMAIL_TEMPLATES.map((tpl) => {
                                const href = `mailto:${encodeURIComponent(f.email)}?subject=${encodeURIComponent(tpl.subject(f.name || 'Sir/Madam'))}&body=${encodeURIComponent(tpl.body(f.name || 'Sir/Madam', studentSignature))}`;
                                return (
                                  <a
                                    key={tpl.id}
                                    href={href}
                                    role="menuitem"
                                    className="faculty-email-menu-item"
                                    onClick={() => setOpenEmailMenuKey(null)}
                                  >
                                    {tpl.label}
                                  </a>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )
                    ) : null}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
        {filteredFaculty.length > visibleCount && (
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '1.5rem', marginBottom: '1rem' }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setVisibleCount(c => c + 36)}
              style={{ padding: '0.65rem 1.4rem', borderRadius: '10px', fontWeight: 600, fontSize: '0.88rem', cursor: 'pointer' }}
            >
              Show More ({filteredFaculty.length - visibleCount} remaining)
            </button>
          </div>
        )}
        </>
      ) : (
        <div className="no-results-box">
          <Building2 size={48} className="no-results-icon" />
          <h3>No faculty or cabins matched "{search}"</h3>
          <p>Try searching by faculty name, room number, cabin, or phone number.</p>
          <button className="reset-btn" onClick={() => { setSearch(''); setSelectedSchool('ALL'); setSelectedBuilding('ALL'); }}>
            Reset Search
          </button>
        </div>
      )}

      {/* Auth Prompt Modal for Guest Users */}
      {showAuthModal && (
        <div className="aurora-modal-overlay" onClick={() => setShowAuthModal(false)} style={{ zIndex: 99999 }}>
          <div 
            className="aurora-modal-card glass-panel" 
            onClick={(e) => e.stopPropagation()} 
            style={{ 
              maxWidth: '460px', 
              width: '90%', 
              padding: '1.75rem', 
              borderRadius: '20px', 
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '1rem'
            }}
          >
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: 'hsla(var(--primary) / 0.15)',
              border: '1px solid hsla(var(--primary) / 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'hsl(var(--primary))'
            }}>
              <Lock size={24} strokeWidth={1.8} />
            </div>
            <div>
              <h3 style={{ margin: '0 0 0.4rem 0', fontSize: '1.25rem', fontWeight: 800, color: 'hsl(var(--text-primary))' }}>
                Login Required
              </h3>
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'hsl(var(--text-secondary))', lineHeight: 1.5 }}>
                Faculty phone numbers and direct email addresses are reserved for registered VIT students. Please log in or create an account to view contact details.
              </p>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', width: '100%', marginTop: '0.5rem' }}>
              <button
                onClick={() => {
                  setShowAuthModal(false);
                  if (onRequireAuth) onRequireAuth();
                }}
                className="aurora-submit-btn"
                style={{ flex: 1, padding: '0.65rem 1rem', fontSize: '0.85rem', borderRadius: '10px' }}
              >
                Log In / Create Account
              </button>
              <button
                onClick={() => setShowAuthModal(false)}
                style={{
                  padding: '0.65rem 1rem',
                  fontSize: '0.85rem',
                  borderRadius: '10px',
                  border: '1px solid hsla(var(--border-glass))',
                  background: 'rgba(255,255,255,0.05)',
                  color: 'hsl(var(--text-secondary))',
                  cursor: 'pointer',
                  fontWeight: 600
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

export default FacultyDirectory;
