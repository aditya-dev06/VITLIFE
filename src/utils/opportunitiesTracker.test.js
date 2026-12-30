import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseOpportunityDeadline,
  computeTrackerCounts,
  filterAndSortOpportunities,
} from './opportunitiesTracker.js';

const NOW = new Date(2026, 11, 30, 10, 0, 0).getTime(); // Dec 30, 2026

test('parseOpportunityDeadline classifies rolling, expired, closing, soon, and active dates', () => {
  assert.equal(parseOpportunityDeadline('Rolling', NOW).urgency, 'rolling');
  assert.equal(parseOpportunityDeadline('', NOW).label, 'Rolling');

  const today = parseOpportunityDeadline('2026-12-30', NOW);
  assert.equal(today.urgency, 'closing');
  assert.equal(today.label, 'Due Today');

  const closing = parseOpportunityDeadline('2027-01-01', NOW);
  assert.equal(closing.urgency, 'closing');
  assert.equal(closing.daysLeft, 2);

  const soon = parseOpportunityDeadline('Jan 7, 2027', NOW);
  assert.equal(soon.urgency, 'soon');
  assert.equal(soon.daysLeft, 8);

  const active = parseOpportunityDeadline('2027-02-15', NOW);
  assert.equal(active.urgency, 'active');

  const expired = parseOpportunityDeadline('2026-12-20', NOW);
  assert.equal(expired.urgency, 'expired');
  assert.equal(expired.label, 'Expired');
});

test('computeTrackerCounts scopes counts to active opportunities when provided', () => {
  const opps = [{ id: '1' }, { id: '2' }, { id: '3' }];
  const tracker = { '1': 'saved', '2': 'applied', '3': 'offer', stale_id: 'interview', bad: 'unknown' };

  assert.deepEqual(computeTrackerCounts(tracker, opps), {
    totalTracked: 3,
    saved: 1,
    applied: 1,
    interview: 0,
    offer: 1,
  });
});

test('filterAndSortOpportunities supports tabs, stages, tags, ending_soon, and tracked_first', () => {
  const opps = [
    { id: 'h1', title: 'Hackathon Alpha', organization: 'Org A', description: 'AI', type: 'hackathon', tags: ['Python', 'AI'], deadline: '2027-01-02', matchScore: 80 },
    { id: 'i1', title: 'Summer Intern', organization: 'Org B', description: 'Backend', type: 'internship', tags: ['Node'], deadline: 'Rolling', matchScore: 95 },
    { id: 'c1', title: 'Cloud Cert', organization: 'Org C', description: 'AWS', type: 'certificate', tags: ['Cloud', 'Python'], deadline: '2026-12-10', matchScore: 88 },
    { id: 'i2', title: 'ML Intern', organization: 'Org D', description: 'Models', type: 'internship', tags: ['Python'], deadline: '2027-01-20', matchScore: 90 },
  ];
  const tracker = { i2: 'offer', h1: 'saved' };

  // Ending soonest: dated upcoming first -> rolling -> expired
  const soonSorted = filterAndSortOpportunities(opps, { sortBy: 'ending_soon', nowMs: NOW });
  assert.deepEqual(soonSorted.map((o) => o.id), ['h1', 'i2', 'i1', 'c1']);

  // Tracked first: offer > saved > untracked (by matchScore)
  const trackedSorted = filterAndSortOpportunities(opps, { sortBy: 'tracked_first', trackerMap: tracker, nowMs: NOW });
  assert.deepEqual(trackedSorted.map((o) => o.id), ['i2', 'h1', 'i1', 'c1']);

  // Tag filter + tab filter
  const pythonInterns = filterAndSortOpportunities(opps, { tab: 'internships', tagFilter: 'python', nowMs: NOW });
  assert.deepEqual(pythonInterns.map((o) => o.id), ['i2']);

  // Tracked tab + stageFilter
  const savedOnly = filterAndSortOpportunities(opps, { tab: 'tracked', stageFilter: 'saved', trackerMap: tracker, nowMs: NOW });
  assert.deepEqual(savedOnly.map((o) => o.id), ['h1']);
});
