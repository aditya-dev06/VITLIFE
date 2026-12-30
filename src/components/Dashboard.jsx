import { useState, useEffect, useRef, useMemo, memo, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight, BarChart3, BookOpen, Briefcase, Building2, Calendar, Check,
  ChevronDown, Clock, Coffee, Compass, FileText, Flag, Inbox, Layers, Link2, Lock,
  Mail, MapPin, Pin, PinOff, Play, Search, Sparkles, Star, Sun, Sunrise,
  Ticket, Trash2, Unlock, User, Utensils, UtensilsCrossed, X
} from 'lucide-react';
import { useTheme } from './theme-provider';
import { useToast } from '../hooks/useToast';
import { useConfirm } from '../hooks/useConfirm';
import AccessibleModal from './ui/AccessibleModal';
import FrozenPromptBar from './ui/FrozenPromptBar';
import { CategoryIcon, StatusDot } from './ui/CampusIcons';
import { resolvePromptIntent } from '../utils/promptRouter';
import {
  PYQ_RECENCY_EVENT,
  readPyqRecency,
  recordPyqSearch,
  sortCourseGroupsByRecency
} from '../utils/pyqRecency';
const BounceCards = lazy(() => import('./BounceCards'));
import { cachedFetch } from '../utils/apiClient';

const eventTransformStyles = [
  'rotate(5deg) translate(-45px)',
  'rotate(2deg) translate(-22px)',
  'rotate(-1deg)',
  'rotate(-4deg) translate(22px)',
  'rotate(3deg) translate(45px)'
];

const SLOT_MAPPING = {
  A11: { day: 1, start: '08:30', end: '10:00' },
  B11: { day: 1, start: '10:05', end: '11:35' },
  C11: { day: 1, start: '11:40', end: '13:10' },
  A21: { day: 1, start: '13:15', end: '14:45' },
  A14: { day: 1, start: '14:50', end: '16:20' },
  B21: { day: 1, start: '16:25', end: '17:55' },
  C21: { day: 1, start: '18:00', end: '19:30' },

  D11: { day: 2, start: '08:30', end: '10:00' },
  E11: { day: 2, start: '10:05', end: '11:35' },
  F11: { day: 2, start: '11:40', end: '13:10' },
  D21: { day: 2, start: '13:15', end: '14:45' },
  E14: { day: 2, start: '14:50', end: '16:20' },
  E21: { day: 2, start: '16:25', end: '17:55' },
  F21: { day: 2, start: '18:00', end: '19:30' },

  A12: { day: 3, start: '08:30', end: '10:00' },
  B12: { day: 3, start: '10:05', end: '11:35' },
  C12: { day: 3, start: '11:40', end: '13:10' },
  A22: { day: 3, start: '13:15', end: '14:45' },
  B14: { day: 3, start: '14:50', end: '16:20' },
  B22: { day: 3, start: '16:25', end: '17:55' },
  A24: { day: 3, start: '18:00', end: '19:30' },

  D12: { day: 4, start: '08:30', end: '10:00' },
  E12: { day: 4, start: '10:05', end: '11:35' },
  F12: { day: 4, start: '11:40', end: '13:10' },
  D22: { day: 4, start: '13:15', end: '14:45' },
  F14: { day: 4, start: '14:50', end: '16:20' },
  E22: { day: 4, start: '16:25', end: '17:55' },
  F22: { day: 4, start: '18:00', end: '19:30' },

  A13: { day: 5, start: '08:30', end: '10:00' },
  B13: { day: 5, start: '10:05', end: '11:35' },
  C13: { day: 5, start: '11:40', end: '13:10' },
  A23: { day: 5, start: '13:15', end: '14:45' },
  C14: { day: 5, start: '14:50', end: '16:20' },
  B23: { day: 5, start: '16:25', end: '17:55' },
  B24: { day: 5, start: '18:00', end: '19:30' },

  D13: { day: 6, start: '08:30', end: '10:00' },
  E13: { day: 6, start: '10:05', end: '11:35' },
  F13: { day: 6, start: '11:40', end: '13:10' },
  D23: { day: 6, start: '13:15', end: '14:45' },
  D14: { day: 6, start: '14:50', end: '16:20' },
  D24: { day: 6, start: '16:25', end: '17:55' },
  E23: { day: 6, start: '18:00', end: '19:30' }
};

const CATEGORIES = [
  { key: 'all', label: 'All' },
  { key: 'tech', label: 'Tech', color: '180, 80%, 55%' },
  { key: 'music', label: 'Music & Arts', color: '280, 70%, 60%' },
  { key: 'speakers', label: 'Speakers', color: '30, 90%, 55%' },
  { key: 'motivation', label: 'Social & Motivation', color: '140, 60%, 50%' },
  { key: 'anime', label: 'Anime', color: '330, 75%, 60%' },
  { key: 'cultural', label: 'Cultural', color: '345, 80%, 60%' },
  { key: 'robotics', label: 'Robotics', color: '220, 75%, 55%' },
  { key: 'sports', label: 'Sports', color: '50, 85%, 55%' },
];

function getCategoryColorThemeAware(categoryKey, theme) {
  const cat = CATEGORIES.find(c => c.key === categoryKey);
  if (!cat) return theme === 'light' ? '250, 72%, 48%' : '263, 90%, 65%';
  if (theme === 'light') {
    switch (categoryKey) {
      case 'tech': return '180, 85%, 30%';       // dark cyan/teal
      case 'music': return '280, 65%, 42%';      // deep purple
      case 'speakers': return '30, 90%, 38%';     // dark orange/bronze
      case 'motivation': return '140, 60%, 32%';   // deep forest green
      case 'anime': return '330, 75%, 40%';      // deep velvet rose
      case 'cultural': return '345, 75%, 40%';   // deep red/crimson
      case 'robotics': return '220, 75%, 40%';   // deep royal blue
      case 'sports': return '40, 85%, 35%';      // dark golden olive
      default: return '250, 72%, 48%';
    }
  }
  return cat.color || '263, 90%, 65%';
}

function getDaysRemaining(dateStr) {
  if (!dateStr) return null;
  const eventDate = new Date(dateStr);
  if (isNaN(eventDate.getTime())) return null;
  const now = new Date();
  const diff = eventDate - now;
  if (diff <= 0) return null;
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}



function formatDate(dateStr) {
  if (!dateStr) return '';
  try {
    return new Date(dateStr).toLocaleDateString('en-IN', {
      weekday: 'short', year: 'numeric', month: 'short', day: 'numeric'
    });
  } catch { return dateStr; }
}

function formatDateTime(dtStr) {
  if (!dtStr) return '';
  try {
    return new Date(dtStr).toLocaleString('en-IN', {
      weekday: 'short', year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  } catch { return dtStr; }
}

function getEventStatus(event) {
  const now = new Date();
  const end = event.eventEndDateTime ? new Date(event.eventEndDateTime) : null;
  const start = event.eventStartDateTime ? new Date(event.eventStartDateTime) : (event.date ? new Date(event.date) : null);
  const regDeadline = event.registrationDeadline ? new Date(event.registrationDeadline) : null;

  if (end && now > end) return 'ended';
  if (start && now >= start && (!end || now <= end)) return 'ongoing';
  if (regDeadline && now > regDeadline) return 'reg_closed';
  if (regDeadline && now <= regDeadline) return 'reg_open';
  return 'upcoming';
}

function getStatusBadge(status) {
  switch (status) {
    case 'reg_open': return { text: 'Registration Open', tone: 'live', color: '140, 70%, 45%', bg: '140, 70%, 45%' };
    case 'ongoing': return { text: 'Happening Now', tone: 'upcoming', color: '210, 80%, 60%', bg: '210, 80%, 60%' };
    case 'reg_closed': return { text: 'Registration Closed', tone: 'warning', color: '40, 80%, 50%', bg: '40, 80%, 50%' };
    case 'ended': return { text: 'Ended', tone: 'ended', color: '0, 60%, 55%', bg: '0, 60%, 55%' };
    default: return { text: 'Upcoming', tone: 'neutral', color: '263, 70%, 60%', bg: '263, 70%, 60%' };
  }
}




function ClubLogo({ club, category, size = 24, borderRadius = '50%' }) {
  const [error, setError] = useState(false);
  const icon = club?.icon;
  
  const isUrl = (str) => {
    if (!str) return false;
    return str.startsWith('http://') || str.startsWith('https://') || str.startsWith('/uploads/') || str.startsWith('/');
  };

  const containerStyle = {
    width: `${size}px`,
    height: `${size}px`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'rgba(255, 255, 255, 0.05)',
    border: '1px solid hsla(var(--border-glass))',
    borderRadius: borderRadius,
    overflow: 'hidden',
    flexShrink: 0
  };

  if (!icon || error || !isUrl(icon)) {
    return (
      <div style={containerStyle}>
        <CategoryIcon category={category} size={Math.max(12, Math.round(size * 0.56))} />
      </div>
    );
  }

  return (
    <div style={containerStyle}>
      <img
        src={icon}
        alt={club?.name || ''}
        loading="lazy"
        decoding="async"
        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        onError={() => setError(true)}
      />
    </div>
  );
}

function EventDetailsModal({ event, onClose, user, token, clubs, fetchEvents, theme }) {
  const { showToast } = useToast();
  const { confirm: confirmDialog } = useConfirm();
  const [activePoster, setActivePoster] = useState(event.posterUrl);
  const isAdmin = user && user.role === 'admin';
  const canDelete = isAdmin || (user && event.createdBy === user.email);
  const catColor = getCategoryColorThemeAware(event.category, theme);
  const regUrl = event.registrationLink || `mailto:${event.createdBy}`;

  const handleTogglePin = async () => {
    try {
      const res = await fetch(`/api/events/${event.id}/pin`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ pinned: !event.pinned })
      });
      if (res.ok) {
        fetchEvents();
      } else {
        const data = await res.json();
        showToast(data.error || 'Failed to toggle pin status.', 'error');
      }
    } catch {
      showToast('Network error toggling pin status.', 'error');
    }
  };

  const handleDelete = async () => {
    const ok = await confirmDialog({
      title: 'Delete Event',
      message: 'Are you sure you want to delete this event?',
      confirmLabel: 'Delete',
      variant: 'danger'
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/events/${event.id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        fetchEvents();
        onClose();
      } else {
        const data = await res.json();
        showToast(data.error || 'Failed to delete event.', 'error');
      }
    } catch {
      showToast('Network error deleting event.', 'error');
    }
  };

  const eventClub = clubs.find(c => c.id === event.clubId);
  const clubName = eventClub ? eventClub.name : event.clubName || 'Unknown Club';
  const status = getEventStatus(event);
  const badge = getStatusBadge(status);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" role="dialog" aria-modal="true" aria-label={event.title} onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px', padding: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem' }}>
          <div style={{ flexGrow: 1, paddingRight: '1rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, color: 'hsl(var(--text-primary))', lineHeight: 1.35, letterSpacing: '-0.02em' }}>{event.title}</h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', marginTop: '0.65rem' }}>
              <ClubLogo club={eventClub} category={event.category} size={18} borderRadius="50%" />
              <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'hsl(var(--text-secondary))' }}>{clubName}</span>
              <span style={{ width: '3px', height: '3px', borderRadius: '50%', background: 'rgba(255,255,255,0.15)' }} />
              <span style={{
                fontSize: '0.68rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.03em',
                padding: '0.15rem 0.5rem',
                borderRadius: '9999px',
                background: status === 'reg_open' ? 'hsla(145, 65%, 52%, 0.08)' : 'hsla(355, 75%, 60%, 0.08)',
                color: status === 'reg_open' ? 'hsl(145, 65%, 52%)' : 'hsl(355, 75%, 60%)',
                border: status === 'reg_open' ? '1px solid hsla(145, 65%, 52%, 0.15)' : '1px solid hsla(355, 75%, 60%, 0.15)'
              }}>
                {badge.text}
              </span>
              <span style={{
                fontSize: '0.68rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.03em',
                padding: '0.15rem 0.5rem',
                borderRadius: '9999px',
                background: 'rgba(255, 255, 255, 0.03)',
                color: `hsl(${catColor})`,
                border: '1px solid rgba(255, 255, 255, 0.06)'
              }}>
                {event.category}
              </span>
            </div>
          </div>
          <button 
            onClick={onClose} 
            style={{
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              color: 'hsl(var(--text-secondary))',
              width: '30px',
              height: '30px',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              fontSize: '0.8rem',
              transition: 'all 0.2s ease',
              padding: 0,
              flexShrink: 0
            }}
            onMouseEnter={e => {
              e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)';
              e.currentTarget.style.color = 'hsl(var(--text-primary))';
              e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.15)';
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)';
              e.currentTarget.style.color = 'hsl(var(--text-secondary))';
              e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.06)';
            }}
            aria-label="Close"
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        {activePoster && (
          <div style={{ 
            width: '100%', 
            maxHeight: '320px', 
            borderRadius: '12px', 
            overflow: 'hidden', 
            marginBottom: '1.25rem', 
            border: '1px solid rgba(255, 255, 255, 0.06)',
            background: 'rgba(0, 0, 0, 0.2)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center'
          }}>
            <img 
              src={activePoster} 
              alt={event.title} 
              loading="lazy"
              decoding="async"
              style={{ 
                maxWidth: '100%', 
                maxHeight: '320px', 
                objectFit: 'contain', 
                display: 'block' 
              }} 
            />
          </div>
        )}

        {event.posterUrls && event.posterUrls.length > 1 && (
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.25rem', overflowX: 'auto', paddingBottom: '0.25rem' }}>
            {event.posterUrls.map((url, idx) => (
              <button 
                key={idx} 
                onClick={() => setActivePoster(url)}
                style={{
                  padding: 0,
                  border: activePoster === url ? '2px solid hsl(var(--primary))' : '2px solid transparent',
                  borderRadius: '6px',
                  overflow: 'hidden',
                  width: '50px',
                  height: '50px',
                  cursor: 'pointer',
                  background: 'transparent',
                  flexShrink: 0,
                  transition: 'border-color 0.2s ease'
                }}
              >
                <img src={url} alt={`Thumbnail ${idx + 1}`} loading="lazy" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              </button>
            ))}
          </div>
        )}

        {event.schedulePosterUrl && (
          <div>
            <h4 style={{ color: 'hsl(var(--text-primary))', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem' }}><Calendar size={15} strokeWidth={1.75} /> Event Schedule</h4>
            <div style={{ 
              width: '100%', 
              maxHeight: '320px', 
              borderRadius: '12px', 
              overflow: 'hidden', 
              marginBottom: '1.25rem', 
              border: '1px solid rgba(255, 255, 255, 0.06)',
              background: 'rgba(0, 0, 0, 0.2)',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center'
            }}>
              <img 
                src={event.schedulePosterUrl} 
                alt="Event Schedule" 
                loading="lazy"
                decoding="async"
                style={{ 
                  maxWidth: '100%', 
                  maxHeight: '320px', 
                  objectFit: 'contain', 
                  display: 'block' 
                }} 
              />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div>
            <h4 style={{ color: 'hsl(var(--text-primary))', marginBottom: '0.4rem', fontSize: '0.9rem', fontWeight: 600, letterSpacing: '-0.01em' }}>Description</h4>
            <p style={{ color: 'hsl(var(--text-secondary))', fontSize: '0.88rem', lineHeight: 1.6, margin: 0, whiteSpace: 'pre-wrap', opacity: 0.95 }}>
              {event.description}
            </p>
          </div>

          {/* Timeline Section */}
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            background: 'rgba(255, 255, 255, 0.01)',
            border: '1px solid rgba(255, 255, 255, 0.04)',
            borderRadius: '12px',
            padding: '1.25rem'
          }}>
            {/* Line 1: Registration Deadline */}
            {event.registrationDeadline && (
              <div style={{ display: 'flex', gap: '0.85rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: status === 'reg_open' ? 'hsl(145, 65%, 52%)' : 'hsl(355, 75%, 60%)', marginTop: '6px' }} />
                  <div style={{ width: '2px', flexGrow: 1, background: 'rgba(255,255,255,0.06)', minHeight: '16px' }} />
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'hsl(var(--text-muted))', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.03em' }}>Registration Deadline</div>
                  <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'hsl(var(--text-primary))', marginTop: '0.1rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Calendar size={14} strokeWidth={1.75} /> {formatDateTime(event.registrationDeadline)}
                  </div>
                </div>
              </div>
            )}

            {/* Line 2: Event Start */}
            {(event.eventStartDateTime || event.date) && (
              <div style={{ display: 'flex', gap: '0.85rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'hsl(var(--primary))', marginTop: '6px' }} />
                  {(event.eventEndDateTime || event.time) && <div style={{ width: '2px', flexGrow: 1, background: 'rgba(255,255,255,0.06)', minHeight: '16px' }} />}
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'hsl(var(--text-muted))', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.03em' }}>Event Start</div>
                  <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'hsl(var(--text-primary))', marginTop: '0.1rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Play size={14} strokeWidth={1.75} /> {event.eventStartDateTime ? formatDateTime(event.eventStartDateTime) : formatDate(event.date)}
                  </div>
                </div>
              </div>
            )}

            {/* Line 3: Event End */}
            {(event.eventEndDateTime || event.time) && (
              <div style={{ display: 'flex', gap: '0.85rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'hsl(var(--secondary))', marginTop: '6px' }} />
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'hsl(var(--text-muted))', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.03em' }}>Event End</div>
                  <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'hsl(var(--text-primary))', marginTop: '0.1rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Flag size={14} strokeWidth={1.75} /> {event.eventEndDateTime ? formatDateTime(event.eventEndDateTime) : event.time}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Bento Details Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div style={{ background: 'rgba(255, 255, 255, 0.01)', border: '1px solid rgba(255, 255, 255, 0.04)', borderRadius: '12px', padding: '0.85rem 1rem' }}>
              <div style={{ fontSize: '0.72rem', color: 'hsl(var(--text-muted))', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.03em', marginBottom: '0.2rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}><MapPin size={12} strokeWidth={1.75} /> Venue</div>
              <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'hsl(var(--text-primary))' }}>{event.venue || 'TBA'}</div>
            </div>
            <div style={{ background: 'rgba(255, 255, 255, 0.01)', border: '1px solid rgba(255, 255, 255, 0.04)', borderRadius: '12px', padding: '0.85rem 1rem' }}>
              <div style={{ fontSize: '0.72rem', color: 'hsl(var(--text-muted))', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.03em', marginBottom: '0.2rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}><Ticket size={12} strokeWidth={1.75} /> Entry Fee</div>
              <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'hsl(var(--text-primary))' }}>
                {event.price && event.price !== '0' && event.price.toLowerCase() !== 'free' ? `₹${event.price}` : 'Free'}
              </div>
            </div>
          </div>

          {event.tags && event.tags.length > 0 && (
            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {event.tags.map((tag, i) => (
                  <span key={i} className="opp-tag" style={{ fontSize: '0.72rem', padding: '0.2rem 0.5rem' }}>{tag}</span>
                ))}
              </div>
            </div>
          )}

          <div style={{ fontSize: '0.75rem', color: 'hsl(var(--text-muted))', borderTop: '1px solid rgba(255, 255, 255, 0.05)', paddingTop: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <User size={13} strokeWidth={1.75} /> <strong>Created by:</strong> {event.createdBy}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', borderTop: '1px solid rgba(255, 255, 255, 0.05)', paddingTop: '1.25rem', marginTop: '0.5rem' }}>
            <a
              className="btn-register"
              href={regUrl}
              target={event.registrationLink ? "_blank" : undefined}
              rel={event.registrationLink ? "noopener noreferrer" : undefined}
              style={{ textDecoration: 'none', flexGrow: 1, textAlign: 'center', justifyContent: 'center', padding: '0.7rem 1.25rem', borderRadius: '8px', fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
              onClick={e => e.stopPropagation()}
            >
              {event.registrationLink ? <><Link2 size={14} strokeWidth={1.75} /> Register Now</> : <><Mail size={14} strokeWidth={1.75} /> Contact Host</>}
            </a>
            
            {isAdmin && (
              <button
                onClick={(e) => { e.stopPropagation(); handleTogglePin(); }}
                title={event.pinned ? "Unpin Event" : "Pin Event"}
                style={{ 
                  padding: '0.7rem 1rem', 
                  fontSize: '0.8rem', 
                  background: 'transparent',
                  border: `1px solid ${event.pinned ? 'hsl(var(--primary))' : 'rgba(255, 255, 255, 0.06)'}`,
                  borderRadius: '8px',
                  color: event.pinned ? 'hsl(var(--primary))' : 'hsl(var(--text-secondary))',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  cursor: 'pointer',
                  fontWeight: 600
                }}
              >
                {event.pinned ? <><PinOff size={14} strokeWidth={1.75} /> Unpin</> : <><Pin size={14} strokeWidth={1.75} /> Pin</>}
              </button>
            )}

            {canDelete && (
              <button
                onClick={(e) => { e.stopPropagation(); handleDelete(); }}
                title="Delete event"
                style={{
                  background: 'rgba(239, 68, 68, 0.06)',
                  border: '1px solid rgba(239, 68, 68, 0.25)', 
                  borderRadius: '8px',
                  padding: '0.7rem 1rem', 
                  cursor: 'pointer', 
                  fontSize: '0.8rem',
                  color: '#f87171', 
                  transition: 'all 0.2s ease',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem'
                }}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(239, 68, 68, 0.12)'}
                onMouseLeave={e => e.currentTarget.style.background = 'rgba(239, 68, 68, 0.06)'}
              >
                <Trash2 size={14} strokeWidth={1.75} /> Delete
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

function DashboardEventCardItem({
  event,
  clubs,
  user,
  setSelectedEvent,
  handleTogglePin,
  theme
}) {
  const [imageLoaded, setImageLoaded] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  useEffect(() => {
    fetch(`/api/events/${event.id}/impression`, { method: 'POST' }).catch(() => {});
  }, [event.id]);

  const daysLeft = getDaysRemaining(event.registrationDeadline || event.date);
  const catColor = getCategoryColorThemeAware(event.category, theme);
  const eventClub = clubs.find(c => c.id === event.clubId);
  const clubName = eventClub ? eventClub.name : event.clubName || 'Unknown Club';
  const isAdmin = user && user.role === 'admin';
  const status = getEventStatus(event);
  const badge = getStatusBadge(status);
  const opacity = 1; // Enforce full opacity in stack to prevent card overlap visibility

  const handleImageLoad = () => {
    setImageLoaded(true);
  };

  const hasMultiplePosters = event.posterUrls && event.posterUrls.length > 1;
  const showBounce = hasMultiplePosters;

  return (
    <div
      className="glass-card event-card"
      onClick={() => setSelectedEvent(event)}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={{
        cursor: 'pointer',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        opacity: opacity,
        '--cat-color': catColor,
        background: 'rgba(255, 255, 255, 0.01)',
        border: event.pinned 
          ? '1px solid hsla(var(--primary) / 0.35)' 
          : '1px solid rgba(255, 255, 255, 0.05)',
        boxShadow: event.pinned 
          ? '0 8px 30px hsla(var(--primary) / 0.08)' 
          : '0 4px 20px rgba(0, 0, 0, 0.15)',
        borderRadius: '16px',
        width: '100%',
        flexShrink: 1,
        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        overflow: 'hidden'
      }}
    >
      {event.pinned && (
        <div style={{
          position: 'absolute', top: '0.75rem', left: '0.75rem',
          background: 'hsla(var(--primary) / 0.08)',
          border: '1px solid hsla(var(--primary) / 0.25)',
          color: 'hsl(var(--primary))', fontSize: '0.65rem', fontWeight: 800,
          padding: '0.2rem 0.5rem', borderRadius: '6px', zIndex: 5,
          textTransform: 'uppercase', letterSpacing: '0.05em',
          backdropFilter: 'blur(8px)',
          display: 'inline-flex', alignItems: 'center', gap: '0.25rem'
        }}>
          <Pin size={10} strokeWidth={2} /> Featured
        </div>
      )}

      <div 
        className={`status-badge ${status.replace('_', '-')}`}
        style={{ 
          position: 'absolute', top: '0.75rem', right: '0.75rem', zIndex: 5,
          background: status === 'reg_open' ? 'hsla(145, 65%, 52%, 0.08)' : 'hsla(355, 75%, 60%, 0.08)',
          color: status === 'reg_open' ? 'hsl(145, 65%, 52%)' : 'hsl(355, 75%, 60%)',
          border: status === 'reg_open' ? '1px solid hsla(145, 65%, 52%, 0.15)' : '1px solid hsla(355, 75%, 60%, 0.15)',
          fontSize: '0.65rem', fontWeight: 800, padding: '0.2rem 0.5rem', borderRadius: '6px',
          textTransform: 'uppercase', letterSpacing: '0.05em', backdropFilter: 'blur(8px)',
          display: 'inline-flex', alignItems: 'center', gap: '0.35rem'
        }}
      >
        <StatusDot tone={badge.tone} size={6} /> {badge.text}
      </div>

      {event.posterUrl && (
        showBounce ? (
          <div style={{ height: '140px', width: '100%', overflow: 'hidden', borderBottom: '1px solid rgba(255, 255, 255, 0.04)', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.3)' }}>
            <Suspense fallback={null}>
              <BounceCards
                className="event-card-bounce"
                images={event.posterUrls}
                containerWidth="100%"
                containerHeight={140}
                animationDelay={0.3}
                animationStagger={0.05}
                easeType="elastic.out(1, 0.7)"
                transformStyles={eventTransformStyles}
                enableHover={true}
                pushOffset={35}
                isHovered={isHovered}
              />
            </Suspense>
          </div>
        ) : (
          <div style={{ height: '140px', width: '100%', overflow: 'hidden', borderBottom: '1px solid rgba(255, 255, 255, 0.04)', background: 'rgba(0,0,0,0.3)', position: 'relative' }}>
            <img
              src={event.posterUrl}
              alt={event.title}
              onLoad={handleImageLoad}
              loading="lazy"
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                display: 'block',
                opacity: imageLoaded ? 1 : 0.3,
                transition: 'opacity 0.3s ease'
              }}
              onError={(e) => { e.target.style.display = 'none'; }}
            />
          </div>
        )
      )}

      <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', flexGrow: 1, gap: '0.65rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
          <h4 style={{ fontSize: '0.98rem', fontWeight: 700, color: 'hsl(var(--text-primary))', margin: 0, flex: 1, lineHeight: 1.35, letterSpacing: '-0.01em' }}>
            {event.title}
          </h4>
          {daysLeft !== null && status !== 'ended' && (
            <span style={{
              fontSize: '0.65rem',
              fontWeight: 700,
              color: 'hsl(var(--accent))',
              background: 'hsla(var(--accent) / 0.08)',
              border: '1px solid hsla(var(--accent) / 0.15)',
              padding: '0.15rem 0.4rem',
              borderRadius: '4px',
              whiteSpace: 'nowrap'
            }}>
              <Clock size={11} strokeWidth={1.75} /> {daysLeft}d left
            </span>
          )}
        </div>

        <div style={{
          display: 'flex', alignItems: 'center', gap: '0.45rem',
          fontSize: '0.78rem', fontWeight: 600, color: `hsl(${catColor})`
        }}>
          <ClubLogo club={eventClub} category={event.category} size={18} borderRadius="50%" />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', opacity: 0.9 }}>{clubName}</span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.4rem', fontSize: '0.72rem', color: 'hsl(var(--text-muted))' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}><Calendar size={12} strokeWidth={1.75} /> {event.eventStartDateTime ? formatDateTime(event.eventStartDateTime) : formatDate(event.date)}</span>
          {event.venue && (
            <>
              <span style={{ opacity: 0.35 }}>·</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}><MapPin size={12} strokeWidth={1.75} /> {event.venue}</span>
            </>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', marginTop: '0.1rem', paddingTop: '0.65rem', borderTop: '1px solid rgba(255, 255, 255, 0.04)' }}>
          {event.registrationDeadline ? (
            <span style={{ color: status === 'reg_closed' || status === 'ended' ? 'hsl(355, 75%, 60%)' : 'hsl(145, 65%, 52%)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
              <FileText size={12} strokeWidth={1.75} /> Reg. {status === 'reg_closed' || status === 'ended' ? 'closed' : `till ${formatDateTime(event.registrationDeadline)}`}
            </span>
          ) : <span />}
          <span style={{ 
            fontWeight: 700, 
            color: event.price && event.price !== '0' && event.price.toLowerCase() !== 'free' ? 'hsl(var(--accent))' : 'hsl(145, 65%, 52%)',
            background: event.price && event.price !== '0' && event.price.toLowerCase() !== 'free' ? 'hsla(var(--accent) / 0.08)' : 'hsla(145, 65%, 52%, 0.08)',
            border: event.price && event.price !== '0' && event.price.toLowerCase() !== 'free' ? '1px solid hsla(var(--accent) / 0.15)' : '1px solid hsla(145, 65%, 52%, 0.15)',
            padding: '0.15rem 0.4rem',
            borderRadius: '4px'
          }}>
            {event.price && event.price !== '0' && event.price.toLowerCase() !== 'free' ? `₹${event.price}` : 'Free'}
          </span>
        </div>

        {isAdmin && (
          <div style={{ marginTop: '0.25rem', paddingTop: '0.5rem', display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid rgba(255, 255, 255, 0.04)' }}>
            <button
              onClick={(e) => handleTogglePin(event, e)}
              className="btn-promote"
              style={{ padding: '0.25rem 0.5rem', fontSize: '0.7rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
            >
              {event.pinned ? <><PinOff size={11} strokeWidth={1.75} /> Unpin</> : <><Pin size={11} strokeWidth={1.75} /> Pin</>}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// Mess options — live data fetched from messmenu.me via our backend proxy
const MESS_OPTIONS = [
  { id: 'mayuri-boys', name: 'Mayuri Boys', group: 'boys' },
  { id: 'jmb-boys', name: 'JMB Boys', group: 'boys' },
  { id: 'crcl-boys', name: 'Rassense', group: 'boys' },
  { id: 'safal-boys', name: 'Safal', group: 'boys' },
  { id: 'suthra-mess', name: 'Suthra', group: 'boys' },
  { id: 'anchor-mess', name: 'Anchor', group: 'boys' },
  { id: 'ab-girls', name: 'AB Girls', group: 'girls' },
  { id: 'mayuri-girls', name: 'Mayuri Girls', group: 'girls' }
];

const MEAL_TIME_STRINGS = {
  breakfast: '07:30 - 09:30',
  lunch: '12:15 - 14:30',
  snacks: '17:00 - 18:30',
  dinner: '19:15 - 21:15'
};

// Side dishes / staples to filter out for a cleaner display
const SIDE_DISH_KEYWORDS = [
  'tea', 'coffee', 'milk', 'bread', 'butter', 'jam', 'pickle', 'papad',
  'fryums', 'salad', 'curd', 'raita', 'chutney', 'sauce', 'ketchup',
  'banana', 'fruit', 'sprouts', 'boiled egg', 'rasam', 'plain rice',
  'south indian plain rice', 'roti', 'chapati', 'chapathi', 'phulka',
  'tawa roti', 'butter roti', 'plain roti', 'lemon', 'cut lemon',
  'mix salad', 'fresh salad', 'onion', 'buttermilk', 'butter milk',
];

const MESS_FAV_KEY = 'vit_mess_fav_dishes_v1';
const QUICK_DISH_FILTERS = ['Paneer', 'Biryani', 'Dosa', 'Egg', 'Chicken', 'Chole', 'Noodles'];

function loadFavoriteDishes() {
  try {
    const raw = localStorage.getItem(MESS_FAV_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(x => typeof x === 'string' && x.trim()).slice(0, 20) : [];
  } catch {
    return [];
  }
}

function renderHighlightedText(text, query, isLight) {
  const safeText = String(text || '');
  const q = String(query || '').trim();
  if (!q) return safeText;
  const lowerText = safeText.toLowerCase();
  const lowerQ = q.toLowerCase();
  const parts = [];
  let cursor = 0;
  let matchIdx = lowerText.indexOf(lowerQ, cursor);
  while (matchIdx !== -1) {
    if (matchIdx > cursor) parts.push(safeText.slice(cursor, matchIdx));
    parts.push(
      <mark
        key={`${matchIdx}-${cursor}`}
        style={{
          background: isLight ? '#fef08a' : 'rgba(250, 204, 21, 0.28)',
          color: isLight ? '#141416' : '#fef9c3',
          padding: '0 2px',
          borderRadius: '4px',
          fontWeight: 700
        }}
      >
        {safeText.slice(matchIdx, matchIdx + q.length)}
      </mark>
    );
    cursor = matchIdx + q.length;
    matchIdx = lowerText.indexOf(lowerQ, cursor);
  }
  if (cursor < safeText.length) parts.push(safeText.slice(cursor));
  return parts;
}

const filterMainDishes = (itemsStr) => {
  if (!itemsStr || itemsStr === 'Menu not available' || itemsStr === 'Loading menu...') return [];
  const items = itemsStr.split(',').map(i => i.trim()).filter(Boolean);
  const mainDishes = items.filter(item => {
    const lower = item.toLowerCase();
    // Keep items that don't match any side dish keyword exactly
    return !SIDE_DISH_KEYWORDS.some(kw => {
      // Match full item or item surrounded by typical patterns
      return lower === kw || lower === kw + 's' 
        || lower === 'plain ' + kw || lower === kw + ' (north & south)'
        || lower === 'plain rice (north & south)';
    });
  });
  // If everything got filtered out, return top 3 original items
  return mainDishes.length > 0 ? mainDishes.slice(0, 5) : items.slice(0, 3);
};

const Dashboard = ({ stats, user, opportunities, onNavigate, onOpenSearch, onOpenSettings, onToggleTheme, onUpdateSemester, clubs = [], events = [], fetchEvents, token, theme, onNavigateToEvent, eventsLocked = true, onToggleEventsLock, isAdmin = false }) => {
  useTheme();
  const { showToast } = useToast();
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [quickPrompt, setQuickPrompt] = useState('');
  const [promptMode, setPromptMode] = useState('auto');
  const [shimmerKey, setShimmerKey] = useState(0);
  const [promptFacultyList, setPromptFacultyList] = useState([]);
  const [promptCourseGroups, setPromptCourseGroups] = useState([]);
  const [pyqRecency, setPyqRecency] = useState(() => readPyqRecency());
  const papersFallbackTriedRef = useRef(false);
  const livePromptIntent = useMemo(() => resolvePromptIntent(quickPrompt, promptMode), [quickPrompt, promptMode]);

  useEffect(() => {
    const syncRecency = () => setPyqRecency(readPyqRecency());
    window.addEventListener(PYQ_RECENCY_EVENT, syncRecency);
    return () => window.removeEventListener(PYQ_RECENCY_EVENT, syncRecency);
  }, []);

  // Hydrate cached PYQ course groups & lazy-load faculty directory on first prompt input
  useEffect(() => {
    if (!quickPrompt.trim()) return;
    let cancelled = false;

    if (promptFacultyList.length === 0) {
      import('../data/facultyDirectory')
        .then((mod) => {
          if (!cancelled && Array.isArray(mod.FACULTY_DIRECTORY)) {
            setPromptFacultyList(mod.FACULTY_DIRECTORY);
          }
        })
        .catch(() => {});
    }

    if (promptCourseGroups.length === 0) {
      const groupPapers = (list) => {
        const map = new Map();
        for (const p of list) {
          const code = (p?.courseCode || '').trim().toUpperCase();
          if (!code) continue;
          if (!map.has(code)) {
            map.set(code, {
              courseCode: code,
              courseTitle: p.courseTitle || code,
              semester: p.semester || 1,
              searchText: `${code} ${p.courseTitle || ''} ${p.department || ''}`.toLowerCase(),
              count: 0
            });
          }
          map.get(code).count += 1;
        }
        return Array.from(map.values());
      };

      let loadedFromCache = false;
      try {
        const rawCache = localStorage.getItem('vitlife_papers_cache_v1');
        if (rawCache) {
          const parsed = JSON.parse(rawCache);
          const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.papers) ? parsed.papers : [];
          if (list.length > 0) {
            setPromptCourseGroups(groupPapers(list));
            loadedFromCache = true;
          }
        }
      } catch {
        /* ignore cache read failure */
      }

      if (!loadedFromCache && !papersFallbackTriedRef.current) {
        papersFallbackTriedRef.current = true;
        fetch('/api/papers')
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (!cancelled && Array.isArray(data?.papers) && data.papers.length > 0) {
              setPromptCourseGroups(groupPapers(data.papers));
            }
          })
          .catch(() => {});
      }
    }

    return () => {
      cancelled = true;
    };
  }, [quickPrompt, promptFacultyList.length, promptCourseGroups.length]);

  const executePromptAction = (intent) => {
    setQuickPrompt('');
    if (!intent) return;
    if (intent.action === 'upload-pyq') {
      try {
        sessionStorage.setItem('vitlife_open_pyq_upload', '1');
      } catch {
        /* ignore storage error */
      }
      onNavigate('community');
      return;
    }
    if (intent.action === 'scroll-mess') {
      const el = document.getElementById('dashboard-mess-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.style.transition = 'outline-color 300ms ease';
        el.style.outline = '1px solid hsl(var(--text-primary) / 0.45)';
        el.style.borderRadius = '12px';
        setTimeout(() => {
          el.style.outline = 'none';
        }, 1400);
      }
      return;
    }
    if (intent.action === 'toggle-theme') {
      if (onToggleTheme) {
        onToggleTheme(intent.query);
      }
      return;
    }
    if (intent.action === 'open-settings') {
      if (onOpenSettings) {
        onOpenSettings();
      } else if (onOpenSearch) {
        onOpenSearch();
      }
      return;
    }
    if (intent.action === 'open-flashcards') {
      try {
        sessionStorage.setItem('vitlife_toolkit_tab', 'flashcards');
      } catch {
        /* ignore storage error */
      }
      onNavigate('toolkit');
      window.dispatchEvent(new CustomEvent('vitlife-toolkit-tab', { detail: 'flashcards' }));
      return;
    }
    if (intent.action === 'open-focus-studio') {
      try {
        sessionStorage.setItem('vitlife_toolkit_tab', 'focus');
      } catch {
        /* ignore storage error */
      }
      onNavigate('toolkit');
      window.dispatchEvent(new CustomEvent('vitlife-toolkit-tab', { detail: 'focus' }));
      return;
    }
    if (intent.action === 'command-palette' && onOpenSearch) {
      try {
        sessionStorage.setItem('vitlife_search_prefill', intent.query);
      } catch {
        /* ignore storage error */
      }
      onOpenSearch();
      return;
    }
    if (intent.target === 'community' && intent.query) {
      recordPyqSearch(intent.query);
      try {
        sessionStorage.setItem('vitlife_pyq_prefill', intent.query);
      } catch {
        /* ignore storage error */
      }
      onNavigate('community');
      window.dispatchEvent(new CustomEvent('vitlife-pyq-prefill', { detail: intent.query }));
      return;
    }
    if (intent.target === 'faculty' && intent.query) {
      try {
        sessionStorage.setItem('vitlife_faculty_prefill', intent.query);
      } catch {
        /* ignore storage error */
      }
      onNavigate('faculty');
      window.dispatchEvent(new CustomEvent('vitlife-faculty-prefill', { detail: intent.query }));
      return;
    }
    onNavigate(intent.target);
  };

  const promptSuggestions = useMemo(() => {
    const q = quickPrompt.trim();
    if (!q) return [];
    const qLower = q.toLowerCase();
    const hits = [];

    // 1. Primary resolved intent shortcut
    const primary = resolvePromptIntent(q, promptMode);
    if (primary.label) {
      hits.push({
        id: 'primary-intent',
        title: primary.target === 'community' && primary.query
          ? `Search PYQs for "${primary.query}"`
          : primary.target === 'faculty' && primary.query
            ? `Find Faculty / Cabin "${primary.query}"`
            : primary.label,
        sub: 'Press Enter to run immediately',
        badge: promptMode === 'auto' ? 'Smart' : promptMode.toUpperCase(),
        icon: Search,
        run: () => executePromptAction(primary)
      });
    }

    // 2. Matching PYQ Courses (ranked by user recency)
    if (promptMode === 'auto' || promptMode === 'pyq') {
      const matchedCourses = sortCourseGroupsByRecency(
        promptCourseGroups.filter((g) => g.searchText.includes(qLower)),
        pyqRecency
      ).slice(0, 3);
      for (const g of matchedCourses) {
        hits.push({
          id: `pyq-${g.courseCode}`,
          title: `${g.courseCode} · ${g.courseTitle}`,
          sub: `${g.count} ${g.count === 1 ? 'paper' : 'papers'} · Sem ${g.semester}`,
          badge: 'PYQ',
          icon: FileText,
          run: () => executePromptAction({ action: 'navigate', target: 'community', query: g.courseCode })
        });
      }
    }

    // 3. Matching Faculty Cabins
    if (promptMode === 'auto' || promptMode === 'faculty') {
      let facCount = 0;
      for (const f of promptFacultyList) {
        if (facCount >= 3) break;
        const hay = `${f.name || ''} ${f.school || ''} ${f.roomNo || ''} ${f.cabinNo || ''} ${f.building || ''}`.toLowerCase();
        if (hay.includes(qLower)) {
          const loc = `${f.building || ''} ${f.roomNo || ''} ${f.cabinNo ? `Cabin ${f.cabinNo}` : ''}`.trim();
          hits.push({
            id: `fac-${f.sNo || f.name}`,
            title: f.name,
            sub: `${f.school || 'Faculty'} · ${loc}`,
            badge: f.building || 'Cabin',
            icon: Building2,
            run: () => executePromptAction({ action: 'navigate', target: 'faculty', query: f.name })
          });
          facCount += 1;
        }
      }
    }

    // 4. Campus tools & actions
    const campusActions = [
      { id: 'act-mess', title: 'Mess Menu', sub: 'View live breakfast, lunch, snacks & dinner', badge: 'Today', icon: Utensils, kw: 'mess menu food breakfast lunch dinner snacks mayuri crcl jmb safal', intent: { action: 'scroll-mess', target: 'dashboard', query: q } },
      { id: 'act-timetable', title: 'Timetable Schedule', sub: 'Weekly grid and VTOP slot parser', badge: 'Page', icon: Calendar, kw: 'timetable schedule class slot', intent: { action: 'navigate', target: 'timetable', query: q } },
      { id: 'act-flashcards', title: 'Flashcard Revision Deck', sub: '3D-flip active recall cards & bulk import', badge: 'Study', icon: Layers, kw: 'flashcard flashcards revision deck quiz cards active recall', intent: { action: 'open-flashcards', target: 'toolkit', query: q } },
      { id: 'act-toolkit', title: 'Attendance & GPA Toolkit', sub: '75% bunk calculator & CGPA planner', badge: 'Tool', icon: BarChart3, kw: 'attendance bunk gpa cgpa calculator toolkit', intent: { action: 'navigate', target: 'toolkit', query: q } },
      { id: 'act-upload', title: 'Upload PYQ Paper', sub: 'Share a question paper PDF or photo', badge: 'Action', icon: FileText, kw: 'upload share submit paper pyq pdf', intent: { action: 'upload-pyq', target: 'community', query: '' } },
      { id: 'act-guide', title: 'VIT Bhopal Guide', sub: 'Campus handbook & fresher roadmap', badge: 'Guide', icon: BookOpen, kw: 'guide handbook fresher roadmap', intent: { action: 'navigate', target: 'guide', query: q } },
      { id: 'act-theme', title: `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`, sub: 'Toggle interface theme immediately', badge: 'Theme', icon: Sun, kw: 'light dark mode theme appearance', intent: { action: 'toggle-theme', target: 'theme', query: theme === 'dark' ? 'light' : 'dark' } },
      { id: 'act-settings', title: 'Account & Security Settings', sub: 'Change password & manage active devices', badge: 'Settings', icon: Lock, kw: 'settings password security active devices sessions profile', intent: { action: 'open-settings', target: 'settings', query: q } }
    ];
    for (const act of campusActions) {
      if (hits.length >= 7) break;
      if (act.kw.includes(qLower) || act.title.toLowerCase().includes(qLower)) {
        hits.push({
          id: act.id,
          title: act.title,
          sub: act.sub,
          badge: act.badge,
          icon: act.icon,
          run: () => executePromptAction(act.intent)
        });
      }
    }

    // 5. Clubs / Events / Opportunities
    if (hits.length < 7) {
      for (const ev of events) {
        if (hits.length >= 7) break;
        if (`${ev.title || ''} ${ev.organizer || ''} ${ev.category || ''}`.toLowerCase().includes(qLower)) {
          hits.push({
            id: `ev-${ev.id || ev.title}`,
            title: ev.title,
            sub: `${ev.organizer || 'Campus Event'} · ${ev.date || 'Upcoming'}`,
            badge: 'Event',
            icon: Ticket,
            run: () => executePromptAction({ action: 'navigate', target: 'campus', query: ev.title })
          });
        }
      }
    }
    if (hits.length < 7 && Array.isArray(opportunities)) {
      for (const op of opportunities) {
        if (hits.length >= 7) break;
        if (`${op.title || ''} ${op.company || op.provider || ''}`.toLowerCase().includes(qLower)) {
          hits.push({
            id: `op-${op.id || op.title}`,
            title: op.title,
            sub: op.company || op.provider || 'Opportunity',
            badge: 'Career',
            icon: Briefcase,
            run: () => executePromptAction({ action: 'navigate', target: 'opportunities', query: op.title })
          });
        }
      }
    }

    return hits.slice(0, 7);
  }, [quickPrompt, promptMode, promptCourseGroups, promptFacultyList, pyqRecency, theme, events, opportunities]);
  const [isMobileDevice, setIsMobileDevice] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [isDemoView, setIsDemoView] = useState(false);
  const [showAllDishes, setShowAllDishes] = useState(false);
  const [showFullMenuModal, setShowFullMenuModal] = useState(false);
  const [favoriteDishes, setFavoriteDishes] = useState(() => loadFavoriteDishes());
  const [menuSearchQuery, setMenuSearchQuery] = useState('');
  const [menuFavOnly, setMenuFavOnly] = useState(false);

  const normalizeDishKey = (dish) => String(dish || '').trim().toLowerCase().replace(/\s+/g, ' ');

  const isFavoriteDish = (dish) => {
    const norm = normalizeDishKey(dish);
    if (!norm) return false;
    return favoriteDishes.some((fav) => norm.includes(fav) || fav.includes(norm));
  };

  const toggleFavoriteDish = (dish) => {
    const norm = normalizeDishKey(dish);
    if (!norm) return;
    setFavoriteDishes((prev) => {
      const exists = prev.some((f) => f === norm);
      const next = exists ? prev.filter((f) => f !== norm) : [norm, ...prev].slice(0, 20);
      try {
        localStorage.setItem(MESS_FAV_KEY, JSON.stringify(next));
      } catch {
        /* ignore storage error */
      }
      showToast(
        exists ? `Removed "${dish}" from favorite dishes` : `Starred "${dish}" — we'll flag it when served!`,
        exists ? 'info' : 'success'
      );
      return next;
    });
  };

  useEffect(() => {
    if (!user || !user.timetable || user.timetable.length === 0) {
      const interval = setInterval(() => {
        setIsDemoView(prev => !prev);
      }, 4000);
      return () => clearInterval(interval);
    }
  }, [user]);
  const [mealCycleOffset, setMealCycleOffset] = useState(0);
  const mealResetTimeoutRef = useRef(null);

  useEffect(() => {
    if (mealCycleOffset > 0) {
      if (mealResetTimeoutRef.current) {
        clearTimeout(mealResetTimeoutRef.current);
      }
      mealResetTimeoutRef.current = setTimeout(() => {
        setMealCycleOffset(0);
      }, 15000);
    }
    return () => {
      if (mealResetTimeoutRef.current) {
        clearTimeout(mealResetTimeoutRef.current);
      }
    };
  }, [mealCycleOffset]);

  const [selectedMess, setSelectedMess] = useState(() => {
    const OLD_TO_NEW = { mayuri: 'mayuri-boys', crcl: 'crcl-boys', jmb: 'jmb-boys', safal: 'safal-boys' };
    const stored = localStorage.getItem('ds_selected_mess') || 'mayuri-boys';
    const migrated = OLD_TO_NEW[stored] || stored;
    if (migrated !== stored) localStorage.setItem('ds_selected_mess', migrated);
    return migrated;
  });
  const [messMenuData, setMessMenuData] = useState(null); // Live menu data from API
  const [messMenuLoading, setMessMenuLoading] = useState(false);
  const [messDropdownOpen, setMessDropdownOpen] = useState(false);
  const messDropdownRef = useRef(null);
  const messButtonRef = useRef(null);
  const [dropdownCoords, setDropdownCoords] = useState({ top: 0, left: 0 });

  const toggleMessDropdown = () => {
    if (!messDropdownOpen && messButtonRef.current) {
      const rect = messButtonRef.current.getBoundingClientRect();
      setDropdownCoords({
        top: rect.bottom + 6,
        left: Math.max(10, rect.right - 220)
      });
    }
    setMessDropdownOpen(prev => !prev);
  };

  const selectMess = (messId) => {
    setSelectedMess(messId);
    localStorage.setItem('ds_selected_mess', messId);
    setMessDropdownOpen(false);
  };

  const [semDropdownOpen, setSemDropdownOpen] = useState(false);
  const semDropdownRef = useRef(null);
  const semButtonRef = useRef(null);
  const [semDropdownCoords, setSemDropdownCoords] = useState({ top: 0, left: 0 });

  const toggleSemDropdown = () => {
    if (!semDropdownOpen && semButtonRef.current) {
      const rect = semButtonRef.current.getBoundingClientRect();
      setSemDropdownCoords({
        top: rect.bottom + 6,
        left: Math.max(10, rect.left)
      });
    }
    setSemDropdownOpen(prev => !prev);
  };

  const selectSemester = (semVal) => {
    onUpdateSemester(semVal);
    setSemDropdownOpen(false);
  };

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        messDropdownRef.current && !messDropdownRef.current.contains(event.target) &&
        messButtonRef.current && !messButtonRef.current.contains(event.target)
      ) {
        setMessDropdownOpen(false);
      }
      if (
        semDropdownRef.current && !semDropdownRef.current.contains(event.target) &&
        semButtonRef.current && !semButtonRef.current.contains(event.target)
      ) {
        setSemDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch live mess menu data from our backend proxy (which calls messmenu.me)
  useEffect(() => {
    let cancelled = false;
    const fetchMenu = async () => {
      setMessMenuLoading(true);
      try {
        const res = await cachedFetch(`/api/mess-menu/${selectedMess}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (!cancelled && json.success && json.data) {
          setMessMenuData(json.data);
        }
      } catch (err) {
        console.error('[MessMenu] Failed to fetch live data:', err);
        // Keep existing data on error (stale is better than nothing)
      } finally {
        if (!cancelled) setMessMenuLoading(false);
      }
    };
    fetchMenu();
    return () => { cancelled = true; };
  }, [selectedMess]);

  // Tinder Stack State
  const [currentStackIndex, setCurrentStackIndex] = useState(0);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [swipeAction, setSwipeAction] = useState(null); // 'like' | 'skip' | null
  const [exitDirection, setExitDirection] = useState(null); // { x, y } when flying off
  const [showSwipeHint, setShowSwipeHint] = useState(() => {
    return !localStorage.getItem('ds_swipe_hint_seen');
  });
  const swipeTimeoutRef = useRef(null);

  useEffect(() => {
    return () => {
      if (swipeTimeoutRef.current) clearTimeout(swipeTimeoutRef.current);
    };
  }, []);

  // Auto-dismiss the hint after first swipe or after 6 seconds
  useEffect(() => {
    if (!showSwipeHint) return;
    const timer = setTimeout(() => {
      localStorage.setItem('ds_swipe_hint_seen', 'true');
      setShowSwipeHint(false);
    }, 6000);
    return () => clearTimeout(timer);
  }, [showSwipeHint]);

  const handleSwipe = (direction) => {
    if (exitDirection) return;
    if (showSwipeHint) {
      localStorage.setItem('ds_swipe_hint_seen', 'true');
      setShowSwipeHint(false);
    }
    const dirX = direction === 'right' ? 450 : -450;
    setExitDirection({ x: dirX, y: 0 });
    setSwipeAction(direction);
    if (swipeTimeoutRef.current) clearTimeout(swipeTimeoutRef.current);
    swipeTimeoutRef.current = setTimeout(() => {
      setCurrentStackIndex(prev => prev + 1);
      setExitDirection(null);
      setSwipeAction(null);
      setDragOffset({ x: 0, y: 0 });
    }, 350);
  };

  const handlePointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest('button') || e.target.closest('a')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragStart({ x: e.clientX, y: e.clientY });
    setIsDragging(true);
    setDragOffset({ x: 0, y: 0 });
    setSwipeAction(null);
  };

  const handlePointerMove = (e) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    setDragOffset({ x: dx, y: dy });
    if (dx > 40) {
      setSwipeAction('like');
    } else if (dx < -40) {
      setSwipeAction('skip');
    } else {
      setSwipeAction(null);
    }
  };

  const handlePointerUp = (e, eventItem) => {
    if (!isDragging) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignored: pointer capture release failed
    }
    setIsDragging(false);
    const totalDist = Math.abs(dragOffset.x) + Math.abs(dragOffset.y);
    if (dragOffset.x > 120) {
      handleSwipe('right');
    } else if (dragOffset.x < -120) {
      handleSwipe('left');
    } else {
      setDragOffset({ x: 0, y: 0 });
      setSwipeAction(null);
      if (totalDist < 6) {
        if (onNavigateToEvent) {
          onNavigateToEvent(eventItem.id);
        }
      }
    }
  };

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 15000); // Check every 15 seconds to ensure quick updates
    return () => clearInterval(timer);
  }, []);

  const getUpcomingMealInfo = () => {
    const hours = currentTime.getHours();
    const minutes = currentTime.getMinutes();
    const currentMinutes = hours * 60 + minutes;
    const currentDay = currentTime.getDay(); // 0-6

    let baseMealType;
    let baseIsTomorrow = false;
    let baseTargetDay = currentDay;
    let baseIsServingNow = false;

    if (currentMinutes <= 570) {
      baseMealType = 'breakfast';
      baseIsServingNow = currentMinutes >= 450;
    } else if (currentMinutes <= 870) {
      baseMealType = 'lunch';
      baseIsServingNow = currentMinutes >= 735;
    } else if (currentMinutes <= 1110) {
      baseMealType = 'snacks';
      baseIsServingNow = currentMinutes >= 1020;
    } else if (currentMinutes <= 1290) {
      baseMealType = 'dinner';
      baseIsServingNow = currentMinutes >= 1155;
    } else {
      baseMealType = 'breakfast';
      baseIsTomorrow = true;
      baseTargetDay = (currentDay + 1) % 7;
    }

    const MEALS_ORDER = ['breakfast', 'lunch', 'snacks', 'dinner'];
    const baseMealIndex = MEALS_ORDER.indexOf(baseMealType);
    const targetMealIndex = (baseMealIndex + mealCycleOffset) % 4;
    const mealType = MEALS_ORDER[targetMealIndex];

    const mealLabels = {
      breakfast: 'Breakfast',
      lunch: 'Lunch',
      snacks: 'Snacks',
      dinner: 'Dinner'
    };
    const label = mealLabels[mealType];

    let isTomorrow = baseIsTomorrow;
    let targetDay = baseTargetDay;

    if (baseIsTomorrow) {
      if (targetMealIndex < baseMealIndex) {
        targetDay = (currentDay + 2) % 7;
      }
    } else {
      if (targetMealIndex < baseMealIndex) {
        isTomorrow = true;
        targetDay = (currentDay + 1) % 7;
      }
    }

    const isServingNow = mealCycleOffset === 0 ? baseIsServingNow : false;

    // Use live data from API
    let items = 'Loading menu...';
    let messName = MESS_OPTIONS.find(m => m.id === selectedMess)?.name || 'Mess';

    if (messMenuData && messMenuData.menu) {
      const dayMenu = messMenuData.menu[targetDay];
      if (dayMenu && dayMenu[mealType]) {
        items = dayMenu[mealType];
      } else {
        items = 'Menu not available';
      }
      messName = messMenuData.name || messName;
    } else if (!messMenuLoading) {
      items = 'Menu not available';
    }

    return {
      mealType,
      label,
      isTomorrow,
      isServingNow,
      items,
      timeStr: MEAL_TIME_STRINGS[mealType] || '00:00 - 00:00',
      messName,
      baseMealIndex,
      targetMealIndex
    };
  };

  const getLiveClassInfo = () => {
    if (!user || !user.timetable || user.timetable.length === 0) {
      return { status: 'no_timetable' };
    }

    const timeToMinutes = (t) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };

    const currentDay = currentTime.getDay(); // 0 (Sunday) to 6 (Saturday)
    const currentMinutes = currentTime.getHours() * 60 + currentTime.getMinutes();

    const classesWithSchedule = user.timetable.map(entry => {
      const schedule = SLOT_MAPPING[entry.slot];
      if (!schedule) return null;
      return {
        ...entry,
        day: schedule.day,
        start: schedule.start,
        end: schedule.end,
        startMinutes: timeToMinutes(schedule.start),
        endMinutes: timeToMinutes(schedule.end)
      };
    }).filter(Boolean);

    if (classesWithSchedule.length === 0) {
      return { status: 'no_timetable' };
    }

    // If Sunday (0), find the next day with classes starting from Monday (1)
    if (currentDay === 0) {
      let nextClass = null;
      let dayDiff = 1;
      for (let i = 1; i <= 6; i++) {
        const targetDay = i;
        const targetDayClasses = classesWithSchedule
          .filter(c => c.day === targetDay)
          .sort((a, b) => a.startMinutes - b.startMinutes);
        if (targetDayClasses.length > 0) {
          nextClass = targetDayClasses[0];
          dayDiff = (targetDay - currentDay + 7) % 7;
          break;
        }
      }
      return {
        status: 'subsequent_days',
        nextClass,
        dayDiff,
        nextDayName: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][(currentDay + dayDiff) % 7]
      };
    }

    // Filter today's classes (Monday=1...Saturday=6)
    const todayClasses = classesWithSchedule
      .filter(c => c.day === currentDay)
      .sort((a, b) => a.startMinutes - b.startMinutes);

    // 1. Ongoing class check
    const ongoing = todayClasses.find(c => currentMinutes >= c.startMinutes && currentMinutes < c.endMinutes);

    // 2. Upcoming class today check
    const upcomingToday = todayClasses.find(c => c.startMinutes > currentMinutes);

    if (ongoing) {
      const totalDuration = ongoing.endMinutes - ongoing.startMinutes;
      const elapsed = currentMinutes - ongoing.startMinutes;
      const progress = Math.min(100, Math.max(0, (elapsed / totalDuration) * 100));
      const remainingMinutes = ongoing.endMinutes - currentMinutes;

      // Find the next class today or in subsequent days
      let next = upcomingToday || null;
      if (!next) {
        for (let i = 1; i <= 7; i++) {
          const targetDay = (currentDay + i) % 7;
          if (targetDay === 0) continue;
          const targetDayClasses = classesWithSchedule
            .filter(c => c.day === targetDay)
            .sort((a, b) => a.startMinutes - b.startMinutes);
          if (targetDayClasses.length > 0) {
            next = targetDayClasses[0];
            break;
          }
        }
      }

      return {
        status: 'ongoing',
        currentClass: ongoing,
        nextClass: next,
        progress,
        remainingMinutes
      };
    }

    if (upcomingToday) {
      const waitMinutes = upcomingToday.startMinutes - currentMinutes;
      return {
        status: 'upcoming_today',
        nextClass: upcomingToday,
        waitMinutes
      };
    }

    // No classes left today. Look for next days
    let nextClass = null;
    let dayDiff = 1;
    for (let i = 1; i <= 7; i++) {
      const targetDay = (currentDay + i) % 7;
      if (targetDay === 0) continue;
      const targetDayClasses = classesWithSchedule
        .filter(c => c.day === targetDay)
        .sort((a, b) => a.startMinutes - b.startMinutes);
      if (targetDayClasses.length > 0) {
        nextClass = targetDayClasses[0];
        dayDiff = i;
        break;
      }
    }

    if (nextClass) {
      return {
        status: 'subsequent_days',
        nextClass,
        dayDiff,
        nextDayName: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][(currentDay + dayDiff) % 7]
      };
    }

    return { status: 'idle' };
  };

  const getTrackerStatusClass = (status) => {
    switch (status) {
      case 'ongoing': return 'ongoing';
      case 'upcoming_today': return 'upcoming';
      case 'subsequent_days': return 'holiday';
      case 'no_timetable': return 'setup';
      default: return 'holiday';
    }
  };

  const renderLiveClassTracker = () => {
    const info = getLiveClassInfo();
    const statusClass = getTrackerStatusClass(info.status);

    const renderMessTrackerSection = () => {
      const mealInfo = getUpcomingMealInfo();
      const mainDishes = filterMainDishes(mealInfo.items);
      const allDishes = (mealInfo.items && mealInfo.items !== 'Menu not available' && mealInfo.items !== 'Loading menu...')
        ? mealInfo.items.split(',').map(i => i.trim()).filter(Boolean)
        : [];
      const displayedDishes = showAllDishes && allDishes.length > 0 ? allDishes : mainDishes;
      const hasFavInMeal = allDishes.some((d) => isFavoriteDish(d));

      const currentMessObj = MESS_OPTIONS.find(m => m.id === selectedMess) || MESS_OPTIONS[0];

      const MEAL_TABS = [
        { id: 'breakfast', label: 'Breakfast', Icon: Sunrise },
        { id: 'lunch', label: 'Lunch', Icon: Utensils },
        { id: 'snacks', label: 'Snacks', Icon: Coffee },
        { id: 'dinner', label: 'Dinner', Icon: UtensilsCrossed }
      ];

      return (
        <div id="dashboard-mess-section" style={{ display: 'flex', flexDirection: 'column', gap: isMobileDevice ? '0.65rem' : '0.85rem', minWidth: 0, width: '100%' }}>
          {/* Header Row: Live Status + Hostel Selector Pill */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem', width: '100%', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', minWidth: 0, flexWrap: 'wrap' }}>
              <span style={{
                fontSize: isMobileDevice ? '0.62rem' : '0.72rem',
                fontWeight: 800,
                color: mealInfo.isServingNow ? '#10b981' : '#38bdf8',
                background: mealInfo.isServingNow ? 'rgba(16, 185, 129, 0.12)' : 'rgba(56, 189, 248, 0.12)',
                border: mealInfo.isServingNow ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(56, 189, 248, 0.3)',
                padding: '0.18rem 0.55rem',
                borderRadius: '10px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                whiteSpace: 'nowrap'
              }}>
                <StatusDot tone={mealInfo.isServingNow ? 'live' : 'upcoming'} size={6} />
                {mealInfo.isServingNow ? 'LIVE SERVING' : 'UPCOMING'}
              </span>

              <span style={{ fontSize: isMobileDevice ? '0.68rem' : '0.76rem', color: theme === 'light' ? '#475569' : '#a1a1aa', fontWeight: 600, whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <Clock size={12} strokeWidth={1.75} /> {mealInfo.timeStr} {mealInfo.isTomorrow ? '· Tomorrow' : ''}
              </span>

              {hasFavInMeal && (
                <span style={{
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  color: theme === 'light' ? '#b45309' : '#fbbf24',
                  background: theme === 'light' ? '#fef3c7' : 'rgba(245, 158, 11, 0.14)',
                  border: theme === 'light' ? '1px solid #f59e0b' : '1px solid rgba(245, 158, 11, 0.35)',
                  padding: '0.14rem 0.5rem',
                  borderRadius: '9999px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.28rem',
                  whiteSpace: 'nowrap'
                }}>
                  <Star size={10} fill="currentColor" strokeWidth={1.8} />
                  Fav on menu
                </span>
              )}
            </div>

            {/* SLEEK FLOATING MESS SELECTOR DROPDOWN MENU */}
            <div style={{ position: 'relative', flexShrink: 0 }}>
              <button
                ref={messButtonRef}
                onClick={toggleMessDropdown}
                style={{
                  background: theme === 'light' ? '#ffffff' : 'rgba(255, 255, 255, 0.05)',
                  border: theme === 'light' ? '1px solid #cbd5e1' : '1px solid rgba(255, 255, 255, 0.15)',
                  color: theme === 'light' ? '#0f172a' : '#ffffff',
                  fontSize: isMobileDevice ? '0.68rem' : '0.78rem',
                  fontWeight: 700,
                  padding: isMobileDevice ? '0.24rem 0.55rem' : '0.3rem 0.75rem',
                  borderRadius: '10px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  whiteSpace: 'nowrap',
                  transition: 'all 0.2s ease',
                  backdropFilter: 'blur(8px)',
                  boxShadow: theme === 'light' ? '0 2px 6px rgba(15, 23, 42, 0.04)' : 'none'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = 'translateY(-1px)';
                  e.currentTarget.style.background = theme === 'light' ? '#f8fafc' : 'rgba(255, 255, 255, 0.1)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.background = theme === 'light' ? '#ffffff' : 'rgba(255, 255, 255, 0.05)';
                }}
              >
                <MapPin size={12} strokeWidth={1.75} />
                <span>{currentMessObj.name}</span>
                <ChevronDown size={12} strokeWidth={2} style={{ opacity: 0.7, transform: messDropdownOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s ease' }} />
              </button>

              {/* Floating Glass Dropdown Menu */}
              {messDropdownOpen && createPortal(
                <div
                  ref={messDropdownRef}
                  className="base-nav-menu-popover"
                  style={{
                    position: 'fixed',
                    top: `${dropdownCoords.top}px`,
                    left: `${dropdownCoords.left}px`,
                    width: '210px',
                    maxHeight: '340px',
                    overflowY: 'auto',
                    background: theme === 'light' ? '#ffffff' : '#121215',
                    border: theme === 'light' ? '1px solid #e2e8f0' : '1px solid rgba(255, 255, 255, 0.18)',
                    borderRadius: '14px',
                    padding: '0.45rem',
                    boxShadow: theme === 'light' ? '0 12px 32px rgba(15, 23, 42, 0.12)' : '0 16px 40px rgba(0, 0, 0, 0.95)',
                    backdropFilter: 'blur(20px)',
                    zIndex: 9999999,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.2rem',
                    animation: 'fadeIn 0.15s ease-out'
                  }}
                >
                  {/* Boys Hostels Section */}
                  <div style={{ fontSize: '0.62rem', fontWeight: 800, color: theme === 'light' ? '#0284c7' : '#a1a1aa', letterSpacing: '0.08em', padding: '0.3rem 0.5rem 0.15rem 0.5rem', textTransform: 'uppercase' }}>
                    Boys Hostels
                  </div>
                  {MESS_OPTIONS.filter(m => m.group === 'boys').map(m => {
                    const isSelected = m.id === selectedMess;
                    return (
                      <button
                        key={m.id}
                        onClick={() => selectMess(m.id)}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          padding: '0.38rem 0.65rem',
                          fontSize: '0.78rem',
                          fontWeight: isSelected ? 700 : 500,
                          color: isSelected ? (theme === 'light' ? '#0f172a' : '#ffffff') : (theme === 'light' ? '#334155' : '#e2e8f0'),
                          background: isSelected ? (theme === 'light' ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.12)') : 'transparent',
                          border: 'none',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          transition: 'all 0.15s ease'
                        }}
                        onMouseEnter={(e) => {
                          if (!isSelected) {
                            e.currentTarget.style.background = theme === 'light' ? '#f1f5f9' : 'rgba(255, 255, 255, 0.06)';
                            e.currentTarget.style.color = theme === 'light' ? '#0f172a' : '#ffffff';
                          }
                        }}
                        onMouseLeave={(e) => {
                          if (!isSelected) {
                            e.currentTarget.style.background = 'transparent';
                            e.currentTarget.style.color = theme === 'light' ? '#334155' : '#e2e8f0';
                          }
                        }}
                      >
                        <span>{m.name}</span>
                        {isSelected && <Check size={13} strokeWidth={2.2} />}
                      </button>
                    );
                  })}

                  <div style={{ height: '1px', background: theme === 'light' ? '#e2e8f0' : 'rgba(255, 255, 255, 0.08)', margin: '0.25rem 0' }} />

                  {/* Girls Hostels Section */}
                  <div style={{ fontSize: '0.62rem', fontWeight: 800, color: theme === 'light' ? '#0284c7' : '#a1a1aa', letterSpacing: '0.08em', padding: '0.3rem 0.5rem 0.15rem 0.5rem', textTransform: 'uppercase' }}>
                    Girls Hostels
                  </div>
                  {MESS_OPTIONS.filter(m => m.group === 'girls').map(m => {
                    const isSelected = m.id === selectedMess;
                    return (
                      <button
                        key={m.id}
                        onClick={() => selectMess(m.id)}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          padding: '0.38rem 0.65rem',
                          fontSize: '0.78rem',
                          fontWeight: isSelected ? 700 : 500,
                          color: isSelected ? (theme === 'light' ? '#0f172a' : '#ffffff') : (theme === 'light' ? '#334155' : '#e2e8f0'),
                          background: isSelected ? (theme === 'light' ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.12)') : 'transparent',
                          border: 'none',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          transition: 'all 0.15s ease'
                        }}
                        onMouseEnter={(e) => {
                          if (!isSelected) {
                            e.currentTarget.style.background = theme === 'light' ? '#f1f5f9' : 'rgba(255, 255, 255, 0.06)';
                            e.currentTarget.style.color = theme === 'light' ? '#0f172a' : '#ffffff';
                          }
                        }}
                        onMouseLeave={(e) => {
                          if (!isSelected) {
                            e.currentTarget.style.background = 'transparent';
                            e.currentTarget.style.color = theme === 'light' ? '#334155' : '#e2e8f0';
                          }
                        }}
                      >
                        <span>{m.name}</span>
                        {isSelected && <Check size={13} strokeWidth={2.2} />}
                      </button>
                    );
                  })}
                </div>,
                document.body
              )}
            </div>
          </div>

          {/* Sleek Segmented 4-Meal Tab Bar */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: isMobileDevice ? '0.2rem' : '0.35rem',
            background: theme === 'light' ? '#f1f5f9' : 'rgba(255, 255, 255, 0.03)',
            padding: '0.25rem',
            borderRadius: '12px',
            border: theme === 'light' ? '1px solid #e2e8f0' : '1px solid rgba(255, 255, 255, 0.08)',
            backdropFilter: 'blur(12px)'
          }}>
            {MEAL_TABS.map((tab, idx) => {
              const isActive = idx === mealInfo.targetMealIndex;
              const TabIcon = tab.Icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    const offset = (idx - mealInfo.baseMealIndex + 4) % 4;
                    setMealCycleOffset(offset);
                  }}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    overflow: 'hidden',
                    padding: isMobileDevice ? '0.26rem 0.14rem' : '0.35rem 0.4rem',
                    fontSize: isMobileDevice ? '0.64rem' : '0.76rem',
                    fontWeight: isActive ? 800 : 600,
                    borderRadius: '8px',
                    border: isActive 
                      ? (theme === 'light' ? '1px solid #cbd5e1' : '1px solid rgba(255, 255, 255, 0.25)') 
                      : '1px solid transparent',
                    background: isActive
                      ? (theme === 'light' ? '#ffffff' : 'rgba(255, 255, 255, 0.12)')
                      : 'transparent',
                    color: isActive 
                      ? (theme === 'light' ? '#0f172a' : '#ffffff') 
                      : (theme === 'light' ? '#64748b' : '#94a3b8'),
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.25rem',
                    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                    boxShadow: isActive 
                      ? (theme === 'light' ? '0 2px 8px rgba(15, 23, 42, 0.08)' : '0 4px 12px rgba(0, 0, 0, 0.3)') 
                      : 'none',
                    whiteSpace: 'nowrap'
                  }}
                  onMouseEnter={(e) => {
                    if (!isActive) e.currentTarget.style.color = theme === 'light' ? '#0f172a' : '#ffffff';
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive) e.currentTarget.style.color = theme === 'light' ? '#64748b' : '#94a3b8';
                  }}
                >
                  <TabIcon size={isMobileDevice ? 11 : 13} strokeWidth={1.85} style={{ flexShrink: 0 }} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Dish Showcase Cards */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            {messMenuLoading && !messMenuData ? (
              <span style={{ fontSize: isMobileDevice ? '0.75rem' : '0.85rem', color: theme === 'light' ? '#64748b' : '#94a3b8', fontStyle: 'italic' }}>Fetching live menu...</span>
            ) : displayedDishes.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: isMobileDevice ? '0.3rem' : '0.45rem' }}>
                {displayedDishes.map((dish, i) => {
                  const isMainHighlight = i === 0;
                  const starred = isFavoriteDish(dish);

                  return (
                    <button
                      type="button"
                      key={i}
                      onClick={() => toggleFavoriteDish(dish)}
                      title={starred ? 'Click to unstar favorite dish' : 'Click to star as favorite dish'}
                      aria-pressed={starred}
                      style={{
                        fontSize: isMobileDevice ? '0.72rem' : '0.82rem',
                        fontWeight: isMainHighlight || starred ? 700 : 500,
                        padding: isMainHighlight
                          ? (isMobileDevice ? '0.38rem 0.7rem' : '0.45rem 0.88rem')
                          : (isMobileDevice ? '0.3rem 0.6rem' : '0.38rem 0.75rem'),
                        borderRadius: '10px',
                        background: starred
                          ? (theme === 'light' ? '#fefce8' : 'rgba(245, 158, 11, 0.12)')
                          : isMainHighlight
                            ? (theme === 'light' ? '#ffffff' : 'rgba(255, 255, 255, 0.08)')
                            : (theme === 'light' ? '#f8fafc' : 'rgba(255, 255, 255, 0.03)'),
                        border: starred
                          ? (theme === 'light' ? '1px solid #f59e0b' : '1px solid rgba(245, 158, 11, 0.45)')
                          : isMainHighlight
                            ? (theme === 'light' ? '1px solid #cbd5e1' : '1px solid rgba(255, 255, 255, 0.22)')
                            : (theme === 'light' ? '1px solid #e2e8f0' : '1px solid rgba(255, 255, 255, 0.06)'),
                        color: starred
                          ? (theme === 'light' ? '#92400e' : '#fde68a')
                          : isMainHighlight
                            ? (theme === 'light' ? '#0f172a' : '#ffffff')
                            : (theme === 'light' ? '#334155' : '#cbd5e1'),
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.36rem',
                        cursor: 'pointer',
                        backdropFilter: 'blur(8px)',
                        transition: 'all 0.2s ease-out',
                        boxShadow: isMainHighlight && theme === 'light' ? '0 2px 6px rgba(15, 23, 42, 0.04)' : 'none'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.transform = 'translateY(-2px)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.transform = 'translateY(0)';
                      }}
                    >
                      {starred ? (
                        <Star size={11} fill="currentColor" strokeWidth={1.8} style={{ flexShrink: 0 }} />
                      ) : isMainHighlight ? (
                        <StatusDot tone="live" size={6} />
                      ) : (
                        <Star size={11} strokeWidth={1.6} style={{ opacity: 0.35, flexShrink: 0 }} />
                      )}
                      <span>{dish.length > 34 ? dish.substring(0, 32) + '…' : dish}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <span style={{ fontSize: isMobileDevice ? '0.75rem' : '0.85rem', color: theme === 'light' ? '#64748b' : '#94a3b8' }}>Menu details not available</span>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.15rem' }}>
              {allDishes.length > mainDishes.length && (
                <button
                  type="button"
                  onClick={() => setShowAllDishes(v => !v)}
                  style={{
                    background: 'transparent',
                    border: '1px solid hsla(var(--border-glass))',
                    color: 'hsl(var(--text-secondary))',
                    borderRadius: '9999px',
                    padding: '0.2rem 0.65rem',
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  {showAllDishes ? 'Show highlights only' : `Show all (${allDishes.length})`}
                </button>
              )}
              {messMenuData?.menu && (
                <button
                  type="button"
                  onClick={() => setShowFullMenuModal(true)}
                  style={{
                    background: 'hsla(var(--text-primary) / 0.06)',
                    border: '1px solid hsla(var(--border-glass))',
                    color: 'hsl(var(--text-primary))',
                    borderRadius: '9999px',
                    padding: '0.2rem 0.65rem',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem'
                  }}
                >
                  <Calendar size={11} strokeWidth={1.75} /> Full 7-Day Menu
                </button>
              )}
            </div>
          </div>
        </div>
      );
    };

    const renderClassTrackerSection = () => {
      if (info.status === 'no_timetable') {
        if (isDemoView) {
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: isMobileDevice ? '0.4rem' : '0.8rem', animation: 'fadeIn 0.5s ease-out' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: isMobileDevice ? '0.6rem' : '0.75rem', fontWeight: 800, color: 'hsl(var(--primary))', background: 'hsla(var(--primary) / 0.1)', padding: isMobileDevice ? '0.12rem 0.45rem' : '0.2rem 0.6rem', borderRadius: '10px', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <StatusDot tone="ended" size={6} /> IN CLASS (DEMO)
                </span>
                <button className="tracker-manage-btn" onClick={() => onNavigate('timetable')} style={{ fontSize: isMobileDevice ? '0.6rem' : '0.75rem', padding: isMobileDevice ? '0.15rem 0.4rem' : '0.2rem 0.6rem', background: 'hsla(var(--primary) / 0.15)', border: '1px solid hsla(var(--primary) / 0.3)', color: 'hsl(var(--primary))' }}>Set Up Now</button>
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', marginBottom: '0.15rem' }}>
                  <span style={{ fontSize: isMobileDevice ? '0.6rem' : '0.75rem', fontWeight: 800, color: 'hsl(var(--primary))', background: 'hsla(var(--primary) / 0.1)', padding: isMobileDevice ? '0.08rem 0.3rem' : '0.15rem 0.45rem', borderRadius: '4px' }}>Slot A1</span>
                  <span style={{ fontSize: isMobileDevice ? '0.65rem' : '0.8rem', color: 'hsl(var(--text-muted))' }}>· Theory (Demo)</span>
                </div>
                <h2 style={{ margin: '0.1rem 0', fontSize: isMobileDevice ? '1.15rem' : '1.45rem', fontWeight: 800, fontFamily: 'var(--font-heading)' }}>CSE2002 (DSA)</h2>
                <span style={{ fontSize: isMobileDevice ? '0.7rem' : '0.85rem', color: 'hsl(var(--text-muted))', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}><MapPin size={12} strokeWidth={1.75} /> LHC-102 (First Floor)</span>
              </div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: isMobileDevice ? '0.7rem' : '0.85rem', marginBottom: '0.1rem' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}><Clock size={12} strokeWidth={1.75} /> 09:00 - 09:50</span>
                  <span style={{ fontWeight: 600, color: 'hsl(var(--primary))' }}>12m left</span>
                </div>
                <div style={{ height: isMobileDevice ? '5px' : '7px', background: 'rgba(255,255,255,0.08)', borderRadius: '3px', overflow: 'hidden' }}>
                  <div style={{ width: '76%', height: '100%', background: 'hsl(var(--text-primary))', borderRadius: '3px' }}></div>
                </div>
              </div>
            </div>
          );
        }
        
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: isMobileDevice ? '0.5rem' : '0.85rem', justifyContent: 'center', animation: 'fadeIn 0.5s ease-out' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: isMobileDevice ? '0.5rem' : '0.75rem' }}>
              <Calendar size={isMobileDevice ? 20 : 24} strokeWidth={1.75} />
              <h3 style={{ margin: 0, fontSize: isMobileDevice ? '0.9rem' : '1.15rem', fontWeight: 700 }}>Track Your Classes Live</h3>
            </div>
            <p style={{ margin: 0, fontSize: isMobileDevice ? '0.72rem' : '0.85rem', color: 'hsl(var(--text-muted))', lineHeight: 1.3 }}>
              Paste your VTOP timetable text to see live class alerts here.
            </p>
            <button className="btn-primary" onClick={() => onNavigate('timetable')} style={{ width: 'fit-content', padding: isMobileDevice ? '0.3rem 0.7rem' : '0.45rem 0.95rem', fontSize: isMobileDevice ? '0.7rem' : '0.85rem' }}>
              Set Up Timetable
            </button>
          </div>
        );
      }

      if (info.status === 'ongoing') {
        const classTypeLabel = info.currentClass.type === 'LT' ? 'Lecture' 
          : info.currentClass.type === 'LTP' ? 'Theory + Tut + Prac'
          : info.currentClass.type === 'LP' ? 'Lab' : 'Tutorial';
        
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: isMobileDevice ? '0.4rem' : '0.8rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: isMobileDevice ? '0.6rem' : '0.75rem', fontWeight: 800, color: '#ef4444', background: 'rgba(239,68,68,0.1)', padding: isMobileDevice ? '0.12rem 0.45rem' : '0.2rem 0.6rem', borderRadius: '10px', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}><StatusDot tone="ended" size={6} /> IN CLASS</span>
              <button className="tracker-manage-btn" onClick={() => onNavigate('timetable')} style={{ fontSize: isMobileDevice ? '0.6rem' : '0.75rem', padding: isMobileDevice ? '0.15rem 0.4rem' : '0.2rem 0.6rem' }}>Manage</button>
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', marginBottom: '0.15rem' }}>
                <span style={{ fontSize: isMobileDevice ? '0.6rem' : '0.75rem', fontWeight: 800, color: 'hsl(var(--primary))', background: 'hsla(var(--primary) / 0.1)', padding: isMobileDevice ? '0.08rem 0.3rem' : '0.15rem 0.45rem', borderRadius: '4px' }}>Slot {info.currentClass.slot}</span>
                <span style={{ fontSize: isMobileDevice ? '0.65rem' : '0.8rem', color: 'hsl(var(--text-muted))' }}>· {classTypeLabel}</span>
              </div>
              <h2 style={{ margin: '0.1rem 0', fontSize: isMobileDevice ? '1.15rem' : '1.45rem', fontWeight: 800, fontFamily: 'var(--font-heading)' }}>{info.currentClass.courseCode}</h2>
              <span style={{ fontSize: isMobileDevice ? '0.7rem' : '0.85rem', color: 'hsl(var(--text-muted))', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}><MapPin size={12} strokeWidth={1.75} /> {info.currentClass.room}</span>
            </div>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: isMobileDevice ? '0.7rem' : '0.85rem', marginBottom: '0.1rem' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}><Clock size={12} strokeWidth={1.75} /> {info.currentClass.start} - {info.currentClass.end}</span>
                <span style={{ fontWeight: 600 }}>{info.remainingMinutes}m left</span>
              </div>
              <div style={{ height: isMobileDevice ? '5px' : '7px', background: 'rgba(255,255,255,0.08)', borderRadius: '3px', overflow: 'hidden' }}>
                <div style={{ width: `${info.progress}%`, height: '100%', background: 'hsl(var(--text-primary))', borderRadius: '3px' }}></div>
              </div>
            </div>
            {info.nextClass && (
              <div style={{ fontSize: isMobileDevice ? '0.6rem' : '0.75rem', color: 'hsl(var(--text-muted))', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: isMobileDevice ? '0.3rem' : '0.5rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                NEXT: <strong>{info.nextClass.courseCode}</strong> at {info.nextClass.start} in {info.nextClass.room}
              </div>
            )}
          </div>
        );
      }

      if (info.status === 'upcoming_today') {
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: isMobileDevice ? '0.4rem' : '0.8rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: isMobileDevice ? '0.6rem' : '0.75rem', fontWeight: 800, color: 'hsl(var(--secondary))', background: 'hsla(var(--secondary) / 0.1)', padding: isMobileDevice ? '0.12rem 0.45rem' : '0.2rem 0.6rem', borderRadius: '10px', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}><StatusDot tone="warning" size={6} /> UPCOMING</span>
              <button className="tracker-manage-btn" onClick={() => onNavigate('timetable')} style={{ fontSize: isMobileDevice ? '0.6rem' : '0.75rem', padding: isMobileDevice ? '0.15rem 0.4rem' : '0.2rem 0.6rem' }}>Manage</button>
            </div>
            <div>
              <h2 style={{ margin: '0.1rem 0', fontSize: isMobileDevice ? '1.15rem' : '1.45rem', fontWeight: 800, fontFamily: 'var(--font-heading)' }}>{info.nextClass.courseCode}</h2>
              <span style={{ fontSize: isMobileDevice ? '0.7rem' : '0.85rem', color: 'hsl(var(--text-muted))', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}><MapPin size={12} strokeWidth={1.75} /> {info.nextClass.room} · Slot {info.nextClass.slot}</span>
            </div>
            <div style={{ fontSize: isMobileDevice ? '0.8rem' : '0.95rem' }}>
              <span style={{ fontWeight: 700, color: 'hsl(var(--secondary))' }}>Starts in {info.waitMinutes} mins</span>
              <span style={{ fontSize: isMobileDevice ? '0.65rem' : '0.8rem', color: 'hsl(var(--text-muted))', marginLeft: '0.3rem' }}>at {info.nextClass.start}</span>
            </div>
          </div>
        );
      }

      if (info.status === 'subsequent_days') {
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: isMobileDevice ? '0.6rem' : '0.75rem', fontWeight: 800, color: '#10b981', background: 'rgba(16,185,129,0.1)', padding: isMobileDevice ? '0.12rem 0.45rem' : '0.2rem 0.6rem', borderRadius: '10px', width: 'fit-content', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}><StatusDot tone="live" size={6} /> DONE FOR TODAY</span>
              <div style={{ display: 'flex', gap: '0.35rem' }}>
                <button className="tracker-manage-btn" onClick={() => onNavigate('toolkit')} style={{ fontSize: isMobileDevice ? '0.6rem' : '0.72rem', padding: isMobileDevice ? '0.15rem 0.4rem' : '0.2rem 0.55rem' }}>75% Tracker</button>
                <button className="tracker-manage-btn" onClick={() => onNavigate('timetable')} style={{ fontSize: isMobileDevice ? '0.6rem' : '0.72rem', padding: isMobileDevice ? '0.15rem 0.4rem' : '0.2rem 0.55rem' }}>Manage</button>
              </div>
            </div>
            <p style={{ margin: 0, fontSize: isMobileDevice ? '0.72rem' : '0.88rem', color: 'hsl(var(--text-muted))', lineHeight: 1.3 }}>
              Next: <strong>{info.nextClass.courseCode}</strong> on <strong>{info.nextDayName}</strong> at {info.nextClass.start} in {info.nextClass.room}
            </p>
          </div>
        );
      }

      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: isMobileDevice ? '0.9rem' : '1.1rem', fontWeight: 700 }}>No classes scheduled</h3>
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              <button className="tracker-manage-btn" onClick={() => onNavigate('toolkit')} style={{ fontSize: isMobileDevice ? '0.6rem' : '0.72rem', padding: isMobileDevice ? '0.15rem 0.4rem' : '0.2rem 0.55rem' }}>75% Tracker</button>
              <button className="tracker-manage-btn" onClick={() => onNavigate('timetable')} style={{ fontSize: isMobileDevice ? '0.6rem' : '0.72rem', padding: isMobileDevice ? '0.15rem 0.4rem' : '0.2rem 0.55rem' }}>Manage</button>
            </div>
          </div>
          <p style={{ margin: 0, fontSize: isMobileDevice ? '0.7rem' : '0.85rem', color: 'hsl(var(--text-muted))' }}>Enjoy your day!</p>
        </div>
      );
    };

    // Desktop: side-by-side | Mobile: tabs
    if (!isMobileDevice) {
      return (
        <div className={`bento-item span-2 live-tracker-item live-tracker-panel ${statusClass}`} style={{ overflow: 'visible', padding: '0.95rem 1.2rem', display: 'flex', flexDirection: 'column', justifyContent: 'flex-start' }}>
          <div style={{ display: 'flex', gap: '1.25rem', width: '100%', alignItems: 'flex-start' }}>
            {/* Left: Class Alert */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-start' }}>
              {renderClassTrackerSection()}
            </div>
            {/* Divider */}
            <div style={{ width: '1px', background: 'rgba(255,255,255,0.08)', alignSelf: 'stretch' }} />
            {/* Right: Mess Menu */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-start' }}>
              {renderMessTrackerSection()}
            </div>
          </div>
        </div>
      );
    }

    // Mobile: stack both vertically
    return (
      <div className={`bento-item span-2 live-tracker-item live-tracker-panel ${statusClass}`} style={{ padding: '1rem', overflow: 'visible' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', width: '100%' }}>
          {/* Top: Mess Menu */}
          <div>
            {renderMessTrackerSection()}
          </div>
          {/* Divider */}
          <div style={{ height: '1px', background: 'rgba(255,255,255,0.08)', width: '100%' }} />
          {/* Bottom: Class Alert */}
          <div>
            {renderClassTrackerSection()}
          </div>
        </div>
      </div>
    );
  };

  const renderProfileStatsWidget = () => {
    const hours = new Date().getHours();
    let greeting = 'Good Evening';
    if (hours < 12) greeting = 'Good Morning';
    else if (hours < 18) greeting = 'Good Afternoon';

    const coursesCount = user && user.courses ? user.courses.length : 0;
    
    return (
      <div className="profile-stats-widget" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-start', gap: '0.65rem' }}>
        <div>
          {/* User Header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
            <div style={{ 
              width: '40px', 
              height: '40px', 
              borderRadius: '50%', 
              background: theme === 'light' ? '#e8eaed' : '#2a2a2a',
              border: theme === 'light' ? '1px solid #d1d5db' : '1px solid #383838',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.2rem',
              fontWeight: 'bold',
              color: theme === 'light' ? '#111315' : '#ececec',
              boxShadow: 'none',
              flexShrink: 0
            }}>
              {user && user.name ? user.name.charAt(0).toUpperCase() : 'U'}
            </div>
            <div style={{ overflow: 'hidden' }}>
              <div style={{ fontSize: '0.75rem', color: 'hsl(var(--text-muted))', fontWeight: 500 }}>{greeting},</div>
              <h4 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: 'hsl(var(--text-primary))', fontFamily: 'var(--font-heading)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user && !user.isGuest && user.name ? user.name.split(' ')[0] : 'VITian'}
              </h4>
              {user && user.isVitBhopal && (
                <div style={{ fontSize: '0.68rem', color: 'hsl(var(--text-muted))', fontFamily: 'var(--font-mono)', marginTop: '0.1rem', fontWeight: 600 }}>
                  {getRegNumber()}
                </div>
              )}
            </div>
          </div>

          {/* 2-COLUMN SHORTCUT GRID + ACADEMIC TOOLKIT CTA */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            {/* Faculty Cabins */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => onNavigate('faculty')}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigate('faculty'); } }}
              style={{
                padding: '0.55rem 0.65rem',
                borderRadius: '12px',
                background: theme === 'light' ? 'rgba(15, 23, 42, 0.04)' : 'rgba(255, 255, 255, 0.03)',
                border: theme === 'light' ? '1px solid rgba(15, 23, 42, 0.1)' : '1px solid rgba(255, 255, 255, 0.09)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                transition: 'all 0.2s ease'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'translateY(-1px)';
                e.currentTarget.style.borderColor = theme === 'light' ? '#0f172a' : 'rgba(255, 255, 255, 0.24)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.borderColor = theme === 'light' ? 'rgba(15, 23, 42, 0.1)' : 'rgba(255, 255, 255, 0.09)';
              }}
            >
              <div style={{
                width: '28px',
                height: '28px',
                borderRadius: '8px',
                background: theme === 'light' ? 'rgba(71, 85, 105, 0.1)' : 'rgba(148, 163, 184, 0.12)',
                border: theme === 'light' ? '1px solid rgba(71, 85, 105, 0.2)' : '1px solid rgba(148, 163, 184, 0.22)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: theme === 'light' ? '#334155' : '#cbd5e1',
                flexShrink: 0
              }}>
                <Building2 size={14} strokeWidth={1.85} />
              </div>
              <div style={{ overflow: 'hidden' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 800, color: theme === 'light' ? '#0f172a' : '#f8fafc', lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Faculty Cabins</div>
                <div style={{ fontSize: '0.62rem', color: theme === 'light' ? '#64748b' : '#94a3b8', marginTop: '0.05rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>494 Cabins</div>
              </div>
            </div>

            {/* PYQ Question Papers */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => onNavigate('community')}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigate('community'); } }}
              style={{
                padding: '0.55rem 0.65rem',
                borderRadius: '12px',
                background: theme === 'light' ? 'rgba(15, 23, 42, 0.04)' : 'rgba(255, 255, 255, 0.03)',
                border: theme === 'light' ? '1px solid rgba(15, 23, 42, 0.1)' : '1px solid rgba(255, 255, 255, 0.09)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                transition: 'all 0.2s ease'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'translateY(-1px)';
                e.currentTarget.style.borderColor = theme === 'light' ? '#0f172a' : 'rgba(255, 255, 255, 0.24)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.borderColor = theme === 'light' ? 'rgba(15, 23, 42, 0.1)' : 'rgba(255, 255, 255, 0.09)';
              }}
            >
              <div style={{
                width: '28px',
                height: '28px',
                borderRadius: '8px',
                background: theme === 'light' ? 'rgba(15, 23, 42, 0.06)' : '#252525',
                border: theme === 'light' ? '1px solid #d1d5db' : '1px solid #333333',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: theme === 'light' ? '#374151' : '#d4d4d4',
                flexShrink: 0
              }}>
                <BookOpen size={14} strokeWidth={1.85} />
              </div>
              <div style={{ overflow: 'hidden' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 800, color: theme === 'light' ? '#0f172a' : '#f8fafc', lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>PYQ Papers</div>
                <div style={{ fontSize: '0.62rem', color: theme === 'light' ? '#64748b' : '#94a3b8', marginTop: '0.05rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>CAT &amp; FAT</div>
              </div>
            </div>
          </div>

          <div
            role="button"
            tabIndex={0}
            onClick={() => onNavigate('toolkit')}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigate('toolkit'); } }}
            style={{
              padding: '0.55rem 0.7rem',
              borderRadius: '12px',
              background: theme === 'light' ? 'rgba(15, 23, 42, 0.04)' : 'rgba(255, 255, 255, 0.03)',
              border: theme === 'light' ? '1px solid rgba(15, 23, 42, 0.1)' : '1px solid rgba(255, 255, 255, 0.09)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
              transition: 'border-color 0.2s ease'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
              <div style={{
                width: '28px',
                height: '28px',
                borderRadius: '8px',
                background: theme === 'light' ? 'rgba(16, 185, 129, 0.12)' : 'rgba(16, 185, 129, 0.15)',
                border: theme === 'light' ? '1px solid rgba(16, 185, 129, 0.28)' : '1px solid rgba(16, 185, 129, 0.3)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: theme === 'light' ? '#047857' : '#34d399',
                flexShrink: 0
              }}>
                <BarChart3 size={14} strokeWidth={1.85} />
              </div>
              <div style={{ overflow: 'hidden' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 800, color: theme === 'light' ? '#0f172a' : '#f8fafc', lineHeight: 1.1 }}>Attendance &amp; CGPA</div>
                <div style={{ fontSize: '0.62rem', color: theme === 'light' ? '#475569' : '#94a3b8', marginTop: '0.05rem' }}>75% safety margin &amp; semester GPA</div>
              </div>
            </div>
            <ArrowRight size={14} strokeWidth={1.75} style={{ color: 'hsl(var(--text-muted))', flexShrink: 0 }} />
          </div>
        </div>
      </div>
    );
  };

  useEffect(() => {
    let rafId = null;
    const checkMobile = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const isTouch = window.matchMedia('(pointer: coarse)').matches;
        const isLandscapeMobile = window.innerHeight <= 480;
        const nextState = window.innerWidth <= 768 || isLandscapeMobile || (isTouch && window.innerWidth <= 1024);
        setIsMobileDevice(prev => (prev !== nextState ? nextState : prev));
      });
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', checkMobile);
    };
  }, []);

  const inProgressSkills = stats.inProgressSkillsList || [];
  const activeOpportunities = opportunities ? opportunities.slice(0, 3) : [];

  // Helper to extract registration number
  const getRegNumber = () => {
    if (!user) return '';
    if (user.registrationNumber) return user.registrationNumber;
    if (!user.isVitBhopal || !user.email) return '';
    const parts = user.email.split('@')[0].split('.');
    if (parts.length >= 2) {
      return parts[1].toUpperCase();
    }
    return '';
  };

  const handleTogglePin = async (event, e) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/events/${event.id}/pin`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ pinned: !event.pinned })
      });
      if (res.ok) {
        fetchEvents();
      } else {
        const data = await res.json();
        showToast(data.error || 'Failed to toggle pin status.', 'error');
      }
    } catch {
      showToast('Network error toggling pin status.', 'error');
    }
  };

  const recommendedEvents = useMemo(() => {
    if (!events) return [];
    
    // Filter out ended events
    const upcomingEvents = events.filter(e => {
      const status = getEventStatus(e);
      if (status === 'ended') return false;

      if (!e.eventStartDateTime && !e.eventEndDateTime && e.date) {
        const eventDate = new Date(e.date);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (eventDate < today) return false;
      }
      return true;
    });

    const studentProgram = (user?.program || '').toLowerCase();
    const studentCourses = (user?.courses || []).map(c => c.toLowerCase());

    const scored = upcomingEvents.map(event => {
      let score = 0;
      
      // Admin pinned events get highest priority
      if (event.pinned) {
        score += 10000;
      }

      // Personalization boosts
      if (user && event.createdBy === user.email) {
        score += 400;
      }

      if (user && user.clubId && event.clubId === user.clubId) {
        score += 500;
      }

      const category = (event.category || '').toLowerCase();
      const tags = (event.tags || []).map(t => t.toLowerCase());

      const hasCseAiDs = studentProgram.includes('cse') || 
                        studentProgram.includes('ai') || 
                        studentProgram.includes('data science') || 
                        studentProgram.includes('computational');

      const hasDsaDbms = studentCourses.some(c => c.includes('dsa') || c.includes('dbms') || c.includes('data structures') || c.includes('database'));

      if (hasCseAiDs || hasDsaDbms) {
        if (category === 'tech') {
          score += 300;
        } else if (category === 'robotics') {
          score += 200;
        }
      }

      studentCourses.forEach(course => {
        tags.forEach(tag => {
          if (course.includes(tag) || tag.includes(course)) {
            score += 50;
          }
        });
        if (course.includes(category) || category.includes(course)) {
          score += 50;
        }
      });

      // Popularity (impressions) acts as a secondary tie-breaker
      score += (event.impressions || 0) * 2;

      return { event, score };
    });

    scored.sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return new Date(a.event.date) - new Date(b.event.date);
    });

    return scored.map(s => s.event);
  }, [events, user]);

  return (
    <div style={{ position: 'relative', width: '100%', minHeight: '100%', overflowX: 'clip' }}>
      <div style={{ position: 'relative', zIndex: 1 }}>
        <div className="section-header">
          <h1 className="section-title">Welcome Back, {user && !user.isGuest && user.name ? user.name : 'VITian'}</h1>
          <p
            className="section-subtitle"
            style={{ margin: '0.35rem 0 0 0' }}
          >
            Live classes, hostel mess, campus events, and academic tools.
          </p>
        </div>

        <FrozenPromptBar
          value={quickPrompt}
          onChange={setQuickPrompt}
          shimmerKey={shimmerKey}
          showReplay
          placeholder="Ask anything: CSE2003, cabin AB1, mess, attendance, timetable, upload paper..."
          chipLabel={livePromptIntent.label}
          suggestions={promptSuggestions}
          onSelectSuggestion={(item) => item?.run?.()}
          onChipClick={() =>
            setPromptMode((m) => (m === 'auto' ? 'pyq' : m === 'pyq' ? 'faculty' : m === 'faculty' ? 'search' : 'auto'))
          }
          onClearChip={() => setPromptMode('auto')}
          onPlusClick={() => {
            const samples = ['CSE2003', 'cabin AB1', 'mess menu', 'attendance', 'timetable'];
            const next = samples[shimmerKey % samples.length];
            setQuickPrompt(next);
            setShimmerKey((k) => k + 1);
          }}
          onUploadClick={() => {
            try {
              sessionStorage.setItem('vitlife_open_pyq_upload', '1');
            } catch {
              /* ignore storage error */
            }
            onNavigate('community');
          }}
          onSubmit={(q) => executePromptAction(resolvePromptIntent(q, promptMode))}
          ariaLabel="Smart campus prompt, PYQ search, and navigation bar"
        />

      {user && (
        <div className="bento-grid">
          {/* Live class tracker takes 2 columns in the bento grid */}
          {renderLiveClassTracker()}
          
          {/* Profile Welcome Stats card takes 1 column */}
          <div className="bento-item profile-stats-item">
            {renderProfileStatsWidget()}
          </div>
          
          {/* Upcoming Events Bento Item takes 2 columns in the second row */}
          <div className="bento-item span-2 upcoming-events-item" style={{ display: 'flex', flexDirection: 'column', minHeight: '260px', padding: '1.5rem 1.75rem', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <div style={{ fontSize: '0.75rem', color: 'hsl(var(--text-muted))', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.08em', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <StatusDot tone="live" size={6} />
                  UPCOMING &amp; RECOMMENDED EVENTS
                </div>
                <h3 style={{ margin: '0.2rem 0 0 0', fontSize: '1.35rem', fontFamily: 'var(--font-heading)', fontWeight: 800, color: theme === 'light' ? '#0f172a' : '#f8fafc' }}>Events For You</h3>
              </div>
              <button className="btn-secondary" onClick={() => onNavigate('campus')} style={{ padding: '0.45rem 0.95rem', fontSize: '0.8rem', borderRadius: '10px', fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                View All Events <ArrowRight size={13} strokeWidth={2} />
              </button>
            </div>

            {isAdmin && (
              <div className="glass-panel" style={{ marginBottom: '1rem', padding: '0.75rem 1rem', background: eventsLocked ? 'rgba(239, 68, 68, 0.08)' : 'rgba(16, 185, 129, 0.08)', border: eventsLocked ? '1px solid rgba(239, 68, 68, 0.3)' : '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
                <span style={{ fontSize: '0.8rem', color: 'hsl(var(--text-primary))', fontWeight: '600', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  {eventsLocked ? <Lock size={14} strokeWidth={1.75} /> : <Unlock size={14} strokeWidth={1.75} />}
                  {eventsLocked ? 'Events Section is Locked (Students see a placeholder)' : 'Events Section is Unlocked (Students see active events)'}
                </span>
                <button
                  onClick={onToggleEventsLock}
                  className="paper-btn"
                  style={{
                    width: 'auto',
                    margin: 0,
                    padding: '0.35rem 0.75rem',
                    fontSize: '0.75rem',
                    background: eventsLocked ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                    border: eventsLocked ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)',
                    color: eventsLocked ? '#10b981' : '#ef4444',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontWeight: '600'
                  }}
                >
                  {eventsLocked ? 'Unlock Section' : 'Lock Section'}
                </button>
              </div>
            )}

            {(() => {
              if (eventsLocked && !isAdmin) {
                return (
                  <div style={{ display: 'flex', flexGrow: 1, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'hsl(var(--text-muted))', minHeight: '190px', background: theme === 'light' ? 'rgba(15, 23, 42, 0.03)' : 'rgba(255, 255, 255, 0.02)', border: theme === 'light' ? '1px dashed rgba(15, 23, 42, 0.15)' : '1px dashed rgba(255, 255, 255, 0.1)', borderRadius: '16px', padding: '1.75rem 1.5rem', textAlign: 'center' }}>
                    <div style={{ marginBottom: '0.75rem', opacity: 0.75 }}><Lock size={34} strokeWidth={1.5} /></div>
                    <h4 style={{ margin: '0 0 0.35rem 0', fontSize: '1.15rem', color: theme === 'light' ? '#0f172a' : 'hsl(var(--text-primary))', fontWeight: 800 }}>Events Will Resume After Exams</h4>
                    <p style={{ margin: '0 0 1.25rem 0', fontSize: '0.85rem', color: theme === 'light' ? '#475569' : 'hsl(var(--text-muted))', maxWidth: '460px', lineHeight: 1.4 }}>Stay tuned! Check back once exams are completed for exciting club recruitments, technical workshops, and hackathons.</p>
                    <button className="btn-primary" onClick={() => onNavigate('campus')} style={{ padding: '0.45rem 1rem', fontSize: '0.82rem', borderRadius: '10px', fontWeight: 700 }}>
                      Explore Campus Clubs &amp; Life
                    </button>
                  </div>
                );
              }

              const N = recommendedEvents.length;
              if (N === 0) {
                return (
                  <div style={{ display: 'flex', flexGrow: 1, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'hsl(var(--text-muted))', minHeight: '190px', background: theme === 'light' ? 'rgba(15, 23, 42, 0.03)' : 'rgba(255, 255, 255, 0.02)', border: theme === 'light' ? '1px dashed rgba(15, 23, 42, 0.15)' : '1px dashed rgba(255, 255, 255, 0.1)', borderRadius: '16px', padding: '1.75rem 1.5rem', textAlign: 'center' }}>
                    <div style={{ marginBottom: '0.75rem', opacity: 0.75 }}><Compass size={34} strokeWidth={1.5} /></div>
                    <h4 style={{ margin: '0 0 0.35rem 0', fontSize: '1.15rem', color: theme === 'light' ? '#0f172a' : 'hsl(var(--text-primary))', fontWeight: 800 }}>Discover Campus Events &amp; Clubs</h4>
                    <p style={{ margin: '0 0 1.25rem 0', fontSize: '0.85rem', color: theme === 'light' ? '#475569' : 'hsl(var(--text-muted))', maxWidth: '480px', lineHeight: 1.4 }}>No active event recommendations right now. Explore active campus clubs, hackathons, and upcoming workshops!</p>
                    <button className="btn-primary" onClick={() => onNavigate('campus')} style={{ padding: '0.5rem 1.15rem', fontSize: '0.85rem', borderRadius: '10px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                      Explore All Events &amp; Clubs <ArrowRight size={14} strokeWidth={2} />
                    </button>
                  </div>
                );
              }

              if (!isMobileDevice) {
                return (
                  <div
                    className="desktop-events-grid"
                    style={{
                      display: 'flex',
                      flexDirection: 'row',
                      gap: '1.25rem',
                      width: '100%',
                      marginTop: '0.5rem'
                    }}
                  >
                    {recommendedEvents.slice(0, 3).map((eventItem) => (
                      <div key={eventItem.id} className="desktop-event-card-wrapper" style={{ minWidth: 0, flex: 1 }}>
                        <DashboardEventCardItem
                          event={eventItem}
                          clubs={clubs}
                          user={user}
                          token={token}
                          setSelectedEvent={() => {
                            if (onNavigateToEvent) {
                              onNavigateToEvent(eventItem.id);
                            }
                          }}
                          handleTogglePin={handleTogglePin}
                          theme={theme}
                        />
                      </div>
                    ))}
                  </div>
                );
              }

              // Render up to 3 cards in the deck for mobile
              const visibleCards = [];
              const limit = Math.min(N, 3);
              for (let i = 0; i < limit; i++) {
                const idx = (currentStackIndex + i) % N;
                visibleCards.push({
                  event: recommendedEvents[idx],
                  stackPos: i,
                  key: `${recommendedEvents[idx].id}-${idx}`
                });
              }

              return (
                <>
                  <div className="event-stack-container">
                    {showSwipeHint && (
                      <div className="swipe-hint">
                        <span className="swipe-hint-text">Swipe →</span>
                        <svg className="swipe-hint-hand" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 12h14" />
                          <path d="m12 5 7 7-7 7" />
                        </svg>
                      </div>
                    )}
                    {visibleCards.reverse().map(({ event: eventItem, stackPos, key }) => {
                      const isTop = stackPos === 0;
                      const cardStyle = {};
                      
                      if (isTop) {
                        if (isDragging) {
                          cardStyle.transform = `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) rotate(${dragOffset.x * 0.08}deg)`;
                        } else if (exitDirection) {
                          cardStyle.transform = `translate3d(${exitDirection.x}px, ${exitDirection.y}px, 0) rotate(${exitDirection.x * 0.08}deg)`;
                          cardStyle.opacity = 0;
                          cardStyle.pointerEvents = 'none';
                        }
                      }

                      return (
                        <div
                          key={key}
                          className={`stacked-card pos-${stackPos} ${isTop && isDragging ? 'dragging' : ''}`}
                          style={cardStyle}
                          onPointerDown={isTop ? handlePointerDown : undefined}
                          onPointerMove={isTop ? handlePointerMove : undefined}
                          onPointerUp={isTop ? (e) => handlePointerUp(e, eventItem) : undefined}
                          onPointerCancel={isTop ? (e) => handlePointerUp(e, eventItem) : undefined}
                          onTouchStart={(e) => e.stopPropagation()}
                          onTouchMove={(e) => e.stopPropagation()}
                          onTouchEnd={(e) => e.stopPropagation()}
                        >
                          {/* Swipe Action Badges overlay strictly on top card */}
                          {isTop && swipeAction && (
                            <div 
                              className={`swipe-badge badge-${swipeAction}`} 
                              style={{ opacity: Math.min(1, Math.abs(dragOffset.x) / 50) }}
                            >
                              {swipeAction === 'like' ? 'Interested' : 'Skip'}
                            </div>
                          )}
                          
                          <DashboardEventCardItem
                            event={eventItem}
                            clubs={clubs}
                            user={user}
                            token={token}
                            setSelectedEvent={() => {
                              if (onNavigateToEvent) {
                                onNavigateToEvent(eventItem.id);
                              }
                            }}
                            handleTogglePin={handleTogglePin}
                            theme={theme}
                          />
                        </div>
                      );
                    })}
                  </div>
                </>
              );
            })()}
          </div>
          
          {/* Active Opportunities Stats card takes 1 column in the second row */}
          <div className="bento-item stat-card active-opportunities-item" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%', padding: '1.5rem', gap: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', width: '100%' }}>
              <div>
                <div style={{ fontSize: '0.75rem', color: 'hsl(var(--text-muted))', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.06em' }}>Active Openings</div>
                <div style={{ fontSize: '2.4rem', fontWeight: 800, color: 'hsl(var(--text-primary))', marginTop: '0.25rem', fontFamily: 'var(--font-heading)', lineHeight: 1 }}>{opportunities.length}</div>
              </div>
              <div style={{ 
                width: '40px', 
                height: '40px', 
                borderRadius: '12px', 
                background: theme === 'light' ? 'rgba(15, 23, 42, 0.06)' : '#252525', 
                border: theme === 'light' ? '1px solid #d1d5db' : '1px solid #333333',
                color: theme === 'light' ? '#374151' : '#d4d4d4',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <Briefcase size={18} strokeWidth={1.75} />
              </div>
            </div>

            {activeOpportunities.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', flexGrow: 1, justifyContent: 'center' }}>
                {activeOpportunities.slice(0, 3).map((opp) => (
                  <div
                    key={opp.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onNavigate('opportunities')}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigate('opportunities'); } }}
                    style={{
                      padding: '0.5rem 0.65rem',
                      borderRadius: '10px',
                      background: theme === 'light' ? 'rgba(15, 23, 42, 0.03)' : 'rgba(255, 255, 255, 0.03)',
                      border: '1px solid hsla(var(--border-glass))',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.15rem'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                      <span style={{ fontSize: '0.68rem', color: 'hsl(var(--text-muted))', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{opp.organization}</span>
                      <span style={{ fontSize: '0.65rem', color: 'hsl(var(--text-secondary))', fontWeight: 700, flexShrink: 0 }}>{opp.type}</span>
                    </div>
                    <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'hsl(var(--text-primary))', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{opp.title}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', color: 'hsl(var(--text-muted))', fontSize: '0.82rem', flexGrow: 1 }}>
                <Inbox size={15} strokeWidth={1.75} /> No active openings available.
              </div>
            )}

            <div style={{ width: '100%' }}>
              <button 
                className="btn-primary" 
                onClick={() => onNavigate('opportunities')} 
                style={{ width: '100%', padding: '0.6rem', fontSize: '0.8rem', fontWeight: 700, borderRadius: '10px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}
              >
                <Search size={14} strokeWidth={2} /> Explore Jobs &amp; Internships
              </button>
            </div>
          </div>
        </div>
      )}

      {!user && (
      <div className="dash-layout" style={{ gridTemplateColumns: '1fr' }}>
        <div className="glass-panel dashboard-panel">
          <h3 style={{ marginBottom: '1.5rem', fontSize: '1.3rem' }}>Latest Openings</h3>
          <div className="quick-list">
            {activeOpportunities.length > 0 ? (
              activeOpportunities.map((opp) => (
                <div
                  key={opp.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onNavigate('opportunities')}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigate('opportunities'); } }}
                  className="glass-card quick-item"
                  style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '0.5rem', cursor: 'pointer' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                    <span className="opp-org" style={{ fontSize: '0.7rem' }}>{opp.organization}</span>
                    <span className="opp-match" style={{ fontSize: '0.65rem', padding: '0.1rem 0.3rem' }}>{opp.matchScore}% match</span>
                  </div>
                  <div className="quick-title" style={{ fontSize: '0.9rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%' }}>
                    {opp.title}
                  </div>
                  <div className="opp-tags" style={{ margin: 0 }}>
                    <span className="opp-tag" style={{ fontSize: '0.6rem', padding: '0.1rem 0.3rem' }}>{opp.type}</span>
                    <span className="opp-tag" style={{ fontSize: '0.6rem', padding: '0.1rem 0.3rem' }}>{opp.deadline}</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="glass-card quick-item" style={{ color: 'hsl(var(--text-muted))', justifyContent: 'center', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Inbox size={15} strokeWidth={1.75} /> No active openings available.
              </div>
            )}
            <button className="btn-secondary" style={{ width: '100%', padding: '0.6rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }} onClick={() => onNavigate('opportunities')}>
              View All Opportunities <ArrowRight size={13} strokeWidth={2} />
            </button>
          </div>
        </div>
      </div>
      )}
      </div>

      {selectedEvent && (
        <EventDetailsModal
          event={selectedEvent}
          onClose={() => setSelectedEvent(null)}
          user={user}
          token={token}
          clubs={clubs}
          fetchEvents={fetchEvents}
          theme={theme}
        />
      )}

      {showFullMenuModal && messMenuData?.menu && (() => {
        const isLight = theme === 'light';
        const qNorm = menuSearchQuery.trim().toLowerCase();
        const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
        const mealKeys = ['breakfast', 'lunch', 'snacks', 'dinner'];

        const matchesMeal = (mealStr) => {
          const text = String(mealStr || '');
          if (!text || text === 'N/A') return false;
          const lower = text.toLowerCase();
          if (menuFavOnly) {
            const hasFav = favoriteDishes.some((fav) => lower.includes(fav));
            if (!hasFav) return false;
          }
          if (qNorm && !lower.includes(qNorm)) return false;
          return true;
        };

        const isFiltering = Boolean(qNorm || menuFavOnly);
        let matchedMealsCount = 0;

        const dayRows = dayNames.map((dayName) => {
          const dayIdx = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].indexOf(dayName);
          const dayData = messMenuData.menu[dayIdx] || {};
          const mealStates = mealKeys.map((k) => {
            const val = dayData[k] || 'N/A';
            const hit = isFiltering ? matchesMeal(val) : true;
            if (isFiltering && hit) matchedMealsCount += 1;
            return { key: k, val, hit };
          });
          const anyHit = mealStates.some((m) => m.hit);
          return { dayName, dayIdx, mealStates, anyHit };
        });

        return (
          <AccessibleModal
            isOpen={showFullMenuModal}
            onClose={() => setShowFullMenuModal(false)}
            title={`${messMenuData.name || MESS_OPTIONS.find(m => m.id === selectedMess)?.name || 'Hostel Mess'} Weekly Menu`}
            maxWidth="700px"
          >
            {/* Interactive Dish Finder & Favorites Filter */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginBottom: '0.9rem' }}>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ position: 'relative', flex: '1 1 200px', minWidth: 0 }}>
                  <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', opacity: 0.6, pointerEvents: 'none' }} />
                  <input
                    type="text"
                    value={menuSearchQuery}
                    onChange={(e) => setMenuSearchQuery(e.target.value)}
                    placeholder="Search dish across 7 days (e.g. Paneer, Biryani)..."
                    aria-label="Search dish in weekly menu"
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      padding: '0.5rem 2rem 0.5rem 2rem',
                      borderRadius: '10px',
                      border: isLight ? '1px solid #cbd5e1' : '1px solid rgba(255,255,255,0.14)',
                      background: isLight ? '#f8fafc' : 'rgba(255,255,255,0.04)',
                      color: isLight ? '#0f172a' : '#f8fafc',
                      fontSize: '0.84rem'
                    }}
                  />
                  {menuSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setMenuSearchQuery('')}
                      aria-label="Clear dish search"
                      style={{
                        position: 'absolute',
                        right: '8px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        border: 'none',
                        background: 'transparent',
                        color: 'hsl(var(--text-muted))',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        padding: '2px'
                      }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setMenuFavOnly((v) => !v)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.48rem 0.8rem',
                    borderRadius: '10px',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: menuFavOnly
                      ? (isLight ? '1px solid #f59e0b' : '1px solid rgba(245,158,11,0.55)')
                      : (isLight ? '1px solid #cbd5e1' : '1px solid rgba(255,255,255,0.14)'),
                    background: menuFavOnly
                      ? (isLight ? '#fef3c7' : 'rgba(245,158,11,0.18)')
                      : (isLight ? '#f8fafc' : 'rgba(255,255,255,0.04)'),
                    color: menuFavOnly
                      ? (isLight ? '#92400e' : '#fde68a')
                      : 'hsl(var(--text-secondary))'
                  }}
                >
                  <Star size={12} fill={menuFavOnly ? 'currentColor' : 'none'} />
                  Favorites Only ({favoriteDishes.length})
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                  {QUICK_DISH_FILTERS.map((kw) => {
                    const active = qNorm === kw.toLowerCase();
                    return (
                      <button
                        key={kw}
                        type="button"
                        onClick={() => setMenuSearchQuery(active ? '' : kw)}
                        style={{
                          padding: '0.2rem 0.58rem',
                          borderRadius: '9999px',
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          border: active
                            ? '1px solid transparent'
                            : (isLight ? '1px solid #cbd5e1' : '1px solid rgba(255,255,255,0.12)'),
                          background: active
                            ? (isLight ? '#1f1f1f' : '#f1f3f5')
                            : 'transparent',
                          color: active
                            ? (isLight ? '#ffffff' : '#141416')
                            : 'hsl(var(--text-secondary))'
                        }}
                      >
                        {kw}
                      </button>
                    );
                  })}
                </div>
                {isFiltering && (
                  <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'hsl(var(--text-muted))' }}>
                    Found in {matchedMealsCount} {matchedMealsCount === 1 ? 'meal' : 'meals'} this week
                  </span>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', maxHeight: '58vh', overflowY: 'auto', paddingRight: '0.25rem' }}>
              {isFiltering && matchedMealsCount === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'hsl(var(--text-muted))', fontSize: '0.86rem' }}>
                  {menuFavOnly && favoriteDishes.length === 0
                    ? 'Star dishes on your dashboard Mess Card first to filter by favorites.'
                    : `No meals matched "${menuSearchQuery || 'your favorites'}" this week.`}
                </div>
              ) : (
                dayRows
                  .filter((r) => !isFiltering || r.anyHit)
                  .map(({ dayName, dayIdx, mealStates }) => {
                    const isToday = currentTime.getDay() === dayIdx;
                    return (
                      <div
                        key={dayName}
                        style={{
                          padding: '0.85rem 1rem',
                          borderRadius: '14px',
                          border: isToday ? '1px solid hsl(var(--primary))' : '1px solid hsla(var(--border-glass))',
                          background: isToday ? 'hsla(var(--primary) / 0.08)' : 'hsla(var(--text-primary) / 0.02)'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                          <strong style={{ color: 'hsl(var(--text-primary))', fontSize: '0.95rem' }}>{dayName}</strong>
                          {isToday && (
                            <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '0.15rem 0.5rem', borderRadius: '9999px', background: isLight ? '#1f1f1f' : '#f1f3f5', color: isLight ? '#ffffff' : '#141416' }}>
                              TODAY
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.5rem', fontSize: '0.8rem', color: 'hsl(var(--text-secondary))' }}>
                          {mealStates.map(({ key, val, hit }) => (
                            <div
                              key={key}
                              style={{
                                opacity: isFiltering && !hit ? 0.35 : 1,
                                textTransform: 'none'
                              }}
                            >
                              <strong style={{ textTransform: 'capitalize' }}>{key}:</strong>{' '}
                              {renderHighlightedText(val, menuSearchQuery, isLight)}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })
              )}
            </div>
          </AccessibleModal>
        );
      })()}

    </div>
  );
};

export default memo(Dashboard);
