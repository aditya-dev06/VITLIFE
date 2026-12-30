import { useState, useMemo, useEffect, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  RotateCw,
  Check,
  RefreshCw,
  Shuffle,
  Plus,
  Trash2,
  Layers,
  Upload,
  Sparkles,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useToast } from '../hooks/useToast';
import {
  STARTER_FLASHCARDS,
  MAX_FLASHCARDS,
  loadFlashcards,
  saveFlashcards,
  createFlashcard,
  reviewFlashcard,
  parseBulkFlashcards,
  computeDeckStats,
  normalizeDeckName,
} from '../utils/flashcards';
import './FlashcardDeck.css';

export default function FlashcardDeck({ user }) {
  const { showToast } = useToast();
  const [cards, setCards] = useState(() => loadFlashcards());
  const [deckFilter, setDeckFilter] = useState('ALL');
  const [weakOnly, setWeakOnly] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showAddDrawer, setShowAddDrawer] = useState(false);
  const [addMode, setAddMode] = useState('single'); // 'single' | 'bulk'

  // Single card form
  const [newDeck, setNewDeck] = useState('DBMS');
  const [newFront, setNewFront] = useState('');
  const [newBack, setNewBack] = useState('');

  // Bulk import form
  const [bulkDeck, setBulkDeck] = useState('GENERAL');
  const [bulkText, setBulkText] = useState('');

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

  const persistCards = useCallback((nextCards) => {
    const capped = nextCards.slice(0, MAX_FLASHCARDS);
    setCards(capped);
    saveFlashcards(capped);
  }, []);

  const stats = useMemo(() => computeDeckStats(cards, deckFilter), [cards, deckFilter]);

  const visibleCards = useMemo(() => {
    return cards.filter((c) => {
      if (!c) return false;
      if (deckFilter !== 'ALL' && normalizeDeckName(c.deck) !== normalizeDeckName(deckFilter)) {
        return false;
      }
      if (weakOnly && c.mastered) return false;
      return true;
    });
  }, [cards, deckFilter, weakOnly]);

  const safeIdx = visibleCards.length > 0 ? Math.min(currentIdx, visibleCards.length - 1) : 0;
  const activeCard = visibleCards[safeIdx] || null;

  const handleSelectDeck = (nextDeck) => {
    setDeckFilter(nextDeck);
    setCurrentIdx(0);
    setIsFlipped(false);
  };

  const handlePrev = useCallback(() => {
    if (visibleCards.length === 0) return;
    setIsFlipped(false);
    setCurrentIdx((prev) => (prev - 1 + visibleCards.length) % visibleCards.length);
  }, [visibleCards.length]);

  const handleNext = useCallback(() => {
    if (visibleCards.length === 0) return;
    setIsFlipped(false);
    setCurrentIdx((prev) => (prev + 1) % visibleCards.length);
  }, [visibleCards.length]);

  const handleReview = useCallback((gotIt) => {
    if (!activeCard) return;
    const updatedCard = reviewFlashcard(activeCard, gotIt);
    setCards((prev) => {
      const next = prev.map((c) => (c.id === activeCard.id ? updatedCard : c));
      saveFlashcards(next);
      return next;
    });
    setIsFlipped(false);
    if (weakOnly && gotIt) {
      // Card leaves the weakOnly list automatically; clamp index gently
      setCurrentIdx((prev) => (visibleCards.length <= 1 ? 0 : prev % (visibleCards.length - 1)));
    } else if (visibleCards.length > 1) {
      setCurrentIdx((prev) => (prev + 1) % visibleCards.length);
    }
    showToast(gotIt ? 'Marked mastered!' : 'Queued for review', gotIt ? 'success' : 'info');
  }, [activeCard, weakOnly, visibleCards.length, showToast]);

  const handleShuffle = () => {
    if (cards.length < 2) return;
    const copy = [...cards];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    persistCards(copy);
    setCurrentIdx(0);
    setIsFlipped(false);
    showToast('Deck shuffled', 'info');
  };

  const handleDeleteCard = () => {
    if (!activeCard) return;
    const next = cards.filter((c) => c.id !== activeCard.id);
    persistCards(next);
    setIsFlipped(false);
    setCurrentIdx((prev) => Math.max(0, prev - (prev >= next.length ? 1 : 0)));
    showToast('Flashcard deleted', 'info');
  };

  const handleAddSingle = (e) => {
    e.preventDefault();
    const created = createFlashcard({ deck: newDeck, front: newFront, back: newBack });
    if (!created) {
      showToast('Please enter both front and back text.', 'error');
      return;
    }
    const next = [created, ...cards];
    persistCards(next);
    setDeckFilter(created.deck);
    setWeakOnly(false);
    setCurrentIdx(0);
    setIsFlipped(false);
    setNewFront('');
    setNewBack('');
    showToast(`Added card to ${created.deck}`, 'success');
  };

  const handleBulkImport = (e) => {
    e.preventDefault();
    const imported = parseBulkFlashcards(bulkText, bulkDeck);
    if (imported.length === 0) {
      showToast('No valid lines found. Use "Question :: Answer" per line.', 'error');
      return;
    }
    const next = [...imported, ...cards];
    persistCards(next);
    setDeckFilter(imported[0].deck);
    setWeakOnly(false);
    setCurrentIdx(0);
    setIsFlipped(false);
    setBulkText('');
    showToast(`Imported ${imported.length} card(s) into ${imported[0].deck}`, 'success');
  };

  const handleResetStarters = () => {
    const existingIds = new Set(cards.map((c) => c.id));
    const missing = STARTER_FLASHCARDS.filter((s) => !existingIds.has(s.id)).map((s) => ({ ...s }));
    if (missing.length === 0) {
      showToast('All starter deck cards are already present.', 'info');
      return;
    }
    persistCards([...cards, ...missing]);
    showToast(`Restored ${missing.length} starter card(s)`, 'success');
  };

  // Keyboard shortcuts: Space flips, ArrowLeft = Needs Review, ArrowRight = Got It!
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
        return;
      }
      if (!activeCard) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setIsFlipped((f) => !f);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleReview(false);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleReview(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeCard, handleReview]);

  return (
    <div className="fc-wrapper">
      {/* Header & Mastery Progress */}
      <div className="fc-top-bar">
        <div className="fc-kpi-card">
          <div className="fc-kpi-head">
            <span className="fc-kpi-label">
              <Layers size={14} /> {deckFilter === 'ALL' ? 'All Decks Mastery' : `${deckFilter} Mastery`}
            </span>
            <span className="fc-kpi-stat">
              Mastered <strong>{stats.mastered}</strong> / {stats.total} · {stats.masteryPct}%
            </span>
          </div>
          <div className="toolkit-progress-track">
            <div
              className="toolkit-progress-fill"
              style={{
                width: `${stats.masteryPct}%`,
                background: stats.masteryPct === 100 ? 'hsl(var(--success))' : 'hsl(var(--primary))',
              }}
            />
          </div>
        </div>

        <div className="fc-top-actions">
          <button
            type="button"
            className={`toolkit-btn ${weakOnly ? 'toolkit-btn-primary' : ''}`}
            onClick={() => {
              setWeakOnly((v) => !v);
              setCurrentIdx(0);
              setIsFlipped(false);
            }}
            aria-pressed={weakOnly}
          >
            <RefreshCw size={14} />
            Weak Only ({stats.needsReview})
          </button>
          <button type="button" className="toolkit-btn" onClick={handleShuffle}>
            <Shuffle size={14} />
            Shuffle
          </button>
          <button
            type="button"
            className={`toolkit-btn ${showAddDrawer ? 'toolkit-btn-primary' : ''}`}
            onClick={() => setShowAddDrawer((v) => !v)}
            aria-expanded={showAddDrawer}
          >
            <Plus size={14} />
            Add / Import
            {showAddDrawer ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>
      </div>

      {/* Deck Filter Pills */}
      <div className="fc-deck-pills" role="group" aria-label="Flashcard decks">
        <button
          type="button"
          className={`fc-deck-pill ${deckFilter === 'ALL' ? 'active' : ''}`}
          onClick={() => handleSelectDeck('ALL')}
        >
          All ({cards.length})
        </button>
        {stats.decks.map((d) => (
          <button
            key={d.name}
            type="button"
            className={`fc-deck-pill ${deckFilter === d.name ? 'active' : ''}`}
            onClick={() => handleSelectDeck(d.name)}
          >
            <span>{d.name}</span>
            <span className="fc-deck-meta">{d.mastered}/{d.count}</span>
          </button>
        ))}
      </div>

      {/* Collapsible Add Card / Bulk Import Drawer */}
      {showAddDrawer && (
        <div className="fc-drawer">
          <div className="fc-drawer-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={addMode === 'single'}
              className={`fc-drawer-tab ${addMode === 'single' ? 'active' : ''}`}
              onClick={() => setAddMode('single')}
            >
              <Plus size={13} /> Single Card
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={addMode === 'bulk'}
              className={`fc-drawer-tab ${addMode === 'bulk' ? 'active' : ''}`}
              onClick={() => setAddMode('bulk')}
            >
              <Upload size={13} /> Bulk Import
            </button>
            <button
              type="button"
              className="fc-reset-starters-btn"
              onClick={handleResetStarters}
            >
              <Sparkles size={12} /> Reset Starter Decks
            </button>
          </div>

          {addMode === 'single' ? (
            <form className="fc-form" onSubmit={handleAddSingle}>
              <div className="fc-form-row">
                <input
                  type="text"
                  className="toolkit-input"
                  list="fc-deck-suggestions"
                  placeholder="Deck / Course (e.g. DBMS)"
                  value={newDeck}
                  onChange={(e) => setNewDeck(e.target.value)}
                  maxLength={24}
                  aria-label="Flashcard deck name"
                  required
                />
                <datalist id="fc-deck-suggestions">
                  {timetableCodes.map((c) => (
                    <option key={c} value={c} />
                  ))}
                  <option value="DBMS" />
                  <option value="DSA" />
                  <option value="OS" />
                  <option value="CN" />
                </datalist>
              </div>
              <textarea
                className="toolkit-input fc-textarea"
                placeholder="Front — Question, term, or prompt..."
                value={newFront}
                onChange={(e) => setNewFront(e.target.value)}
                maxLength={280}
                rows={2}
                required
                aria-label="Flashcard front text"
              />
              <textarea
                className="toolkit-input fc-textarea"
                placeholder="Back — Concise answer, formula, or key distinction..."
                value={newBack}
                onChange={(e) => setNewBack(e.target.value)}
                maxLength={900}
                rows={3}
                required
                aria-label="Flashcard back text"
              />
              <div className="fc-form-actions">
                <button type="submit" className="toolkit-btn toolkit-btn-primary">
                  <Plus size={14} /> Save Flashcard
                </button>
              </div>
            </form>
          ) : (
            <form className="fc-form" onSubmit={handleBulkImport}>
              <input
                type="text"
                className="toolkit-input"
                placeholder="Target Deck (e.g. CSE2004)"
                value={bulkDeck}
                onChange={(e) => setBulkDeck(e.target.value)}
                maxLength={24}
                aria-label="Bulk import deck name"
                required
              />
              <textarea
                className="toolkit-input fc-textarea"
                placeholder={`Paste one card per line using :: or |\nExample:\nWhat is deadlock? :: Circular wait among processes\nTCP vs UDP | Reliable vs connectionless`}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                rows={4}
                required
                aria-label="Bulk import flashcards text"
              />
              <div className="fc-form-actions">
                <span className="fc-hint">Supports up to 50 cards per import.</span>
                <button type="submit" className="toolkit-btn toolkit-btn-primary">
                  <Upload size={14} /> Import Cards
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* 3D Flip Card Stage */}
      {!activeCard ? (
        <div className="fc-empty">
          <Layers size={34} style={{ opacity: 0.55 }} />
          <strong>
            {weakOnly ? 'All cards in this deck are mastered!' : 'No flashcards in this deck yet.'}
          </strong>
          <span>
            {weakOnly
              ? 'Switch off "Weak Only" to review mastered cards again, or add new cards.'
              : 'Use "Add / Import" above or click "Save Flashcard" inside Ask Me PYQ.'}
          </span>
        </div>
      ) : (
        <div className="fc-stage">
          <div className="fc-scene">
            <div
              role="button"
              tabIndex={0}
              className={`fc-card ${isFlipped ? 'is-flipped' : ''}`}
              onClick={() => setIsFlipped((f) => !f)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setIsFlipped((f) => !f);
                }
              }}
              aria-label={isFlipped ? 'Flashcard answer side. Click to flip to question.' : 'Flashcard question side. Click to flip to answer.'}
            >
              {/* Front Face */}
              <div className="fc-face fc-front">
                <div className="fc-face-head">
                  <span className="fc-badge">{activeCard.deck}</span>
                  <span className={`fc-status-chip ${activeCard.mastered ? 'mastered' : 'review'}`}>
                    {activeCard.mastered ? 'Mastered' : 'Needs Review'}
                  </span>
                  <span className="fc-counter">{safeIdx + 1} / {visibleCards.length}</span>
                </div>
                <div className="fc-face-body">
                  <span className="fc-side-label">QUESTION</span>
                  <p className="fc-text fc-text-front">{activeCard.front}</p>
                </div>
                <div className="fc-face-foot">
                  <span>Tap card or press Space to reveal answer</span>
                </div>
              </div>

              {/* Back Face */}
              <div className="fc-face fc-back">
                <div className="fc-face-head">
                  <span className="fc-badge">{activeCard.deck}</span>
                  <span className="fc-status-chip answer">Answer</span>
                  <span className="fc-counter">{safeIdx + 1} / {visibleCards.length}</span>
                </div>
                <div className="fc-face-body">
                  <span className="fc-side-label">ANSWER</span>
                  <p className="fc-text fc-text-back">{activeCard.back}</p>
                </div>
                <div className="fc-face-foot">
                  <span>Reviews: {activeCard.reviews || 0} · Streak: {activeCard.streak || 0}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Action Bar */}
          <div className="fc-controls">
            <button
              type="button"
              className="toolkit-btn fc-nav-btn"
              onClick={handlePrev}
              aria-label="Previous flashcard"
            >
              <ChevronLeft size={16} />
              <span className="fc-btn-label">Prev</span>
            </button>

            <button
              type="button"
              className="toolkit-btn toolkit-btn-danger fc-review-btn"
              onClick={() => handleReview(false)}
              title="Keyboard: Left Arrow"
            >
              <RefreshCw size={14} />
              <span>Needs Review</span>
            </button>

            <button
              type="button"
              className="toolkit-btn fc-flip-btn"
              onClick={() => setIsFlipped((f) => !f)}
              title="Keyboard: Space"
            >
              <RotateCw size={14} />
              <span>Flip</span>
            </button>

            <button
              type="button"
              className="toolkit-btn toolkit-btn-success fc-review-btn"
              onClick={() => handleReview(true)}
              title="Keyboard: Right Arrow"
            >
              <Check size={15} />
              <span>Got It!</span>
            </button>

            <button
              type="button"
              className="toolkit-btn fc-nav-btn"
              onClick={handleNext}
              aria-label="Next flashcard"
            >
              <span className="fc-btn-label">Next</span>
              <ChevronRight size={16} />
            </button>

            <button
              type="button"
              className="toolkit-btn fc-del-btn"
              onClick={handleDeleteCard}
              aria-label="Delete flashcard"
              title="Delete current card"
            >
              <Trash2 size={14} />
            </button>
          </div>
          <p className="fc-kbd-hint">Shortcuts: <kbd>Space</kbd> Flip · <kbd>←</kbd> Needs Review · <kbd>→</kbd> Got It!</p>
        </div>
      )}
    </div>
  );
}
