import { useState, useMemo, useEffect, useRef } from 'react';
import {
  Bookmark,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  Inbox,
  Search,
  Send,
  Trophy,
  X,
} from 'lucide-react';
import { InputGroup, InputGroupAddon, InputGroupInput } from './ui/InputGroup';
import { useToast } from '../hooks/useToast';
import {
  OPP_STAGES,
  parseOpportunityDeadline,
  computeTrackerCounts,
  filterAndSortOpportunities,
  loadOpportunityTracker,
  saveOpportunityTracker,
} from '../utils/opportunitiesTracker';
import './Opportunities.css';

const sanitizeUrl = (url) => {
  if (!url) return '#';
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return '#';
};

const STAGE_META = [
  { id: 'saved', label: 'Saved', Icon: Bookmark },
  { id: 'applied', label: 'Applied', Icon: Send },
  { id: 'interview', label: 'Interviews', Icon: Briefcase },
  { id: 'offer', label: 'Offers', Icon: Trophy },
];

const Opportunities = ({ user, initialOpportunities = [], lastUpdated }) => {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState('all');
  const [stageFilter, setStageFilter] = useState('all');
  const [tagFilter, setTagFilter] = useState('');
  const [sortBy, setSortBy] = useState('best_match');
  const [searchQuery, setSearchQuery] = useState('');
  const [trackerMap, setTrackerMap] = useState(() => loadOpportunityTracker());
  const [visibleChunkCount, setVisibleChunkCount] = useState(18);
  const sentinelRef = useRef(null);

  const resetVisibleCount = () => setVisibleChunkCount(18);

  const updateStage = (oppId, nextStage) => {
    setTrackerMap((prev) => {
      const next = { ...prev };
      if (!nextStage || !OPP_STAGES.includes(nextStage)) {
        delete next[oppId];
      } else {
        next[oppId] = nextStage;
      }
      saveOpportunityTracker(next);
      return next;
    });
    if (nextStage) {
      showToast(`Moved to ${nextStage.charAt(0).toUpperCase() + nextStage.slice(1)}`, 'success');
    } else {
      showToast('Removed from tracker', 'info');
    }
  };

  const toggleBookmark = (oppId) => {
    const curr = trackerMap[oppId];
    if (curr) {
      updateStage(oppId, '');
    } else {
      updateStage(oppId, 'saved');
    }
  };

  const trackerCounts = useMemo(
    () => computeTrackerCounts(trackerMap, initialOpportunities),
    [trackerMap, initialOpportunities]
  );

  const sortedOpps = useMemo(
    () =>
      filterAndSortOpportunities(initialOpportunities, {
        tab: activeTab,
        stageFilter,
        search: searchQuery,
        tagFilter,
        sortBy,
        trackerMap,
      }),
    [initialOpportunities, activeTab, stageFilter, searchQuery, tagFilter, sortBy, trackerMap]
  );

  const visibleOpps = useMemo(() => {
    return sortedOpps.slice(0, visibleChunkCount);
  }, [sortedOpps, visibleChunkCount]);

  // Auto-load next chunk when scrolling near end
  useEffect(() => {
    if (!sentinelRef.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && visibleChunkCount < sortedOpps.length) {
        setVisibleChunkCount((prev) => prev + 18);
      }
    }, { threshold: 0.1 });

    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [visibleChunkCount, sortedOpps.length]);

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    try {
      const normalizedStr = /T\d{2}:\d{2}/.test(dateStr) ? dateStr : dateStr.replace(/-/g, '/');
      const d = new Date(normalizedStr);
      if (isNaN(d.getTime())) {
        return dateStr;
      }
      return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
      return dateStr;
    }
  };

  return (
    <div>
      <div className="section-header">
        <h1 className="section-title">Daily Opportunities Hub</h1>
        <p className="section-subtitle">
          {user && !user.isGuest
            ? 'Real-time curated hackathons, internships, courses, and certifications matching your profile.'
            : 'Curated hackathons, internships, courses, and certifications for VIT Bhopal students.'}
        </p>
        {lastUpdated && (
          <span className="opp-sync-line">
            <Calendar size={13} /> Database synced daily at 10 AM. Last updated: {formatDate(lastUpdated)}
          </span>
        )}
      </div>

      {/* Interactive Application Pipeline KPI Strip */}
      <div className="opp-pipeline-strip" role="group" aria-label="Application pipeline stages">
        {STAGE_META.map(({ id, label, Icon }) => {
          const active = stageFilter === id;
          return (
            <button
              key={id}
              type="button"
              className={`opp-pipeline-card stage-${id} ${active ? 'active' : ''}`}
              aria-pressed={active}
              onClick={() => {
                setStageFilter((prev) => (prev === id ? 'all' : id));
                setActiveTab('all');
                resetVisibleCount();
              }}
            >
              <div className="opp-pipeline-meta">
                <span className="opp-pipeline-label">{label}</span>
                <span className="opp-pipeline-count">{trackerCounts[id] || 0}</span>
              </div>
              <Icon size={18} strokeWidth={1.75} style={{ opacity: active ? 1 : 0.6 }} />
            </button>
          );
        })}
      </div>

      {/* Grid Controls */}
      <div className="opp-controls">
        <div className="opp-tabs" role="tablist" aria-label="Filter opportunities by category">
          <button
            role="tab"
            aria-selected={activeTab === 'all'}
            className={`opp-tab ${activeTab === 'all' ? 'active' : ''}`}
            onClick={() => { setActiveTab('all'); resetVisibleCount(); }}
          >
            All
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'tracked'}
            className={`opp-tab ${activeTab === 'tracked' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('tracked');
              setStageFilter('all');
              resetVisibleCount();
            }}
          >
            My Tracker ({trackerCounts.totalTracked})
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'hackathons'}
            className={`opp-tab ${activeTab === 'hackathons' ? 'active' : ''}`}
            onClick={() => { setActiveTab('hackathons'); resetVisibleCount(); }}
          >
            Hackathons
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'internships'}
            className={`opp-tab ${activeTab === 'internships' ? 'active' : ''}`}
            onClick={() => { setActiveTab('internships'); resetVisibleCount(); }}
          >
            Internships
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'courses'}
            className={`opp-tab ${activeTab === 'courses' ? 'active' : ''}`}
            onClick={() => { setActiveTab('courses'); resetVisibleCount(); }}
          >
            Courses &amp; Certs
          </button>
        </div>

        <div className="opp-search-sort-row">
          <div className="search-box" style={{ padding: 0, background: 'transparent', border: 'none', flex: '1 1 260px' }}>
            <InputGroup style={{ maxWidth: '100%' }}>
              <InputGroupAddon align="inline-start">
                <Search size={16} />
              </InputGroupAddon>
              <InputGroupInput
                type="text"
                placeholder="Search opportunities (e.g., Python, remote, hackathon)..."
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); resetVisibleCount(); }}
                aria-label="Search opportunities by keyword, skill, or organization"
              />
              {searchQuery && (
                <InputGroupAddon align="inline-end">
                  <button type="button" onClick={() => { setSearchQuery(''); resetVisibleCount(); }} title="Clear search" aria-label="Clear search">
                    <X size={14} />
                  </button>
                </InputGroupAddon>
              )}
            </InputGroup>
          </div>

          <select
            className="opp-sort-select"
            value={sortBy}
            onChange={(e) => { setSortBy(e.target.value); resetVisibleCount(); }}
            aria-label="Sort opportunities"
          >
            <option value="best_match">Sort: Best Match</option>
            <option value="ending_soon">Sort: Ending Soonest</option>
            <option value="tracked_first">Sort: Tracked First</option>
          </select>
        </div>
      </div>

      {/* Active filter chips */}
      {(tagFilter || stageFilter !== 'all') && (
        <div className="opp-active-filters">
          {stageFilter !== 'all' && (
            <button
              type="button"
              className="opp-filter-chip"
              onClick={() => { setStageFilter('all'); resetVisibleCount(); }}
            >
              <CheckCircle2 size={12} />
              Stage: {stageFilter.charAt(0).toUpperCase() + stageFilter.slice(1)}
              <X size={12} />
            </button>
          )}
          {tagFilter && (
            <button
              type="button"
              className="opp-filter-chip"
              onClick={() => { setTagFilter(''); resetVisibleCount(); }}
            >
              Tag: {tagFilter}
              <X size={12} />
            </button>
          )}
        </div>
      )}

      {/* Opportunities Grid */}
      {sortedOpps.length > 0 ? (
        <>
          <div className="opp-grid">
            {visibleOpps.map((opp) => {
              const stage = trackerMap[opp.id] || '';
              const deadlineInfo = parseOpportunityDeadline(opp.deadline);
              const tags = Array.isArray(opp.tags) ? opp.tags : [];

              return (
                <div key={opp.id} className="glass-panel opp-card">
                  <div className="opp-card-header">
                    <span className="opp-org">{opp.organization}</span>
                    <div className="opp-card-actions-right">
                      {user && !user.isGuest && (
                        <span className={`opp-match ${opp.matchScore >= 95 ? 'high' : ''}`}>
                          {opp.matchScore}% Match
                        </span>
                      )}
                      <button
                        type="button"
                        className={`opp-bookmark-btn ${stage ? 'saved' : ''}`}
                        onClick={() => toggleBookmark(opp.id)}
                        aria-label={stage ? `Remove ${opp.title} from tracker` : `Save ${opp.title}`}
                        aria-pressed={Boolean(stage)}
                        title={stage ? `Tracked (${stage})` : 'Save to tracker'}
                      >
                        <Bookmark size={14} fill={stage ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                  </div>

                  <h3 className="opp-title">{opp.title}</h3>
                  <p className="opp-description">{opp.description}</p>

                  <div className="opp-tags">
                    {tags.map((tag, i) => {
                      const isTagActive = tagFilter && tag.toLowerCase() === tagFilter.toLowerCase();
                      return (
                        <button
                          key={i}
                          type="button"
                          className={`opp-tag opp-tag-btn ${isTagActive ? 'active' : ''}`}
                          onClick={() => { setTagFilter(isTagActive ? '' : tag); resetVisibleCount(); }}
                          title={`Filter by ${tag}`}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>

                  <div className="opp-meta">
                    <span className={`opp-deadline-pill urgency-${deadlineInfo.urgency}`}>
                      {deadlineInfo.urgency === 'closing' ? <Clock size={11} /> : <Calendar size={11} />}
                      {deadlineInfo.label}
                    </span>

                    <div className="opp-meta-controls">
                      <select
                        className={`opp-stage-select ${stage ? `stage-${stage}` : ''}`}
                        value={stage}
                        onChange={(e) => updateStage(opp.id, e.target.value)}
                        aria-label={`Application stage for ${opp.title}`}
                      >
                        <option value="">Track...</option>
                        <option value="saved">Saved</option>
                        <option value="applied">Applied</option>
                        <option value="interview">Interview</option>
                        <option value="offer">Offer</option>
                      </select>

                      <a
                        href={sanitizeUrl(opp.link)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-secondary"
                        style={{ padding: '0.38rem 0.78rem', fontSize: '0.78rem' }}
                      >
                        Apply / View
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Infinite Scroll Sentinel & Load More button */}
          {visibleChunkCount < sortedOpps.length && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem', marginTop: '2rem', marginBottom: '1.5rem' }}>
              <div ref={sentinelRef} style={{ height: '20px', width: '100%' }} />
              <button
                className="pyq-load-more-btn"
                onClick={() => setVisibleChunkCount((prev) => prev + 18)}
                style={{
                  padding: '0.65rem 1.6rem',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, hsla(var(--primary) / 0.15), hsla(var(--primary) / 0.05))',
                  border: '1px solid hsla(var(--primary) / 0.3)',
                  color: 'hsl(var(--primary))',
                  fontWeight: '700',
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  transition: 'all 0.2s ease',
                  boxShadow: '0 4px 16px hsla(var(--primary) / 0.12)'
                }}
              >
                <span>Show More Opportunities ({sortedOpps.length - visibleChunkCount} remaining)</span>
                <span>↓</span>
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="glass-panel opp-empty-state">
          <Inbox size={32} style={{ opacity: 0.55 }} />
          <span>No opportunities found matching your criteria. Try relaxing your filters.</span>
          {(tagFilter || stageFilter !== 'all' || activeTab === 'tracked' || searchQuery) && (
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '0.45rem 0.9rem', fontSize: '0.8rem' }}
              onClick={() => {
                setActiveTab('all');
                setStageFilter('all');
                setTagFilter('');
                setSearchQuery('');
                resetVisibleCount();
              }}
            >
              Reset Filters
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default Opportunities;
