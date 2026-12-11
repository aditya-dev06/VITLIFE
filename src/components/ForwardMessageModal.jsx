import { useState, useMemo } from 'react';
import {
  BarChart2,
  BookOpen,
  Briefcase,
  FileText,
  MessageSquare,
  Mic,
  Paperclip,
  Search,
  ShoppingBag,
  X
} from 'lucide-react';
import './ForwardMessageModal.css';

const ALL_CHANNELS = [
  { id: 'general', label: '#general-discussion', Icon: MessageSquare },
  { id: 'pyq-doubts', label: '#pyq-doubt-solver', Icon: FileText },
  { id: 'exam-prep', label: '#exam-prep-groups', Icon: BookOpen },
  { id: 'buy-sell', label: '#campus-buy-sell', Icon: ShoppingBag },
  { id: 'placements', label: '#placements-internships', Icon: Briefcase },
  { id: 'lost-found', label: '#lost-and-found', Icon: Search },
];

export function ForwardMessageModal({ isOpen, message, onClose, onForward }) {
  const [selected, setSelected] = useState([]);
  const [searchQ, setSearchQ] = useState('');

  const filtered = useMemo(() =>
    ALL_CHANNELS.filter(c => c.label.toLowerCase().includes(searchQ.toLowerCase())),
    [searchQ]
  );

  if (!isOpen || !message) return null;

  const toggle = (id) => {
    setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const handleForward = () => {
    if (selected.length === 0) return;
    onForward && onForward(message, selected);
    setSelected([]);
    setSearchQ('');
    onClose();
  };

  return (
    <div className="fwd-overlay" onClick={onClose}>
      <div className="fwd-modal" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="fwd-header">
          <div className="fwd-title">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 17 20 12 15 7"/><path d="M4 18v-2a4 4 0 0 1 4-4h12"/>
            </svg>
            Forward Message
          </div>
          <button type="button" className="fwd-close" onClick={onClose} aria-label="Close modal">
            <X size={16} strokeWidth={1.9} aria-hidden="true" />
          </button>
        </div>

        {/* Message Preview */}
        <div className="fwd-preview">
          <div className="fwd-preview-author">{message.author}</div>
          <div className="fwd-preview-content" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            {message.poll ? (
              <><BarChart2 size={13} strokeWidth={1.75} /> Poll: {message.poll.question}</>
            ) : message.isAudio ? (
              <><Mic size={13} strokeWidth={1.75} /> Voice note</>
            ) : message.attachment ? (
              <><Paperclip size={13} strokeWidth={1.75} /> Attachment</>
            ) : (
              (message.content || '').slice(0, 100)
            )}
          </div>
        </div>

        {/* Search */}
        <div className="fwd-search-wrap">
          <Search size={14} strokeWidth={1.9} color="#8696a0" />
          <input
            className="fwd-search"
            type="text"
            placeholder="Search channels..."
            value={searchQ}
            onChange={e => setSearchQ(e.target.value)}
          />
        </div>

        {/* Channel List */}
        <div className="fwd-channel-list">
          {filtered.map(({ id, label, Icon }) => (
            <div
              key={id}
              className={`fwd-channel-row ${selected.includes(id) ? 'fwd-selected' : ''}`}
              onClick={() => toggle(id)}
            >
              <span className="fwd-ch-icon" style={{ display: 'inline-flex', alignItems: 'center' }}>
                <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
              </span>
              <span className="fwd-ch-label">{label}</span>
              <div className={`fwd-check ${selected.includes(id) ? 'fwd-check-active' : ''}`}>
                {selected.includes(id) && (
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12"/>
                  </svg>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="fwd-footer">
          {selected.length > 0 && (
            <span className="fwd-count">{selected.length} channel{selected.length > 1 ? 's' : ''} selected</span>
          )}
          <button
            className="fwd-btn-send"
            disabled={selected.length === 0}
            onClick={handleForward}
          >
            Forward
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 17 20 12 15 7"/><path d="M4 18v-2a4 4 0 0 1 4-4h12"/>
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
