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
import { toolGroups, comingSoon, toolsPage, ICONS as TOOL_ICONS } from '../content/tools.js';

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
const all = [home, toolsPage, ...pages, privacy, ...trust];
const byPath = Object.fromEntries(all.map((p) => [p.path, p]));

const ICON = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21c3-1 5-3 7-6l7-9a2 2 0 0 1 3 3l-9 7c-3 2-5 4-6 7"/><path d="M14 7l3 3"/></svg>';

function cta(label = 'Sign a document \u2014 free', app = '/sign-pdf/') {
  return `<a class="btn btn-primary btn-lg" href="${APP}${app}" data-app-href="${app}">${esc(label)}</a>`;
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

const toolLink = (cls, inner, href) => `<a class="${cls}" href="${APP}${href}" data-app-href="${href}">${inner}</a>`;
const smallIcon = (k) => TOOL_ICONS[k].replace('width="22" height="22"', 'width="16" height="16"');

function toolsMenu() {
  const cols = toolGroups.map(([g, items]) => `<div class="tools-col"><span class="eyebrow">${esc(g)}</span>${items.map(([k, tone, name, , href]) => toolLink('', `<span class="ticon sm ${tone}">${smallIcon(k)}</span>${esc(name)}`, href)).join('')}</div>`).join('');
  return `<div class="tools-dd">
          <button type="button" class="tools-dd-btn" aria-haspopup="true">Tools <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
          <div class="tools-menu" role="menu"><div class="tools-cols">${cols}</div><a class="tools-all" href="/tools/">See all tools &rarr;</a></div>
        </div>`;
}

function toolCard([k, tone, name, line, href, isNew]) {
  return toolLink('tool-card', `<span class="ticon ${tone}">${TOOL_ICONS[k]}</span><span class="tool-card-text"><b>${esc(name)}${isNew ? '<span class="new">New</span>' : ''}</b><span>${esc(line)}</span></span>`, href);
}

function renderTools(p) {
  const groups = toolGroups.map(([g, items]) => `      <section class="tools-group">
        <h2>${esc(g)}</h2>
        <div class="tools-grid">${items.map(toolCard).join('')}</div>
      </section>`).join('\n');
  const body = `    <section class="hp-hero tools-hero">
      <div class="wrap tools-hero-inner">
        <span class="hp-pill"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg> Nothing is uploaded. Ever.</span>
        <h1>${esc(p.h1)} <span class="accent">${esc(p.h1Accent)}</span></h1>
        <p class="hp-lead">${esc(p.lead)}</p>
        <label class="tool-search"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input type="search" id="tool-search" placeholder="Search tools, e.g. &quot;merge&quot; or &quot;png&quot;" aria-label="Search tools" /></label>
      </div>
    </section>
    <div class="wrap tools-body">
${groups}
      <p class="tools-none" id="tools-none" hidden>No tool matches that yet.</p>
      <section class="tools-group tools-guides"><h2>How-to guides</h2><ul class="guide-links">${[...pages.filter((g) => g.featured), ...pages.filter((g) => g.app)].map((g) => `<li><a href="${g.path}">${esc(g.h1)}</a></li>`).join('')}</ul></section>
      <p class="tools-soon"><b>Coming soon:</b> ${comingSoon.map(esc).join(' · ')}</p>
      <div class="tools-private">
        <span class="ticon green-dark">${TOOL_ICONS.check}</span>
        <span><b>Every tool runs on your device</b><span>Your files are never sent to a server, so there is nothing to leak or delete later.</span></span>
        <a href="/privacy/">How we keep it private &rarr;</a>
      </div>
      ${ad('article-bottom')}
    </div>`;
  return layout(p, body).replace('<body class="site">', '<body class="site hp-page tools-page">');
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
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@500;600;700&family=Dancing+Script:wght@600&display=swap" rel="stylesheet" />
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
        ${toolsMenu()}
        <a href="/#how">How it works</a>
        <a href="/guides/electronic-vs-digital-signature/">Guides</a>
        <a href="${APP}/verify-pdf/" data-app-href="/verify-pdf/">Check a signed PDF</a>
      </nav>
      <a class="btn btn-primary header-cta" href="${APP}/sign-pdf/" data-app-href="/sign-pdf/"><span class="long">Sign a document</span><span class="short">Sign now</span></a>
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
        <a href="/tools/">All tools</a>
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

const ARROW = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const LOCK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const svg = (d) => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const appLink = (cls, inner) => `<a class="${cls}" href="${APP}/sign-pdf/" data-app-href="/sign-pdf/">${inner}</a>`;

function heroPreview() {
  return `<div class="hp-preview" aria-hidden="true">
          <div class="hp-doc">
            <b class="hp-doc-title">Rental Agreement</b>
            <i style="width:100%"></i><i style="width:92%"></i><i style="width:96%"></i><i style="width:70%"></i>
            <i class="gap" style="width:88%"></i><i style="width:94%"></i><i style="width:60%"></i>
            <div class="hp-sign-row">
              <div class="hp-sig"><div class="hp-sig-box">Priya Silva<span></span></div><small>Tenant signature</small></div>
              <div class="hp-date"><div>1 Dec 2026</div><small>Date</small></div>
            </div>
          </div>
          <div class="hp-chip-add"><small>Add</small><span class="on">+ Signature</span><span>+ Date</span><span>+ Initials</span></div>
          <div class="hp-chip-done"><span class="ok">${svg('<path d="M5 12l5 5L20 7"/>')}</span><span><b>Signed and ready</b><small>Rental_Agreement_signed.pdf</small></span></div>
        </div>`;
}

function renderHome(p) {
  const trustItems = [
    ['green', svg('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>'), 'Nothing uploaded', 'Your browser does the work'],
    ['blue', svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/><path d="M3 3l18 18"/>'), 'No account', 'No email, no password'],
    ['amber', svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 15l6-6"/>'), 'No watermark', 'Clean, professional files'],
    ['violet', svg('<path d="M5 12.5a10 10 0 0 1 14 0"/><path d="M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1"/><path d="M3 3l18 18"/>'), 'Works offline', 'Once the page has loaded'],
  ];
  const types = [
    ['pdf', 'PDF', 'A PDF', 'Contracts, forms, leases, offer letters. Put your signature exactly where it goes.', 'Contracts, forms, leases', 'Sign a PDF'],
    ['word', 'DOCX', 'A Word file', 'Sign a .docx and get a .docx back, ready to send or keep editing.', 'Get a signed .docx back', 'Sign a Word file'],
    ['img', 'JPG', 'A photo or scan', 'Took a picture of a paper form? Sign it and get the image back, plus a PDF copy.', 'A picture of a paper form', 'Sign a photo'],
  ];
  const stepArt = [
    `<div class="art-drop">${svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M12 17v-6"/><path d="M9 14l3-3 3 3"/>')}<span>Choose a file</span></div>`,
    `<div class="art-sig"><span>Priya Silva</span><i></i></div>`,
    `<div class="art-done"><span class="ok">${svg('<path d="M5 12l5 5L20 7"/>')}</span><span class="btnish">Download signed PDF</span></div>`,
  ];
  const body = `    <section class="hp-hero">
      <div class="wrap hp-hero-row">
        <div class="hp-hero-text">
          <span class="hp-pill">${LOCK} Your file never leaves your device</span>
          <h1>${esc(p.h1)} <span class="accent">${esc(p.h1Accent)}</span></h1>
          <p class="hp-lead">${fill(p.lead)}</p>
          <div class="hp-ctas">
            ${appLink('btn btn-primary btn-hero', `Sign a document now ${ARROW}`)}
            <a class="btn btn-hero-2" href="#how">See how it works</a>
          </div>
          <ul class="hp-ticks"><li>PDF, Word, JPG, PNG</li><li>Phone and computer</li><li>No account</li></ul>
        </div>
        ${heroPreview()}
      </div>
    </section>
    <section class="wrap">
      <ul class="hp-trust">${trustItems.map(([c, i, t, d]) => `<li><span class="ic ${c}">${i}</span><span><b>${t}</b><small>${d}</small></span></li>`).join('')}</ul>
    </section>
    <section class="wrap hp-section">
      <div class="hp-head"><h2>What do you want to sign?</h2><p>Pick your file type. You get the same type back, signed.</p></div>
      <div class="hp-types">${types.map(([k, ext, t, d, short, go]) => appLink(`hp-type type-${k}`, `<span class="hp-ficon">${ext}</span><span class="hp-type-text"><b>${t}</b><span class="long">${d}</span><span class="short">${short}</span></span><span class="hp-go">${go} →</span>`)).join('')}</div>
    </section>
    <section class="wrap hp-section hp-guides">
      <div class="hp-head"><h2>Popular guides</h2></div>
      <ul class="guide-cards">${pages.filter((g) => g.featured).map((g) => `<li><a href="${g.path}"><b>${esc(g.h1)}</b><span>${esc(g.description)}</span></a></li>`).join('')}</ul>
    </section>
    <section class="wrap hp-section" id="how">
      <div class="hp-head"><h2>Three steps. About a minute.</h2><p>If you can sign on paper, you can do this.</p></div>
      <ol class="hp-steps">${p.steps.map(([t, d], i) => `<li><div class="hp-art">${stepArt[i] || ''}</div><div class="hp-step-text"><span class="num">${i + 1}</span><span><small>Step ${i + 1}</small><b>${esc(t)}</b><span>${esc(d)}</span></span></div></li>`).join('')}</ol>
      <div class="hp-center">${appLink('btn btn-primary btn-hero', 'Try it now – it’s free')}</div>
    </section>
    <div class="wrap">${ad('home-mid')}</div>
    <section class="wrap hp-section">
      <div class="hp-private">
        <div class="hp-private-text">
          <span class="eyebrow-light">Why it’s private</span>
          <h2>Most signing sites upload your document. We don’t.</h2>
          <p>Your contract, your ID, your bank form: they stay on your device. The signing happens inside your browser, so there is no server that ever sees the file. Turn off your Wi-Fi after the page loads and it still works.</p>
        </div>
        <div class="hp-flows">
          <div class="flow bad"><small>Typical online signing site</small><div><span class="tag">Your file</span><span class="arr">→ upload →</span><span class="tag red">Their server</span><span class="arr">→</span><span class="tag">Back to you</span></div></div>
          <div class="flow good"><small>${esc(config.name)}</small><div><span class="tag">Your file</span><span class="arr">→ signed on your device →</span><span class="tag">✓ Done</span></div></div>
        </div>
      </div>
    </section>
    <section class="wrap hp-section">
      <div class="hp-head"><h2>Everything a form asks for</h2></div>
      <div class="hp-features">${p.features.map(([icon, t, d]) => `<div class="hp-feature"><span class="emoji" aria-hidden="true">${icon}</span><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join('')}</div>
    </section>
    <section class="wrap hp-section hp-faq" id="faq">
      <div class="hp-faq-head"><h2>Questions</h2><p>Something else? Email <a href="mailto:hello@signlocally.com">hello@signlocally.com</a></p></div>
      <div class="hp-faq-list">${p.faq.map((f, i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(f.q)}</summary><p>${fill(f.a)}</p></details>`).join('')}</div>
    </section>
    <section class="wrap hp-section">
      <div class="hp-head"><h2>More free tools</h2><p>Same promise: your files never leave your device.</p></div>
      <div class="tools-grid">${toolGroups.flatMap(([, items]) => items).filter(([, , , , href]) => href !== '/sign-pdf/' && href !== '/verify-pdf/').map(toolCard).join('')}</div>
      <div class="hp-center"><a class="btn" href="/tools/">See all tools &rarr;</a></div>
    </section>
    <section class="wrap hp-section">
      <div class="hp-final">
        <div><h2>Got a document waiting?</h2><p>Sign it now. It takes about a minute, and it never leaves your device.</p></div>
        ${appLink('btn btn-hero btn-white', 'Sign a document now →')}
      </div>
    </section>`;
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
  return layout(p, body, ld).replace('<body class="site">', '<body class="site hp-page">');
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
        ${ads ? `<div class="row">${cta(p.cta, p.app)}</div>${p.app ? '' : typeChips()}` : ''}
      </header>
      ${stepsBlock(p.steps)}
      ${sections}
      ${faqBlock(p.faq)}
      ${ads ? `<section class="cta-band small-band"><h2>${esc(p.band || 'Sign your document now')}</h2><p class="muted">Free and private. Your file never leaves your device.</p>${cta(p.cta, p.app)}</section>` : ''}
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
outputs.push([entry(toolsPage.path), renderTools(toolsPage)]);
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
