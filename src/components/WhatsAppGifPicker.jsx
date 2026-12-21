import { useState, useMemo } from 'react';
import { Search, X, Flame, Laugh, BookOpen, PartyPopper, Zap, Code2, Cat, Coffee } from 'lucide-react';
import { useTheme } from './theme-provider';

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
  // Trending / Hype
  { id: 't1', category: 'trending', tags: ['hype', 'yes', 'celebrate'], title: 'Hype Dance', url: 'https://i.giphy.com/artj92V8o75VPL7AeQ.gif', preview: 'https://i.giphy.com/artj92V8o75VPL7AeQ.gif' },
  { id: 't2', category: 'trending', tags: ['fire', 'lit', 'hype'], title: 'Elmo Fire', url: 'https://i.giphy.com/P7JmDW75B5fO1OoJB6.gif', preview: 'https://i.giphy.com/P7JmDW75B5fO1OoJB6.gif' },
  { id: 't3', category: 'trending', tags: ['mindblown', 'wow', 'shocked'], title: 'Mind Blown', url: 'https://i.giphy.com/26ufdipQqU2lhNA4g.gif', preview: 'https://i.giphy.com/26ufdipQqU2lhNA4g.gif' },
  { id: 't4', category: 'trending', tags: ['popcorn', 'watching', 'drama'], title: 'Eating Popcorn', url: 'https://i.giphy.com/gl0mkIZOW6Nwc.gif', preview: 'https://i.giphy.com/gl0mkIZOW6Nwc.gif' },

  // Funny
  { id: 'f1', category: 'funny', tags: ['laugh', 'lol', 'funny', 'haha'], title: 'Minion Laugh', url: 'https://i.giphy.com/10JhviFuU2gWD6.gif', preview: 'https://i.giphy.com/10JhviFuU2gWD6.gif' },
  { id: 'f2', category: 'funny', tags: ['cat', 'confused', 'funny'], title: 'Confused Cat', url: 'https://i.giphy.com/unQ3IJU2RG7DO.gif', preview: 'https://i.giphy.com/unQ3IJU2RG7DO.gif' },
  { id: 'f3', category: 'funny', tags: ['facepalm', 'no', 'crying'], title: 'Facepalm', url: 'https://i.giphy.com/3og0INyCmHlNylks9O.gif', preview: 'https://i.giphy.com/3og0INyCmHlNylks9O.gif' },
  { id: 'f4', category: 'funny', tags: ['awkward', 'homer', 'bushes'], title: 'Homer Disappears', url: 'https://i.giphy.com/jUwpNzg9IcyrK.gif', preview: 'https://i.giphy.com/jUwpNzg9IcyrK.gif' },

  // Study / Exam
  { id: 's1', category: 'study', tags: ['study', 'reading', 'exam', 'fat', 'cat'], title: 'Typing Fast', url: 'https://i.giphy.com/LmN8OYiY4m0X85al0Z.gif', preview: 'https://i.giphy.com/LmN8OYiY4m0X85al0Z.gif' },
  { id: 's2', category: 'study', tags: ['study', 'tired', 'sleepy', 'books'], title: 'Overwhelmed Study', url: 'https://i.giphy.com/13HgwGsXF0aiGY.gif', preview: 'https://i.giphy.com/13HgwGsXF0aiGY.gif' },
  { id: 's3', category: 'study', tags: ['math', 'confused', 'calculate'], title: 'Math Lady Confusion', url: 'https://i.giphy.com/DHqth0hVQoIzS.gif', preview: 'https://i.giphy.com/DHqth0hVQoIzS.gif' },
  { id: 's4', category: 'study', tags: ['exam', 'done', 'stress'], title: 'Exam Stress', url: 'https://i.giphy.com/l46CyJmS9KUbokzsI.gif', preview: 'https://i.giphy.com/l46CyJmS9KUbokzsI.gif' },

  // Celebrate
  { id: 'c1', category: 'celebrate', tags: ['celebrate', 'party', 'congrats', 'win'], title: 'Party Confetti', url: 'https://i.giphy.com/g9582DNuQppxC.gif', preview: 'https://i.giphy.com/g9582DNuQppxC.gif' },
  { id: 'c2', category: 'celebrate', tags: ['dance', 'happy', 'party'], title: 'Happy Dance', url: 'https://i.giphy.com/blSTtZehjAZ8I.gif', preview: 'https://i.giphy.com/blSTtZehjAZ8I.gif' },
  { id: 'c3', category: 'celebrate', tags: ['cheers', 'champagne', 'leo'], title: 'Leo Cheers', url: 'https://i.giphy.com/BPJmthQ3YRwD6QqcVD.gif', preview: 'https://i.giphy.com/BPJmthQ3YRwD6QqcVD.gif' },

  // Coding
  { id: 'cd1', category: 'code', tags: ['code', 'developer', 'hacker', 'matrix'], title: 'Hacker Fast Typing', url: 'https://i.giphy.com/YQitE4YNQNahy.gif', preview: 'https://i.giphy.com/YQitE4YNQNahy.gif' },
  { id: 'cd2', category: 'code', tags: ['code', 'bug', 'working', 'magic'], title: 'It Works Why', url: 'https://i.giphy.com/ZVik7pBtu9dNS.gif', preview: 'https://i.giphy.com/ZVik7pBtu9dNS.gif' },
  { id: 'cd3', category: 'code', tags: ['code', 'git', 'push', 'coffee'], title: 'Coffee & Code', url: 'https://i.giphy.com/du3J3cXyzhj75IOgvA.gif', preview: 'https://i.giphy.com/du3J3cXyzhj75IOgvA.gif' },

  // Cats
  { id: 'ct1', category: 'cats', tags: ['cat', 'cute', 'typing', 'bongo'], title: 'Bongo Cat', url: 'https://i.giphy.com/ule4akeEDWA0.gif', preview: 'https://i.giphy.com/ule4akeEDWA0.gif' },
  { id: 'ct2', category: 'cats', tags: ['cat', 'vibing', 'headbob'], title: 'Vibing Cat', url: 'https://i.giphy.com/jpbnoe3UIa8TU8LM13.gif', preview: 'https://i.giphy.com/jpbnoe3UIa8TU8LM13.gif' },

  // Chill / Coffee
  { id: 'ch1', category: 'chill', tags: ['chill', 'coffee', 'fine', 'this is fine'], title: 'This is Fine', url: 'https://i.giphy.com/NTur7XlVDUdqM.gif', preview: 'https://i.giphy.com/NTur7XlVDUdqM.gif' },
  { id: 'ch2', category: 'chill', tags: ['chill', 'relax', 'sloth'], title: 'Sloth Chill', url: 'https://i.giphy.com/26xBI73gWquCBBCDe.gif', preview: 'https://i.giphy.com/26xBI73gWquCBBCDe.gif' }
];

export function WhatsAppGifPicker({ isOpen, onClose, onSelectGif }) {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const [selectedCategory, setSelectedCategory] = useState('trending');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredGifs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return CURATED_GIFS.filter(g =>
        g.title.toLowerCase().includes(q) ||
        g.tags.some(t => t.toLowerCase().includes(q))
      );
    }
    return CURATED_GIFS.filter(g => g.category === selectedCategory);
  }, [selectedCategory, searchQuery]);

  if (!isOpen) return null;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{
        position: 'absolute',
        bottom: '72px',
        left: '12px',
        right: '12px',
        maxWidth: '420px',
        height: '380px',
        background: isLight ? '#ffffff' : '#1f1f1f',
        border: isLight ? '1px solid #d1d5db' : '1px solid #333333',
        borderRadius: '16px',
        boxShadow: isLight ? '0 16px 36px rgba(15, 23, 42, 0.16)' : '0 16px 36px rgba(0, 0, 0, 0.6)',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 300,
        overflow: 'hidden'
      }}
    >
      {/* Header with Search & Close */}
      <div style={{ padding: '0.65rem 0.85rem', borderBottom: isLight ? '1px solid #e5e7eb' : '1px solid #2c2c2c', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <div style={{ flex: 1, position: 'relative', display: 'flex', alignItems: 'center' }}>
          <Search size={16} style={{ position: 'absolute', left: '10px', color: isLight ? '#6b7280' : '#8c8c8c' }} />
          <input
            type="text"
            placeholder="Search GIFs & reactions..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            autoFocus
            style={{
              width: '100%',
              background: isLight ? '#f1f3f4' : '#141414',
              border: isLight ? '1px solid #d1d5db' : '1px solid #333333',
              borderRadius: '20px',
              padding: '0.45rem 0.75rem 0.45rem 2rem',
              color: isLight ? '#1f1f1f' : '#ececec',
              fontSize: '0.85rem',
              outline: 'none'
            }}
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              style={{ position: 'absolute', right: '10px', background: 'none', border: 'none', color: isLight ? '#6b7280' : '#8c8c8c', cursor: 'pointer', padding: 0 }}
            >
              <X size={14} />
            </button>
          )}
        </div>
        <button
          onClick={onClose}
          style={{ background: 'none', border: 'none', color: isLight ? '#4b5563' : '#8c8c8c', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '4px' }}
        >
          <X size={20} />
        </button>
      </div>

      {/* Categories Bar (hidden during search) */}
      {!searchQuery && (
        <div style={{
          display: 'flex',
          gap: '0.35rem',
          padding: '0.5rem 0.75rem',
          overflowX: 'auto',
          borderBottom: isLight ? '1px solid #e5e7eb' : '1px solid #2c2c2c',
          scrollbarWidth: 'none'
        }}>
          {GIF_CATEGORIES.map(cat => {
            const Icon = cat.icon;
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  padding: '0.3rem 0.65rem',
                  borderRadius: '14px',
                  background: isSelected ? (isLight ? '#1f1f1f' : '#f1f3f5') : (isLight ? '#f1f3f4' : '#252525'),
                  color: isSelected ? (isLight ? '#ffffff' : '#141416') : (isLight ? '#374151' : '#d4d4d4'),
                  border: 'none',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  transition: 'all 0.15s ease'
                }}
              >
                <Icon size={13} />
                {cat.label}
              </button>
            );
          })}
        </div>
      )}

      {/* GIF Grid */}
      <div style={{
        flex: 1,
        padding: '0.65rem',
        overflowY: 'auto',
        display: 'grid',
        gridTemplateColumns: 'repeat(2, 1fr)',
        gap: '0.5rem',
        alignContent: 'start'
      }}>
        {filteredGifs.length === 0 ? (
          <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '2rem 1rem', color: isLight ? '#5f6368' : '#8c8c8c', fontSize: '0.85rem' }}>
            No GIFs found for "{searchQuery}". Try a different keyword!
          </div>
        ) : (
          filteredGifs.map(gif => (
            <div
              key={gif.id}
              onClick={() => {
                onSelectGif(gif.url);
                onClose();
              }}
              style={{
                position: 'relative',
                height: '110px',
                borderRadius: '10px',
                overflow: 'hidden',
                cursor: 'pointer',
                background: isLight ? '#f1f3f4' : '#141414',
                border: isLight ? '1px solid #e5e7eb' : '1px solid #2c2c2c',
                transition: 'transform 0.15s ease, box-shadow 0.15s ease'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'scale(1.03)';
                e.currentTarget.style.boxShadow = '0 6px 16px rgba(0, 0, 0, 0.4)';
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
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              <span style={{
                position: 'absolute',
                bottom: '4px',
                left: '6px',
                background: 'rgba(0, 0, 0, 0.75)',
                padding: '2px 6px',
                borderRadius: '4px',
                fontSize: '0.65rem',
                color: '#fff',
                fontWeight: 700
              }}>
                GIF
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
