import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  X,
  Flame,
  Laugh,
  BookOpen,
  PartyPopper,
  Zap,
  Code2,
  Cat,
  Coffee,
  Link2,
  Upload,
  Send,
} from 'lucide-react';
import { useTheme } from './theme-provider';
import { isSafeMediaUrl } from '../utils/chatMediaClient';

const GIF_CATEGORIES = [
  { id: 'trending', label: 'Trending', icon: Flame },
  { id: 'funny', label: 'Funny', icon: Laugh },
  { id: 'study', label: 'Study', icon: BookOpen },
  { id: 'celebrate', label: 'Celebrate', icon: PartyPopper },
  { id: 'hype', label: 'Hype', icon: Zap },
  { id: 'code', label: 'Coding', icon: Code2 },
  { id: 'cats', label: 'Cats', icon: Cat },
  { id: 'chill', label: 'Chill', icon: Coffee },
];

const CURATED_GIFS = [
  // Trending
  { id: 't1', category: 'trending', tags: ['hype', 'yes', 'celebrate'], title: 'Hype Dance', url: 'https://i.giphy.com/artj92V8o75VPL7AeQ.gif', preview: 'https://i.giphy.com/artj92V8o75VPL7AeQ.gif' },
  { id: 't3', category: 'trending', tags: ['mindblown', 'wow', 'shocked'], title: 'Mind Blown', url: 'https://i.giphy.com/26ufdipQqU2lhNA4g.gif', preview: 'https://i.giphy.com/26ufdipQqU2lhNA4g.gif' },
  { id: 't4', category: 'trending', tags: ['popcorn', 'watching', 'drama'], title: 'Eating Popcorn', url: 'https://i.giphy.com/gl0mkIZOW6Nwc.gif', preview: 'https://i.giphy.com/gl0mkIZOW6Nwc.gif' },
  { id: 't5', category: 'trending', tags: ['thumbs', 'up', 'nice', 'ok'], title: 'Thumbs Up', url: 'https://i.giphy.com/111ebonMs90YLu.gif', preview: 'https://i.giphy.com/111ebonMs90YLu.gif' },

  // Funny
  { id: 'f1', category: 'funny', tags: ['laugh', 'lol', 'funny', 'haha'], title: 'Minion Laugh', url: 'https://i.giphy.com/10JhviFuU2gWD6.gif', preview: 'https://i.giphy.com/10JhviFuU2gWD6.gif' },
  { id: 'f3', category: 'funny', tags: ['facepalm', 'no', 'crying'], title: 'Facepalm', url: 'https://i.giphy.com/3og0INyCmHlNylks9O.gif', preview: 'https://i.giphy.com/3og0INyCmHlNylks9O.gif' },
  { id: 'f4', category: 'funny', tags: ['awkward', 'homer', 'bushes'], title: 'Homer Disappears', url: 'https://i.giphy.com/jUwpNzg9IcyrK.gif', preview: 'https://i.giphy.com/jUwpNzg9IcyrK.gif' },
  { id: 'f5', category: 'funny', tags: ['confused', 'lost', 'travolta'], title: 'Confused Travolta', url: 'https://i.giphy.com/3o7aTskHEUdgCQAXde.gif', preview: 'https://i.giphy.com/3o7aTskHEUdgCQAXde.gif' },

  // Study / Exam
  { id: 's2', category: 'study', tags: ['study', 'tired', 'sleepy', 'books'], title: 'Overwhelmed Study', url: 'https://i.giphy.com/13HgwGsXF0aiGY.gif', preview: 'https://i.giphy.com/13HgwGsXF0aiGY.gif' },
  { id: 's3', category: 'study', tags: ['math', 'confused', 'calculate'], title: 'Math Lady Confusion', url: 'https://i.giphy.com/DHqth0hVQoIzS.gif', preview: 'https://i.giphy.com/DHqth0hVQoIzS.gif' },
  { id: 's4', category: 'study', tags: ['exam', 'done', 'stress'], title: 'Exam Stress', url: 'https://i.giphy.com/l46CyJmS9KUbokzsI.gif', preview: 'https://i.giphy.com/l46CyJmS9KUbokzsI.gif' },

  // Celebrate
  { id: 'c1', category: 'celebrate', tags: ['celebrate', 'party', 'congrats', 'win'], title: 'Party Confetti', url: 'https://i.giphy.com/g9582DNuQppxC.gif', preview: 'https://i.giphy.com/g9582DNuQppxC.gif' },
  { id: 'c2', category: 'celebrate', tags: ['dance', 'happy', 'party'], title: 'Happy Dance', url: 'https://i.giphy.com/blSTtZehjAZ8I.gif', preview: 'https://i.giphy.com/blSTtZehjAZ8I.gif' },
  { id: 'c3', category: 'celebrate', tags: ['cheers', 'champagne', 'leo'], title: 'Leo Cheers', url: 'https://i.giphy.com/BPJmthQ3YRwD6QqcVD.gif', preview: 'https://i.giphy.com/BPJmthQ3YRwD6QqcVD.gif' },

  // Hype
  { id: 'h2', category: 'hype', tags: ['hype', 'cheering', 'squad', 'applause'], title: 'Cheering Squad', url: 'https://i.giphy.com/11sBLVxNs7v6WA.gif', preview: 'https://i.giphy.com/11sBLVxNs7v6WA.gif' },
  { id: 'h3', category: 'hype', tags: ['hype', 'yes', 'letsgo', 'energy'], title: "Yes! Let's Go", url: 'https://i.giphy.com/3ohzdIuqJoo8QdKlnW.gif', preview: 'https://i.giphy.com/3ohzdIuqJoo8QdKlnW.gif' },
  { id: 'h4', category: 'hype', tags: ['hype', 'excited', 'energy', 'ready'], title: 'Pure Hype', url: 'https://i.giphy.com/oF5oUYTOhvFnO.gif', preview: 'https://i.giphy.com/oF5oUYTOhvFnO.gif' },

  // Coding
  { id: 'cd1', category: 'code', tags: ['code', 'developer', 'hacker', 'matrix'], title: 'Hacker Fast Typing', url: 'https://i.giphy.com/YQitE4YNQNahy.gif', preview: 'https://i.giphy.com/YQitE4YNQNahy.gif' },
  { id: 'cd2', category: 'code', tags: ['code', 'bug', 'working', 'magic'], title: 'It Works Why', url: 'https://i.giphy.com/ZVik7pBtu9dNS.gif', preview: 'https://i.giphy.com/ZVik7pBtu9dNS.gif' },
  { id: 'cd3', category: 'code', tags: ['code', 'git', 'push', 'coffee'], title: 'Coffee & Code', url: 'https://i.giphy.com/du3J3cXyzhj75IOgvA.gif', preview: 'https://i.giphy.com/du3J3cXyzhj75IOgvA.gif' },
  { id: 'cd4', category: 'code', tags: ['code', 'matrix', 'programming', 'terminal'], title: 'Matrix Code', url: 'https://i.giphy.com/26tn33aiTi1jkl6H6.gif', preview: 'https://i.giphy.com/26tn33aiTi1jkl6H6.gif' },

  // Cats
  { id: 'ct3', category: 'cats', tags: ['cat', 'typing', 'fast', 'work'], title: 'Cat Typing Fast', url: 'https://i.giphy.com/JIX9t2j0ZTN9S.gif', preview: 'https://i.giphy.com/JIX9t2j0ZTN9S.gif' },
  { id: 'ct4', category: 'cats', tags: ['cat', 'laptop', 'computer', 'cute'], title: 'Laptop Cat', url: 'https://i.giphy.com/VbnUQpnihPSIgIXuZv.gif', preview: 'https://i.giphy.com/VbnUQpnihPSIgIXuZv.gif' },

  // Chill / Coffee
  { id: 'ch1', category: 'chill', tags: ['chill', 'coffee', 'fine', 'this is fine'], title: 'This is Fine', url: 'https://i.giphy.com/NTur7XlVDUdqM.gif', preview: 'https://i.giphy.com/NTur7XlVDUdqM.gif' },
  { id: 'ch2', category: 'chill', tags: ['chill', 'relax', 'sloth'], title: 'Sloth Chill', url: 'https://i.giphy.com/26xBI73gWquCBBCDe.gif', preview: 'https://i.giphy.com/26xBI73gWquCBBCDe.gif' },
];

function getFallbackGifs(category, query) {
  const q = query.trim().toLowerCase();
  if (q) {
    return CURATED_GIFS.filter(
      (g) =>
        g.title.toLowerCase().includes(q) ||
        g.tags.some((t) => t.toLowerCase().includes(q)) ||
        g.category.toLowerCase().includes(q)
    );
  }
  return CURATED_GIFS.filter((g) => g.category === category);
}

function normalizeServerGif(item, idx) {
  if (!item || typeof item !== 'object') return null;
  const url = String(item.url || '').trim();
  const preview = String(item.preview || item.previewUrl || url).trim();
  if (!url || !isSafeMediaUrl(url) || !/^https?:\/\//i.test(url)) return null;
  const safePreview = preview && isSafeMediaUrl(preview) && /^https?:\/\//i.test(preview) ? preview : url;
  return {
    id: String(item.id || `srv_${idx}_${url.slice(-8)}`),
    title: String(item.title || 'GIF').trim() || 'GIF',
    url,
    preview: safePreview,
    tags: Array.isArray(item.tags) ? item.tags : [],
  };
}

function mergeUniqueGifs(primary, fallback) {
  const seen = new Set();
  const out = [];
  for (const item of [...primary, ...fallback]) {
    if (!item || !item.url || seen.has(item.url)) continue;
    seen.add(item.url);
    out.push(item);
  }
  return out;
}

export function WhatsAppGifPicker({ isOpen, onClose, onSelectGif, onPickLocalGif }) {
  const { theme } = useTheme();
  const isLight = useMemo(() => {
    if (theme === 'light') return true;
    if (theme === 'dark') return false;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return !window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  }, [theme]);

  const [selectedCategory, setSelectedCategory] = useState('trending');
  const [searchQuery, setSearchQuery] = useState('');
  const [remoteState, setRemoteState] = useState({
    key: '',
    gifs: [],
    loading: false,
    loaded: false,
  });
  const [brokenUrls, setBrokenUrls] = useState(() => new Set());
  const [showUrlBar, setShowUrlBar] = useState(false);
  const [pastedUrl, setPastedUrl] = useState('');
  const [urlError, setUrlError] = useState('');

  const fileInputRef = useRef(null);
  const urlInputRef = useRef(null);

  const trimmedQuery = searchQuery.trim();
  const requestKey = trimmedQuery ? `q:${trimmedQuery.toLowerCase()}` : `cat:${selectedCategory}`;

  const fallbackGifs = useMemo(
    () => getFallbackGifs(selectedCategory, trimmedQuery),
    [selectedCategory, trimmedQuery]
  );

  // Fetch live/server-curated GIFs from /api/chat/gifs (debounced 250ms, abortable)
  useEffect(() => {
    if (!isOpen) return undefined;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setRemoteState((prev) =>
        prev.key === requestKey ? { ...prev, loading: true } : { key: requestKey, gifs: [], loading: true, loaded: false }
      );

      try {
        const params = new URLSearchParams();
        if (trimmedQuery) {
          params.set('q', trimmedQuery);
        } else {
          params.set('category', selectedCategory);
        }
        params.set('limit', '24');

        const res = await fetch(`/api/chat/gifs?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = await res.json();
        const normalized = Array.isArray(json?.gifs)
          ? json.gifs.map(normalizeServerGif).filter(Boolean)
          : [];

        if (!controller.signal.aborted) {
          setRemoteState({
            key: requestKey,
            gifs: normalized,
            loading: false,
            loaded: true,
          });
        }
      } catch (err) {
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        setRemoteState({
          key: requestKey,
          gifs: [],
          loading: false,
          loaded: true,
        });
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, requestKey, selectedCategory, trimmedQuery]);

  // Escape key handling
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (showUrlBar) {
          setShowUrlBar(false);
          setUrlError('');
        } else {
          onClose?.();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, showUrlBar]);

  const handleBrokenImage = useCallback((url) => {
    setBrokenUrls((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }, []);

  const handleSubmitUrl = useCallback(
    (e) => {
      e?.preventDefault();
      const candidate = pastedUrl.trim();
      if (!candidate) {
        setUrlError('Paste a direct GIF URL starting with https://');
        return;
      }
      if (!/^https?:\/\//i.test(candidate) || !isSafeMediaUrl(candidate)) {
        setUrlError('Enter a valid http:// or https:// GIF URL.');
        return;
      }
      setUrlError('');
      setPastedUrl('');
      setShowUrlBar(false);
      onSelectGif?.(candidate);
      onClose?.();
    },
    [onClose, onSelectGif, pastedUrl]
  );

  const handleLocalFileChange = useCallback(
    (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || typeof onPickLocalGif !== 'function') return;
      onPickLocalGif(file);
      onClose?.();
    },
    [onClose, onPickLocalGif]
  );

  const isLoading = remoteState.key !== requestKey || remoteState.loading;

  const displayedGifs = useMemo(() => {
    const serverGifs = remoteState.key === requestKey ? remoteState.gifs : [];
    const merged = serverGifs.length > 0 ? mergeUniqueGifs(serverGifs, fallbackGifs) : fallbackGifs;
    return merged.filter((g) => !brokenUrls.has(g.url));
  }, [brokenUrls, fallbackGifs, remoteState, requestKey]);

  const showFullSkeleton = isLoading && displayedGifs.length === 0;

  if (!isOpen) return null;

  const surface = isLight ? '#ffffff' : '#1e1e20';
  const border = isLight ? '#d1d5db' : '#323236';
  const divider = isLight ? '#e5e7eb' : '#2c2c30';
  const inputBg = isLight ? '#f3f4f6' : '#141416';
  const textPrimary = isLight ? '#18181b' : '#f1f3f5';
  const textMuted = isLight ? '#6b7280' : '#9ca3af';
  const pillBg = isLight ? '#f3f4f6' : '#27272a';
  const pillText = isLight ? '#374151' : '#d4d4d8';
  const pillActiveBg = isLight ? '#18181b' : '#f1f3f5';
  const pillActiveText = isLight ? '#ffffff' : '#141416';
  const cardBg = isLight ? '#eef1f4' : '#151517';
  const shimmerBase = isLight ? '#e5e7eb' : '#27272a';

  const pickerNode = (
    <div
      className="wa-gif-picker-portal"
      role="dialog"
      aria-label="GIF picker"
      onClick={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        bottom: 'calc(70px + env(safe-area-inset-bottom, 0px))',
        left: '8px',
        right: '8px',
        maxWidth: '428px',
        height: 'min(400px, calc(100dvh - 155px))',
        minHeight: '240px',
        background: surface,
        border: `1px solid ${border}`,
        borderRadius: '16px',
        boxShadow: isLight ? '0 18px 40px rgba(15, 23, 42, 0.16)' : '0 18px 40px rgba(0, 0, 0, 0.62)',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 100500,
        overflow: 'hidden',
      }}
    >
      <style>{`
        @keyframes vitGifPulse {
          0%, 100% { opacity: 0.45; }
          50% { opacity: 0.9; }
        }
        .vit-gif-skel {
          animation: vitGifPulse 1.3s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .vit-gif-skel {
            animation: none;
            opacity: 0.65;
          }
        }
      `}</style>

      {/* Header with Search & Close */}
      <div
        style={{
          padding: '0.62rem 0.8rem',
          borderBottom: `1px solid ${divider}`,
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
        }}
      >
        <div style={{ flex: 1, position: 'relative', display: 'flex', alignItems: 'center' }}>
          <Search
            size={15}
            style={{ position: 'absolute', left: '11px', color: textMuted, pointerEvents: 'none' }}
          />
          <input
            type="text"
            aria-label="Search GIFs"
            placeholder="Search GIFs & reactions..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            autoFocus
            style={{
              width: '100%',
              background: inputBg,
              border: `1px solid ${border}`,
              borderRadius: '20px',
              padding: '0.44rem 2rem 0.44rem 2.05rem',
              color: textPrimary,
              fontSize: '0.84rem',
              outline: 'none',
            }}
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchQuery('')}
              style={{
                position: 'absolute',
                right: '10px',
                background: 'none',
                border: 'none',
                color: textMuted,
                cursor: 'pointer',
                padding: '2px',
                display: 'flex',
                alignItems: 'center',
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>
        <button
          type="button"
          aria-label="Close GIF picker"
          onClick={onClose}
          style={{
            background: 'none',
            border: 'none',
            color: textMuted,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            padding: '4px',
            borderRadius: '8px',
          }}
        >
          <X size={19} />
        </button>
      </div>

      {/* Category Pills (hidden during search) */}
      {!trimmedQuery && (
        <div
          role="tablist"
          aria-label="GIF categories"
          style={{
            display: 'flex',
            gap: '0.35rem',
            padding: '0.48rem 0.72rem',
            overflowX: 'auto',
            borderBottom: `1px solid ${divider}`,
            scrollbarWidth: 'none',
          }}
        >
          {GIF_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedCategory(cat.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  padding: '0.3rem 0.65rem',
                  borderRadius: '14px',
                  background: isSelected ? pillActiveBg : pillBg,
                  color: isSelected ? pillActiveText : pillText,
                  border: 'none',
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  transition: 'background 0.15s ease, color 0.15s ease',
                }}
              >
                <Icon size={13} />
                {cat.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Subtle loading bar when refreshing live results over instant fallback */}
      {isLoading && displayedGifs.length > 0 && (
        <div
          aria-hidden="true"
          className="vit-gif-skel"
          style={{
            height: '2px',
            width: '100%',
            background: isLight ? '#2563eb' : '#60a5fa',
            flexShrink: 0,
          }}
        />
      )}

      {/* GIF Grid */}
      <div
        style={{
          flex: 1,
          padding: '0.62rem',
          overflowY: 'auto',
          display: 'grid',
          gridTemplateColumns: 'repeat(2, 1fr)',
          gap: '0.5rem',
          alignContent: 'start',
        }}
      >
        {showFullSkeleton ? (
          Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={`skel-${idx}`}
              className="vit-gif-skel"
              style={{
                height: '108px',
                borderRadius: '10px',
                background: shimmerBase,
              }}
            />
          ))
        ) : displayedGifs.length === 0 ? (
          <div
            style={{
              gridColumn: '1 / -1',
              textAlign: 'center',
              padding: '2.25rem 1rem',
              color: textMuted,
              fontSize: '0.84rem',
            }}
          >
            {trimmedQuery
              ? `No GIFs found for "${trimmedQuery}". Try another keyword or paste a GIF link below.`
              : 'No GIFs available right now. Paste a GIF URL or upload a local .gif below.'}
          </div>
        ) : (
          displayedGifs.map((gif) => (
            <button
              key={gif.id}
              type="button"
              aria-label={`Send GIF: ${gif.title}`}
              onClick={() => {
                onSelectGif?.(gif.url);
                onClose?.();
              }}
              style={{
                position: 'relative',
                height: '108px',
                padding: 0,
                borderRadius: '10px',
                overflow: 'hidden',
                cursor: 'pointer',
                background: cardBg,
                border: `1px solid ${divider}`,
                transition: 'transform 0.14s ease, box-shadow 0.14s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'scale(1.02)';
                e.currentTarget.style.boxShadow = isLight
                  ? '0 6px 14px rgba(15, 23, 42, 0.14)'
                  : '0 6px 16px rgba(0, 0, 0, 0.45)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'scale(1)';
                e.currentTarget.style.boxShadow = 'none';
              }}
            >
              <img
                src={gif.preview || gif.url}
                alt={gif.title}
                loading="lazy"
                onError={() => handleBrokenImage(gif.url)}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
              <span
                style={{
                  position: 'absolute',
                  bottom: '5px',
                  left: '6px',
                  background: 'rgba(0, 0, 0, 0.72)',
                  padding: '2px 6px',
                  borderRadius: '4px',
                  fontSize: '0.62rem',
                  color: '#ffffff',
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                }}
              >
                GIF
              </span>
            </button>
          ))
        )}
      </div>

      {/* Footer Toolbar: Paste Direct GIF URL & Optional Local .gif Upload */}
      <div
        style={{
          borderTop: `1px solid ${divider}`,
          padding: '0.5rem 0.7rem',
          background: isLight ? '#f9fafb' : '#18181b',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.42rem',
        }}
      >
        {showUrlBar && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <input
                ref={urlInputRef}
                type="url"
                aria-label="Direct GIF URL"
                placeholder="https://media.giphy.com/...gif"
                value={pastedUrl}
                onChange={(e) => {
                  setPastedUrl(e.target.value);
                  if (urlError) setUrlError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSubmitUrl(e);
                  }
                }}
                autoFocus
                style={{
                  flex: 1,
                  background: inputBg,
                  border: `1px solid ${urlError ? '#ef4444' : border}`,
                  borderRadius: '8px',
                  padding: '0.36rem 0.6rem',
                  color: textPrimary,
                  fontSize: '0.78rem',
                  outline: 'none',
                }}
              />
              <button
                type="button"
                onClick={handleSubmitUrl}
                aria-label="Send pasted GIF URL"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  padding: '0.36rem 0.68rem',
                  borderRadius: '8px',
                  background: pillActiveBg,
                  color: pillActiveText,
                  border: 'none',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <Send size={12} />
                Send
              </button>
            </div>
            {urlError && (
              <span style={{ fontSize: '0.7rem', color: isLight ? '#dc2626' : '#fca5a5' }}>
                {urlError}
              </span>
            )}
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <button
            type="button"
            onClick={() => {
              setShowUrlBar((prev) => !prev);
              setUrlError('');
            }}
            aria-expanded={showUrlBar}
            style={{
              flex: 1,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.32rem',
              padding: '0.34rem 0.6rem',
              borderRadius: '8px',
              background: showUrlBar ? pillActiveBg : pillBg,
              color: showUrlBar ? pillActiveText : pillText,
              border: `1px solid ${showUrlBar ? 'transparent' : divider}`,
              fontSize: '0.73rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <Link2 size={13} />
            {showUrlBar ? 'Hide URL bar' : 'Paste GIF URL'}
          </button>

          {typeof onPickLocalGif === 'function' && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/gif,.gif"
                aria-label="Upload local GIF file"
                onChange={handleLocalFileChange}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                style={{
                  flex: 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.32rem',
                  padding: '0.34rem 0.6rem',
                  borderRadius: '8px',
                  background: pillBg,
                  color: pillText,
                  border: `1px solid ${divider}`,
                  fontSize: '0.73rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Upload size={13} />
                Upload .gif
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(pickerNode, document.body);
  }
  return pickerNode;
}
