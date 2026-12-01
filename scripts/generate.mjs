// Generates the static content pages, sitemap.xml and robots.txt from
// content/pages.js. Runs automatically before `npm run dev` and `npm run build`.
//
//   node scripts/generate.mjs          (dev: links to the tool stay relative)
//   node scripts/generate.mjs --prod   (build: links point at appUrl if configured)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../site.config.js';
import { home, pages, privacy, trust } from '../content/pages.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const prod = process.argv.includes('--prod');

const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ''; } };
const trim = (u) => u.replace(/\/+$/, '');
const siteHost = hostOf(config.siteUrl);
const appHost = hostOf(config.appUrl);
const configured = siteHost && appHost && siteHost !== appHost && !/example\.com$/.test(siteHost + appHost);
if (prod && !configured) {
  console.warn('\n[generate] site.config.js still uses example.com (or the same host twice).');
  console.warn('[generate] Links to the tool stay relative. Set siteUrl and appUrl before going live.\n');
}
const APP = prod && configured ? trim(config.appUrl) : '';
const SITE = trim(config.siteUrl);

// Vercel Web Analytics (cookie-free page views). Content pages only: the
// signing tool never loads it. Added only to production builds, because the
// script exists only on Vercel's servers.
const ANALYTICS = prod
  ? `<script>window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };</script>
  <script defer src="/_vercel/insights/script.js"></script>`
  : '';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fill = (html) => html.replaceAll('{{APP}}', APP);
const all = [home, ...pages, privacy, ...trust];
const byPath = Object.fromEntries(all.map((p) => [p.path, p]));

const ICON = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21c3-1 5-3 7-6l7-9a2 2 0 0 1 3 3l-9 7c-3 2-5 4-6 7"/><path d="M14 7l3 3"/></svg>';

function cta(label = 'Sign a document \u2014 free') {
  return `<a class="btn btn-primary btn-lg" href="${APP}/sign-pdf/" data-app-href="/sign-pdf/">${esc(label)}</a>`;
}

function typeChips() {
  const types = [['PDF', 'pdf'], ['Word', 'word'], ['JPG', 'img'], ['PNG', 'img'], ['WebP', 'img']];
  return `<ul class="type-chips" aria-label="Supported file types">${types.map(([t, k]) => `<li class="chip-${k}">${t}</li>`).join('')}</ul>`;
}

function ad(slot) {
  return `<div class="ad-slot" data-ad-slot="${slot}"></div>`;
}

function faqBlock(faq) {
  if (!faq?.length) return '';
  return `<section class="faq"><h2>Questions</h2>${faq.map((f) => `<details><summary>${esc(f.q)}</summary><p>${fill(f.a)}</p></details>`).join('')}</section>`;
}

function stepsBlock(steps) {
  if (!steps?.length) return '';
  return `<section><h2>How to do it</h2><ol class="howto">${steps.map((s) => `<li>${fill(s)}</li>`).join('')}</ol></section>`;
}

function relatedBlock(paths) {
  const items = (paths || []).map((p) => byPath[p]).filter(Boolean);
  if (!items.length) return '';
  return `<section class="related"><h2>Related</h2><ul>${items.map((p) => `<li><a href="${p.path}">${esc(p.h1)}</a><span>${esc(p.description)}</span></li>`).join('')}</ul></section>`;
}

function jsonLd(obj) {
  return `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
}

function faqLd(faq) {
  if (!faq?.length) return '';
  return jsonLd({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a.replace(/\{\{APP\}\}/g, APP) } })),
  });
}

function layout(page, body, extraHead = '') {
  const url = SITE + page.path;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(page.title)}</title>
  <meta name="description" content="${esc(page.description)}" />
  <link rel="canonical" href="${esc(url)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="${esc(config.name)}" />
  <meta property="og:title" content="${esc(page.title)}" />
  <meta property="og:description" content="${esc(page.description)}" />
  <meta property="og:url" content="${esc(url)}" />
  <meta name="twitter:card" content="summary" />
  <meta name="theme-color" content="#2741C4" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@500;600;700&display=swap" rel="stylesheet" />
  ${extraHead}
  ${ANALYTICS}
  <script type="module" src="/src/site.js"></script>
</head>
<body class="site">
  <!-- Generated from content/pages.js by scripts/generate.mjs. Do not edit by hand. -->
  <header class="app-header">
    <div class="wrap header-row">
      <a class="logo" href="/">${ICON}<span>${esc(config.name)}</span></a>
      <nav class="nav">
        <a href="${APP}/sign-pdf/" data-app-href="/sign-pdf/">Sign a document</a>
        <a href="${APP}/verify-pdf/" data-app-href="/verify-pdf/">Verify</a>
        <a href="/guides/electronic-vs-digital-signature/">Guides</a>
      </nav>
      <a class="btn btn-primary" href="${APP}/sign-pdf/" data-app-href="/sign-pdf/">Sign a document \u2014 free</a>
    </div>
  </header>
  <main>
${body}
  </main>
  <footer class="site-footer">
    <div class="wrap footer-row">
      <div class="footer-brand"><a class="logo" href="/">${ICON}<span>${esc(config.name)}</span></a><p class="small muted">Sign PDFs, Word files and images privately in your browser. Your files are never uploaded.</p></div>
      <nav class="footer-links" aria-label="Footer">
        <a href="${APP}/sign-pdf/" data-app-href="/sign-pdf/">Sign a document</a>
        <a href="${APP}/verify-pdf/" data-app-href="/verify-pdf/">Verify a signed PDF</a>
        ${pages.map((p) => `<a href="${p.path}">${esc(p.nav)}</a>`).join('\n        ')}
        <a href="/about/">About</a>
        <a href="/contact/">Contact</a>
        <a href="${privacy.path}">Privacy</a>
        <a href="/terms/">Terms</a>
      </nav>
    </div>
  </footer>
</body>
</html>
`;
}

function renderHome(p) {
  const body = `    <section class="wrap hero-band">
      <div class="hero-text">
        <h1>${esc(p.h1)}</h1>
        <p>${fill(p.lead)}</p>
        <div class="row">${cta()}</div>
        ${typeChips()}
        <ul class="ticks"><li>No upload</li><li>No account</li><li>No watermark</li><li>Works offline</li></ul>
      </div>
    </section>
    <section class="wrap">
      <h2>How it works</h2>
      <ol class="steps">${p.steps.map((s, i) => `<li><b>Step ${i + 1}</b><span>${fill(s)}</span></li>`).join('')}</ol>
    </section>
    <div class="wrap">${ad('home-mid')}</div>
    <section class="wrap">
      <h2>Features</h2>
      <div class="feature-grid">${p.features.map(([t, d]) => `<div class="feature"><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join('')}</div>
    </section>
    <div class="wrap">${relatedBlock(p.related)}${faqBlock(p.faq)}</div>
    <div class="wrap">${ad('home-bottom')}</div>
    <div class="wrap"><section class="cta-band"><h2>Ready to sign?</h2><p class="muted">Free, private, and done in under a minute.</p>${cta()}</section></div>`;
  const ld = jsonLd({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: config.name,
    url: SITE + '/',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Any (web browser)',
    description: p.description,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  }) + faqLd(p.faq);
  return layout(p, body, ld);
}

function renderArticle(p, { ads = true } = {}) {
  const sections = p.sections.map((s, i) => {
    const sec = `<section><h2>${esc(s.h2)}</h2>${fill(s.html)}</section>`;
    return i === 0 && ads ? sec + ad('article-mid') : sec;
  }).join('\n');
  const body = `    <article class="wrap article">
      <header class="article-head">
        <p class="crumbs"><a href="/">${esc(config.name)}</a> \u203a ${esc(p.nav || p.h1)}</p>
        <h1>${esc(p.h1)}</h1>
        <p class="lead">${fill(p.lead)}</p>
        ${ads ? `<div class="row">${cta(p.cta)}</div>${typeChips()}` : ''}
      </header>
      ${stepsBlock(p.steps)}
      ${sections}
      ${faqBlock(p.faq)}
      ${ads ? `<section class="cta-band small-band"><h2>Sign your document now</h2><p class="muted">Free and private. Your file never leaves your device.</p>${cta(p.cta)}</section>` : ''}
      ${relatedBlock(p.related)}
      ${ads ? ad('article-bottom') : ''}
    </article>`;
  return layout(p, body, faqLd(p.faq));
}

function write(rel, content) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

const outputs = [['index.html', renderHome(home)]];
// Always forward slashes (works on Windows too, and Vite expects them).
const entry = (urlPath) => `${urlPath.replace(/^\/+/, '')}index.html`;
for (const p of pages) outputs.push([entry(p.path), renderArticle(p)]);
outputs.push([entry(privacy.path), renderArticle(privacy, { ads: false })]);
for (const p of trust) outputs.push([entry(p.path), renderArticle(p, { ads: false })]);
for (const [rel, html] of outputs) write(rel, html);

const today = new Date().toISOString().slice(0, 10);
write('public/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${all.map((p) => `  <url><loc>${esc(SITE + p.path)}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`);
write('public/robots.txt', `User-agent: *
Allow: /

Sitemap: ${SITE}/sitemap.xml
`);

// Used by vite.config.js to know every HTML entry.
write('content/.generated.json', JSON.stringify(outputs.map(([rel]) => rel), null, 2));
console.log(`[generate] ${outputs.length} pages, sitemap.xml, robots.txt (${prod ? 'prod' : 'dev'} links)`);
