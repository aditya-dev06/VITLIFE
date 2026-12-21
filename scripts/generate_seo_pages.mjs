import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SITE_ORIGIN,
  SEO_ROUTES,
  SEO_ALIASES,
  buildJsonLdGraph,
  getSeoRouteByPath
} from '../src/utils/seoRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const INDEX_HTML_PATH = path.join(DIST_DIR, 'index.html');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildFallbackHtml(route) {
  const highlightsHtml = (route.highlights || [])
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join('\n          ');

  const faqsHtml =
    Array.isArray(route.faqs) && route.faqs.length > 0
      ? `\n        <section>\n          <h2>Frequently Asked Questions</h2>\n${route.faqs
          .map(
            (faq) =>
              `          <h3>${escapeHtml(faq.q)}</h3>\n          <p>${escapeHtml(faq.a)}</p>`
          )
          .join('\n')}\n        </section>`
      : '';

  const navLinks = SEO_ROUTES.filter((r) => r.canonicalPath !== route.canonicalPath)
    .map(
      (r) =>
        `<li><a href="${r.canonicalPath}">${escapeHtml(r.label)}</a> — ${escapeHtml(r.title)}</li>`
    )
    .join('\n          ');

  return `<div class="seo-fallback" style="padding: 20px; font-family: sans-serif; max-width: 800px; margin: 0 auto; color: #333; line-height: 1.6;">
        <h1>${escapeHtml(route.heading)}</h1>
        <p>${escapeHtml(route.summary)}</p>
        <h2>Key Features</h2>
        <ul>
          ${highlightsHtml}
        </ul>${faqsHtml}
        <nav aria-label="VIT Life Sections">
          <h2>Explore All VIT Life Sections</h2>
          <ul>
            ${navLinks}
          </ul>
        </nav>
      </div>`;
}

function injectRouteSeo(baseHtml, route) {
  const canonicalUrl = `${SITE_ORIGIN}${route.canonicalPath}`;
  const escTitle = escapeHtml(route.title);
  const escDesc = escapeHtml(route.description);
  const escKeywords = escapeHtml(route.keywords);
  const jsonLd = JSON.stringify(buildJsonLdGraph(route), null, 2);

  let html = baseHtml;
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escTitle}</title>`);
  html = html.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escDesc}" />`
  );
  html = html.replace(
    /<meta\s+name="keywords"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="keywords" content="${escKeywords}" />`
  );
  html = html.replace(
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${canonicalUrl}" />`
  );
  html = html.replace(
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${canonicalUrl}" />`
  );
  html = html.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${escTitle}" />`
  );
  html = html.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${escDesc}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:url" content="${canonicalUrl}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${escTitle}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${escDesc}" />`
  );
  html = html.replace(
    /<script\s+id="vitlife-jsonld"\s+type="application\/ld\+json">[\s\S]*?<\/script>/i,
    `<script id="vitlife-jsonld" type="application/ld+json">\n${jsonLd}\n    </script>`
  );
  html = html.replace(
    /<div class="seo-fallback"[\s\S]*?<\/div>\s*<\/div>/i,
    `${buildFallbackHtml(route)}\n    </div>`
  );

  return html;
}

function main() {
  if (!fs.existsSync(INDEX_HTML_PATH)) {
    console.error(`[SEO Generator] Missing ${INDEX_HTML_PATH}. Run vite build first.`);
    process.exit(1);
  }

  const baseHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf-8');
  let generatedCount = 0;

  // 1. Update root and emit canonical route HTML files
  for (const route of SEO_ROUTES) {
    const rendered = injectRouteSeo(baseHtml, route);
    if (route.canonicalPath === '/') {
      fs.writeFileSync(INDEX_HTML_PATH, rendered, 'utf-8');
    } else {
      const slug = route.canonicalPath.replace(/^\/+/, '');
      const dir = path.join(DIST_DIR, slug);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'index.html'), rendered, 'utf-8');
    }
    generatedCount++;
  }

  // 2. Emit alias route HTML files pointing rel="canonical" to their canonical route
  for (const aliasPath of Object.keys(SEO_ALIASES)) {
    const targetRoute = getSeoRouteByPath(aliasPath);
    const rendered = injectRouteSeo(baseHtml, targetRoute);
    const slug = aliasPath.replace(/^\/+/, '');
    const dir = path.join(DIST_DIR, slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), rendered, 'utf-8');
    generatedCount++;
  }

  console.log(`[SEO Generator] Generated ${generatedCount} static SEO entry pages in dist/.`);
}

main();
