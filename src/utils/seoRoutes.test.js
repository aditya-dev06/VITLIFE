import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SITE_ORIGIN,
  SEO_ROUTES,
  SEO_ALIASES,
  normalizePathname,
  getSeoRouteByPath,
  getSeoRouteByTab,
  isPublicContentPath,
  buildJsonLdGraph
} from './seoRoutes.js';

test('SEO_ROUTES defines unique canonical paths, titles, and bounded descriptions', () => {
  const seenPaths = new Set();
  const seenTitles = new Set();

  for (const route of SEO_ROUTES) {
    assert.ok(route.canonicalPath.startsWith('/'), `Invalid path: ${route.canonicalPath}`);
    assert.equal(seenPaths.has(route.canonicalPath), false, `Duplicate path: ${route.canonicalPath}`);
    assert.equal(seenTitles.has(route.title), false, `Duplicate title: ${route.title}`);
    assert.ok(route.title.length >= 25 && route.title.length <= 75, `Title length out of bounds (${route.title.length}): ${route.title}`);
    assert.ok(route.description.length >= 80 && route.description.length <= 185, `Description length out of bounds (${route.description.length}): ${route.canonicalPath}`);
    seenPaths.add(route.canonicalPath);
    seenTitles.add(route.title);
  }
});

test('normalizePathname and alias lookups consolidate duplicate URLs cleanly', () => {
  assert.equal(normalizePathname('/PYQ-HUB/'), '/pyq-hub');
  assert.equal(normalizePathname('/cabins?ref=google#top'), '/cabins');
  assert.equal(normalizePathname('/'), '/');

  assert.equal(getSeoRouteByPath('/cabins').canonicalPath, '/faculty-directory');
  assert.equal(getSeoRouteByPath('/community').canonicalPath, '/pyq-hub');
  assert.equal(getSeoRouteByPath('/gpa-calculator').canonicalPath, '/toolkit');
  assert.equal(getSeoRouteByPath('/attendance-calculator').canonicalPath, '/toolkit');
  assert.equal(getSeoRouteByPath('/dashboard').canonicalPath, '/');
  assert.equal(getSeoRouteByPath('/campus-life').canonicalPath, '/events');
  assert.equal(getSeoRouteByPath('/recruitments').canonicalPath, '/clubs');
  assert.equal(getSeoRouteByPath('/unknown-page').canonicalPath, '/');

  for (const [alias, target] of Object.entries(SEO_ALIASES)) {
    assert.equal(getSeoRouteByPath(alias).canonicalPath, target);
  }
});

test('getSeoRouteByTab maps app tabs to primary canonical SEO routes', () => {
  assert.equal(getSeoRouteByTab('community').canonicalPath, '/pyq-hub');
  assert.equal(getSeoRouteByTab('faculty').canonicalPath, '/faculty-directory');
  assert.equal(getSeoRouteByTab('campus').canonicalPath, '/events');
  assert.equal(getSeoRouteByTab('marketplace').canonicalPath, '/marketplace');
  assert.equal(getSeoRouteByTab('toolkit').canonicalPath, '/toolkit');
  assert.equal(getSeoRouteByTab('dashboard').canonicalPath, '/');
});

test('isPublicContentPath keeps root on login screen while allowing deep SEO routes', () => {
  assert.equal(isPublicContentPath('/'), false);
  assert.equal(isPublicContentPath('/dashboard'), false);
  assert.equal(isPublicContentPath('/does-not-exist'), false);
  assert.equal(isPublicContentPath('/pyq-hub'), true);
  assert.equal(isPublicContentPath('/mess-menu'), true);
  assert.equal(isPublicContentPath('/faculty-directory'), true);
  assert.equal(isPublicContentPath('/cabins'), true);
  assert.equal(isPublicContentPath('/toolkit'), true);
  assert.equal(isPublicContentPath('/gpa-calculator'), true);
});

test('buildJsonLdGraph generates valid Schema.org graph with BreadcrumbList and optional FAQPage', () => {
  const homeGraph = buildJsonLdGraph(getSeoRouteByPath('/'));
  assert.equal(homeGraph['@context'], 'https://schema.org');
  const types = new Set(homeGraph['@graph'].map((node) => node['@type']));
  assert.ok(types.has('Organization'));
  assert.ok(types.has('WebSite'));
  assert.ok(types.has('WebApplication'));
  assert.ok(types.has('BreadcrumbList'));
  assert.ok(types.has('FAQPage'));

  const pyqGraph = buildJsonLdGraph(getSeoRouteByPath('/pyq-hub'));
  const breadcrumb = pyqGraph['@graph'].find((n) => n['@type'] === 'BreadcrumbList');
  assert.equal(breadcrumb.itemListElement.length, 2);
  assert.equal(breadcrumb.itemListElement[1].item, `${SITE_ORIGIN}/pyq-hub`);

  const eventsGraph = buildJsonLdGraph(getSeoRouteByPath('/events'));
  assert.equal(eventsGraph['@graph'].some((n) => n['@type'] === 'FAQPage'), false);
});
