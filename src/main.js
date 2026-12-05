import './style.css';
import { pdfjsLib } from './pdfjs.js';
import { createSignaturePad } from './signaturePad.js';
import { loadImage, fileToDataUrl, textToSignature, imageSize, photoToSignature } from './imageUtils.js';
import { buildSignedPdf } from './exportPdf.js';
import { sealPdf, stripSeal, sha256Hex } from './seal.js';
import { store } from './storage.js';
import { toast, isPdf, setupFileDrop } from './ui.js';
import { ensureHost, rewriteLinks } from './hosts.js';
import { isImage, imageMime, loadImageFile, imageToPdf, renderSignedImage } from './imageDoc.js';
import { isDocx, readDocx, signDocx } from './docx.js';
import { takeHandOff } from './handoff.js';

// The tool only runs on the app hostname (see site.config.js).
ensureHost('app');

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const MAX_BYTES = 50 * 1024 * 1024;
const ZOOMS = [0.25, 0.35, 0.5, 0.65, 0.75, 1, 1.25, 1.5, 2, 2.5];

// Default field sizes in PDF points (1/72 inch).
const DEFAULT_SIZE = {
  signature: { w: 170, h: 52 },
  initials: { w: 64, h: 36 },
  date: { w: 110, h: 20 },
  name: { w: 160, h: 20 },
  text: { w: 180, h: 20 },
  checkbox: { w: 16, h: 16 },
};
const MIN_SIZE = { w: 12, h: 10 };
const IMAGE_TYPES = new Set(['signature', 'initials']);

const state = {
  fileName: '',
  bytes: null,        // original PDF bytes (Uint8Array)
  pdf: null,          // pdf.js document
  viewports: [],      // pdf.js viewports at scale 1, one per page
  scale: 1,
  fields: [],
  selectedId: null,
  undo: [],
  redo: [],
  currentPage: 0,
  renderToken: 0,
  pageEls: [],
  sig: { signature: store.getSignature('signature'), initials: store.getSignature('initials') },
  result: null,
  source: { kind: 'pdf' }, // 'pdf' | 'image' (+ canvas, mime) | 'word'
  word: null,              // { buffer, info, mode, selected }
};

/* ---------------- Views ---------------- */
function show(name) {
  for (const v of $$('.view')) v.hidden = v.id !== `view-${name}`;
  document.body.classList.toggle('editing', name === 'editor' || name === 'word');
  document.body.classList.toggle('word-mode', name === 'word');
  if (name === 'upload') renderRecent();
  window.scrollTo(0, 0);
}

document.addEventListener('click', (e) => {
  const go = e.target.closest('[data-go]');
  if (!go) return;
  e.preventDefault();
  const target = go.dataset.go;
  if (target === 'editor' && state.source.kind === 'word' && state.word) return show('word');
  if (target === 'editor' && !state.pdf) return show('upload');
  show(target);
});

/* ---------------- Upload: open a PDF ---------------- */
function relTime(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

function renderRecent() {
  const list = store.getRecent();
  const ul = $('#recent-list');
  ul.innerHTML = '';
  if (!list.length) {
    const li = document.createElement('li');
    li.innerHTML = '<span>Nothing yet. Files are never stored, only their names.</span>';
    ul.append(li);
    return;
  }
  for (const r of list) {
    const li = document.createElement('li');
    const ext = (r.name.split('.').pop() || '').toLowerCase();
    const icon = document.createElement('span');
    icon.className = `ricon${ext === 'docx' ? ' word' : ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? ' img' : ''}`;
    icon.textContent = ext === 'docx' ? 'DOCX' : ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? 'IMG' : 'PDF';
    icon.setAttribute('aria-hidden', 'true');
    li.append(icon);
    const b = document.createElement('b');
    b.textContent = r.name;
    const span = document.createElement('span');
    span.textContent = `${r.status} · ${relTime(r.at)}`;
    li.append(b, span);
    ul.append(li);
  }
}

async function openFile(file) {
  if (file.size > MAX_BYTES) return toast('That file is over 50 MB.');
  try {
    if (isPdf(file)) return await openPdf(file);
    if (isImage(file)) return await openImage(file);
    if (isDocx(file)) return await openWord(file);
  } catch (err) {
    console.error(err);
    return toast(err?.message || 'Could not open that file.');
  }
  toast(unsupportedMessage(file.name));
}

function unsupportedMessage(name) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (ext === 'doc' || ext === 'rtf' || ext === 'odt') return `.${ext} files aren't supported. In Word, choose Save As → .docx or PDF, then open that.`;
  if (ext === 'heic' || ext === 'heif') return 'iPhone HEIC photos aren\u2019t supported yet. Share the photo as JPG (or set Camera → Formats → Most Compatible).';
  if (['xls', 'xlsx', 'csv', 'ods'].includes(ext)) return 'Spreadsheets aren\u2019t supported. Save or print the sheet as PDF, then sign the PDF.';
  if (['ppt', 'pptx', 'odp', 'key'].includes(ext)) return 'Presentations aren\u2019t supported. Export the slides as PDF, then sign the PDF.';
  if (['gif', 'bmp', 'tif', 'tiff'].includes(ext)) return `.${ext} images aren't supported. Save the image as JPG or PNG first.`;
  return 'Choose a PDF, Word (.docx) or image file (JPG, PNG, WebP).';
}

async function openPdf(file) {
  const bytes = stripSeal(new Uint8Array(await file.arrayBuffer()));
  await openPdfBytes(bytes, file.name, { kind: 'pdf' });
}

async function openImage(file) {
  const canvas = await loadImageFile(file);
  const mime = imageMime(file);
  const bytes = new Uint8Array(await imageToPdf(canvas, mime));
  await openPdfBytes(bytes, file.name, { kind: 'image', canvas, mime });
}

/** Release the previous pdf.js document (and its worker memory). */
function closePdf() {
  try { state.pdfTask?.destroy(); } catch { /* already closed */ }
  state.pdfTask = null;
  state.pdf = null;
}

async function openPdfBytes(bytes, name, source) {
  let pdf, task;
  try {
    // pdf.js takes ownership of the buffer it is given, so pass a copy.
    task = pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false });
    pdf = await task.promise;
  } catch (err) {
    if (err?.name === 'PasswordException') return toast('This PDF is password protected. Remove the password first.');
    return toast('Could not open this PDF. It may be damaged.');
  }
  closePdf();
  state.pdfTask = task;
  const viewports = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    viewports.push((await pdf.getPage(i)).getViewport({ scale: 1 }));
  }
  Object.assign(state, {
    fileName: name, bytes, pdf, viewports, source, word: null,
    fields: [], selectedId: null, undo: [], redo: [], currentPage: 0, result: null,
  });
  store.addRecent(name, 'Draft');
  $('#file-name').textContent = name;
  const isImg = source.kind === 'image';
  const ext = isImg ? (source.mime === 'image/jpeg' ? 'JPG' : 'PNG') : 'PDF';
  const badge = $('#file-type');
  badge.textContent = isImg ? (name.split('.').pop() || ext).toUpperCase() : 'PDF';
  badge.classList.toggle('is-img', isImg);
  $('#finish-label').textContent = isImg ? `Finish & download ${ext}` : 'Finish & download PDF';
  $('#image-note').hidden = !isImg;
  $('#view-editor').classList.toggle('is-image', isImg);
  $('#palette-title').textContent = isImg ? 'Drag a field onto the image' : 'Drag a field onto the page';
  show('editor');
  state.scale = fitScale();
  await Promise.all([renderPages(), renderThumbs()]);
}

function fitScale() {
  const c = $('#pages');
  const cs = getComputedStyle(c);
  const avail = c.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 4;
  const w = Math.max(...state.viewports.map((v) => v.width));
  const fit = avail / w;
  return Math.max(0.25, Math.min(1.5, Math.floor(fit * 20) / 20));
}

/* ---------------- Editor: render pages ---------------- */
async function renderPages() {
  const token = ++state.renderToken;
  const container = $('#pages');
  const prevRatio = container.scrollHeight ? container.scrollTop / container.scrollHeight : 0;
  container.innerHTML = '';
  state.pageEls = state.viewports.map((vp, i) => {
    const wrap = document.createElement('div');
    wrap.className = 'page';
    wrap.style.width = `${vp.width * state.scale}px`;
    wrap.style.height = `${vp.height * state.scale}px`;
    wrap.setAttribute('aria-label', `Page ${i + 1}`);
    const canvas = document.createElement('canvas');
    canvas.className = 'page-canvas';
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.dataset.page = i;
    wrap.append(canvas, overlay);
    container.append(wrap);
    setupOverlay(overlay, i);
    return { wrap, canvas, overlay };
  });
  container.scrollTop = prevRatio * container.scrollHeight;
  $('#zoom-label').textContent = `${Math.round(state.scale * 100)}%`;
  renderFields();

  const dpr = window.devicePixelRatio || 1;
  for (let i = 0; i < state.pageEls.length; i++) {
    if (token !== state.renderToken) return;
    const page = await state.pdf.getPage(i + 1);
    const vp = page.getViewport({ scale: state.scale * dpr });
    const { canvas } = state.pageEls[i];
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    await page.render({ canvas, viewport: vp }).promise;
  }
}

async function renderThumbs() {
  const list = $('#thumb-list');
  list.innerHTML = '';
  for (let i = 0; i < state.viewports.length; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'thumb';
    btn.dataset.page = i;
    const c = document.createElement('canvas');
    const label = document.createElement('span');
    btn.append(c, label);
    btn.addEventListener('click', () => scrollToPage(i));
    list.append(btn);
  }
  updatePageInfo();
  for (let i = 0; i < state.viewports.length; i++) {
    const page = await state.pdf.getPage(i + 1);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: (84 / base.width) * 2 });
    const c = $(`.thumb[data-page="${i}"] canvas`);
    if (!c) return;
    c.width = vp.width;
    c.height = vp.height;
    c.style.width = '84px';
    await page.render({ canvas: c, viewport: vp }).promise;
  }
}

function scrollToPage(i) {
  const el = state.pageEls[i]?.wrap;
  if (el) $('#pages').scrollTo({ top: el.offsetTop - 24, behavior: 'smooth' });
}

$('#pages').addEventListener('scroll', () => {
  const c = $('#pages');
  const probe = c.scrollTop + c.clientHeight / 3;
  let cur = 0;
  state.pageEls.forEach((p, i) => { if (p.wrap.offsetTop <= probe) cur = i; });
  if (cur !== state.currentPage) {
    state.currentPage = cur;
    updatePageInfo();
  }
});

function updatePageInfo() {
  const n = state.viewports.length;
  const isImg = state.source.kind === 'image';
  $('#page-indicator').textContent = isImg ? 'Image' : `Page ${state.currentPage + 1} of ${n}`;
  const count = state.fields.length;
  const what = isImg ? `${state.source.canvas.width} × ${state.source.canvas.height} px image` : `${n} page${n === 1 ? '' : 's'}`;
  $('#file-sub').textContent = `${what} · ${count} field${count === 1 ? '' : 's'} placed · stays on this device`;
  for (const t of $$('.thumb')) {
    const i = Number(t.dataset.page);
    const k = state.fields.filter((f) => f.page === i).length;
    t.classList.toggle('active', i === state.currentPage);
    t.lastChild.textContent = k ? `${i + 1} · ${k} field${k === 1 ? '' : 's'}` : `${i + 1}`;
  }
  $('#undo').disabled = !state.undo.length;
  $('#redo').disabled = !state.redo.length;
}

function setZoom(dir) {
  const idx = ZOOMS.findIndex((z) => z >= state.scale - 0.001);
  const next = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (idx < 0 ? ZOOMS.length - 1 : idx) + dir))];
  if (next === state.scale) return;
  state.scale = next;
  renderPages();
}
$('#zoom-in').addEventListener('click', () => setZoom(1));
$('#zoom-out').addEventListener('click', () => setZoom(-1));

/* ---------------- History ---------------- */
const snapshot = () => JSON.stringify(state.fields);
function pushHistory(snap = snapshot()) {
  state.undo.push(snap);
  if (state.undo.length > 100) state.undo.shift();
  state.redo = [];
}
function undo() {
  if (!state.undo.length) return;
  state.redo.push(snapshot());
  state.fields = JSON.parse(state.undo.pop());
  if (!state.fields.some((f) => f.id === state.selectedId)) state.selectedId = null;
  renderFields();
}
function redo() {
  if (!state.redo.length) return;
  state.undo.push(snapshot());
  state.fields = JSON.parse(state.redo.pop());
  renderFields();
}
$('#undo').addEventListener('click', undo);
$('#redo').addEventListener('click', redo);

/* ---------------- Fields ---------------- */
const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* ---------------- Date format ---------------- */
const pad2 = (n) => String(n).padStart(2, '0');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DATE_FORMATS = {
  auto: (d) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }),
  'd MMM yyyy': (d) => `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`,
  'd MMMM yyyy': (d) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`,
  'MMMM d, yyyy': (d) => `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`,
  'dd/MM/yyyy': (d) => `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`,
  'MM/dd/yyyy': (d) => `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}/${d.getFullYear()}`,
  'dd.MM.yyyy': (d) => `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`,
  'yyyy-MM-dd': (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
};
let dateFormat = DATE_FORMATS[store.getDateFormat()] ? store.getDateFormat() : 'auto';
const formatDate = (iso, fmt = dateFormat) => DATE_FORMATS[fmt](iso ? new Date(`${iso}T12:00:00`) : new Date());
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
function today() { return formatDate(todayIso()); }

/** Fill every date-format dropdown with today's date in each format. */
function fillDateSelects() {
  for (const sel of $$('[data-date-format]')) {
    sel.innerHTML = '';
    for (const key of Object.keys(DATE_FORMATS)) {
      const o = document.createElement('option');
      o.value = key;
      const hint = { auto: ' (this device)', 'dd/MM/yyyy': ' (day/month)', 'MM/dd/yyyy': ' (month/day)', 'dd.MM.yyyy': ' (day.month)', 'yyyy-MM-dd': ' (year-month-day)' }[key] || '';
      o.textContent = formatDate(null, key) + hint;
      sel.append(o);
    }
    sel.value = dateFormat;
  }
}

function setDateFormat(fmt) {
  const old = dateFormat;
  dateFormat = fmt;
  store.setDateFormat(fmt);
  for (const sel of $$('[data-date-format]')) sel.value = fmt;
  // Re-format date fields the user hasn't typed over.
  const changed = state.fields.filter((f) => f.type === 'date' && f.dateIso && f.value === formatDate(f.dateIso, old));
  if (changed.length) {
    pushHistory();
    for (const f of changed) f.value = formatDate(f.dateIso);
    renderFields();
  }
  // Word view: same rule for the date box.
  const wd = $('#word-date-input');
  if (wd && (!wd.value || wd.value === formatDate(todayIso(), old))) { wd.value = today(); renderWord(); }
}

function visibleCenter(pageIndex) {
  const c = $('#pages');
  const { wrap } = state.pageEls[pageIndex];
  const vp = state.viewports[pageIndex];
  const y = (c.scrollTop + c.clientHeight / 2 - wrap.offsetTop) / state.scale;
  return { x: vp.width / 2, y: clamp(y, 0, vp.height) };
}

async function addField(type, pageIndex = state.currentPage, at = null) {
  let value = null;
  let { w, h } = DEFAULT_SIZE[type];
  if (IMAGE_TYPES.has(type)) {
    value = state.sig[type] || (await openSigModal(type));
    if (!value) return;
    const size = await imageSize(value);
    const ratio = size.w / size.h;
    // Keep the default height, widen/narrow to match the image (with limits).
    w = clamp(h * ratio, 30, type === 'initials' ? 120 : 260);
    h = w / ratio;
  } else if (type === 'date') value = today();
  else if (type === 'name') value = store.getName();
  else if (type === 'text') value = '';
  else if (type === 'checkbox') value = true;

  const vp = state.viewports[pageIndex];
  const center = at || visibleCenter(pageIndex);
  const field = {
    id: uid(), type, page: pageIndex, value,
    dateIso: type === 'date' ? todayIso() : undefined,
    w, h,
    x: clamp(center.x - w / 2, 0, vp.width - w),
    y: clamp(center.y - h / 2, 0, vp.height - h),
  };
  // Don't drop a new field exactly on top of another one: step it down.
  if (!at) {
    let guard = 0;
    const hit = () => state.fields.find((o) => o.page === pageIndex
      && field.x < o.x + o.w && o.x < field.x + field.w
      && field.y < o.y + o.h && o.y < field.y + field.h);
    let o;
    while (guard++ < 20 && (o = hit())) {
      const next = o.y + o.h + 10;
      if (next + h > vp.height) break;
      field.y = next;
    }
  }
  pushHistory();
  state.fields.push(field);
  state.selectedId = field.id;
  renderFields();
  if ((type === 'text' || type === 'name') && !value) {
    $(`.field[data-id="${field.id}"] input`)?.focus();
  }
}

function positionEl(el, f) {
  const s = state.scale;
  el.style.left = `${f.x * s}px`;
  el.style.top = `${f.y * s}px`;
  el.style.width = `${f.w * s}px`;
  el.style.height = `${f.h * s}px`;
  const input = el.querySelector('input');
  if (input) input.style.fontSize = `${f.h * 0.62 * s}px`;
  const check = el.querySelector('.check');
  if (check) check.style.fontSize = `${f.h * 0.9 * s}px`;
}

function renderFields() {
  for (const p of state.pageEls) p.overlay.innerHTML = '';
  for (const f of state.fields) {
    const p = state.pageEls[f.page];
    if (p) p.overlay.append(createFieldEl(f));
  }
  updatePageInfo();
}

function select(id) {
  state.selectedId = id;
  for (const el of $$('.field')) el.classList.toggle('selected', el.dataset.id === id);
}

function deleteField(id) {
  pushHistory();
  state.fields = state.fields.filter((f) => f.id !== id);
  if (state.selectedId === id) state.selectedId = null;
  renderFields();
}

function copyToAllPages(f) {
  pushHistory();
  for (let i = 0; i < state.viewports.length; i++) {
    if (i === f.page) continue;
    const vp = state.viewports[i];
    state.fields.push({ ...f, id: uid(), page: i, x: clamp(f.x, 0, vp.width - f.w), y: clamp(f.y, 0, vp.height - f.h) });
  }
  renderFields();
  toast(`Copied to ${state.viewports.length - 1} other page${state.viewports.length === 2 ? '' : 's'}.`);
}

function createFieldEl(f) {
  const el = document.createElement('div');
  el.className = 'field' + (f.id === state.selectedId ? ' selected' : '');
  el.dataset.id = f.id;
  el.setAttribute('aria-label', `${f.type} field`);

  let input = null;
  if (IMAGE_TYPES.has(f.type)) {
    const img = document.createElement('img');
    img.src = f.value;
    img.alt = f.type;
    el.append(img);
  } else if (f.type === 'checkbox') {
    const c = document.createElement('div');
    c.className = 'check';
    c.textContent = f.value ? 'X' : '';
    el.append(c);
  } else {
    input = document.createElement('input');
    input.type = 'text';
    input.value = f.value || '';
    input.placeholder = f.type === 'name' ? 'Your name' : f.type === 'date' ? 'Date' : 'Type here';
    input.setAttribute('aria-label', `${f.type} text`);
    let before = null;
    input.addEventListener('focus', () => { before = snapshot(); });
    input.addEventListener('input', () => { f.value = input.value; });
    input.addEventListener('change', () => {
      if (before && before !== snapshot()) pushHistory(before);
      if (f.type === 'name' && f.value && !store.getName()) store.setName(f.value);
      updatePageInfo();
    });
    el.append(input);
  }

  const handle = document.createElement('span');
  handle.className = 'handle';
  handle.setAttribute('aria-hidden', 'true');
  el.append(handle);

  const bar = document.createElement('div');
  bar.className = 'field-toolbar';
  const mk = (label, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    bar.append(b);
  };
  if (IMAGE_TYPES.has(f.type)) mk('Change', () => openSigModal(f.type, true));
  if (state.viewports.length > 1) mk('Copy to all pages', () => copyToAllPages(f));
  mk('Delete', () => deleteField(f.id));
  el.append(bar);

  positionEl(el, f);

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('.field-toolbar')) return;
    const wasSelected = state.selectedId === f.id;
    if (input && e.target === input && wasSelected) return; // let the user edit text
    e.preventDefault();
    e.stopPropagation();
    select(f.id);
    const resizing = e.target === handle;
    const start = { x: e.clientX, y: e.clientY, fx: f.x, fy: f.y, fw: f.w, fh: f.h };
    const before = snapshot();
    const vp = state.viewports[f.page];
    let moved = false;
    el.setPointerCapture(e.pointerId);

    const onMove = (ev) => {
      const dx = (ev.clientX - start.x) / state.scale;
      const dy = (ev.clientY - start.y) / state.scale;
      if (Math.abs(dx) + Math.abs(dy) > 1.5) moved = true;
      if (!moved) return;
      if (resizing) {
        if (IMAGE_TYPES.has(f.type) || f.type === 'checkbox') {
          const ratio = start.fw / start.fh;
          f.w = clamp(start.fw + dx, MIN_SIZE.w, vp.width - f.x);
          f.h = f.w / ratio;
          if (f.y + f.h > vp.height) { f.h = vp.height - f.y; f.w = f.h * ratio; }
        } else {
          f.w = clamp(start.fw + dx, 30, vp.width - f.x);
          f.h = clamp(start.fh + dy, MIN_SIZE.h, vp.height - f.y);
        }
      } else {
        f.x = clamp(start.fx + dx, 0, vp.width - f.w);
        f.y = clamp(start.fy + dy, 0, vp.height - f.h);
      }
      positionEl(el, f);
    };
    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      if (moved) {
        pushHistory(before);
        updatePageInfo();
      } else if (f.type === 'checkbox') {
        pushHistory(before);
        f.value = !f.value;
        el.querySelector('.check').textContent = f.value ? 'X' : '';
      } else if (input) {
        input.focus();
        input.select();
      }
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  });

  return el;
}

function setupOverlay(overlay, pageIndex) {
  overlay.addEventListener('pointerdown', (e) => {
    if (e.target === overlay) {
      select(null);
      document.activeElement?.blur?.();
    }
  });
  overlay.addEventListener('dragover', (e) => {
    if (!e.dataTransfer.types.includes('text/x-inkwell-field')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    overlay.classList.add('drop-target');
  });
  overlay.addEventListener('dragleave', () => overlay.classList.remove('drop-target'));
  overlay.addEventListener('drop', (e) => {
    const type = e.dataTransfer.getData('text/x-inkwell-field');
    overlay.classList.remove('drop-target');
    if (!type) return;
    e.preventDefault();
    const r = overlay.getBoundingClientRect();
    addField(type, pageIndex, { x: (e.clientX - r.left) / state.scale, y: (e.clientY - r.top) / state.scale });
  });
}

for (const btn of $$('.palette [data-field]')) {
  btn.addEventListener('click', () => addField(btn.dataset.field));
  btn.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('text/x-inkwell-field', btn.dataset.field);
    e.dataTransfer.effectAllowed = 'copy';
  });
}

document.addEventListener('keydown', (e) => {
  if ($('#view-editor').hidden || $('#sig-modal').open) return;
  const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);
  const mod = e.metaKey || e.ctrlKey;
  if (mod && !typing && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && !typing && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  const f = state.fields.find((x) => x.id === state.selectedId);
  if (!f || typing) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteField(f.id); return; }
  if (e.key === 'Escape') { select(null); return; }
  const step = e.shiftKey ? 10 : 1;
  const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (d) {
    e.preventDefault();
    pushHistory();
    const vp = state.viewports[f.page];
    f.x = clamp(f.x + d[0], 0, vp.width - f.w);
    f.y = clamp(f.y + d[1], 0, vp.height - f.h);
    positionEl($(`.field[data-id="${f.id}"]`), f);
  }
});

/* ---------------- Signature modal ---------------- */
const modal = $('#sig-modal');
const pad = createSignaturePad($('#pad'));
const sigUI = { tab: 'draw', kind: 'signature', ink: '#1A2350', font: 'Dancing Script', uploadImg: null, uploadData: null, photo: { ink: 'original', strength: 1, rotate: 0 }, resolve: null, replace: false };

function initialsOf(name) {
  return name.trim().split(/\s+/).filter(Boolean).map((p) => p[0].toUpperCase()).join('').slice(0, 3);
}

function updateFontChoices() {
  const name = $('#type-name').value.trim() || store.getName() || 'Your Name';
  const text = sigUI.kind === 'initials' ? initialsOf(name) || 'YN' : name;
  for (const b of $$('#font-choices button')) {
    b.textContent = text;
    b.style.fontFamily = `"${b.dataset.font}", cursive`;
    b.style.color = sigUI.ink;
    b.classList.toggle('active', b.dataset.font === sigUI.font);
  }
}

function setTab(tab) {
  sigUI.tab = tab;
  for (const b of $$('[data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  for (const p of $$('[data-panel]')) p.hidden = p.dataset.panel !== tab;
  if (tab === 'draw') requestAnimationFrame(() => pad.resize());
  if (tab === 'type') updateFontChoices();
}

function setKind(kind) {
  sigUI.kind = kind;
  for (const b of $$('[data-kind]')) b.setAttribute('aria-selected', String(b.dataset.kind === kind));
  $('#sig-title').textContent = kind === 'initials' ? 'Create your initials' : 'Create your signature';
  $('#sig-use').textContent = kind === 'initials' ? 'Use these initials' : 'Use this signature';
  pad.clear();
  updateFontChoices();
}

$$('[data-tab]').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
$$('[data-kind]').forEach((b) => b.addEventListener('click', () => setKind(b.dataset.kind)));
$$('.ink').forEach((b) => b.addEventListener('click', () => {
  sigUI.ink = b.dataset.ink;
  $$('.ink').forEach((x) => x.classList.toggle('active', x === b));
  pad.setColor(sigUI.ink);
  updateFontChoices();
}));
$('#pen-width').addEventListener('input', (e) => pad.setWidth(Number(e.target.value)));
$('#pad-undo').addEventListener('click', () => pad.undo());
$('#type-name').addEventListener('input', updateFontChoices);
$$('#font-choices button').forEach((b) => b.addEventListener('click', () => { sigUI.font = b.dataset.font; updateFontChoices(); }));

/* Photo of a signature -> clean digital signature */
function resetPhoto() {
  sigUI.uploadImg = null;
  sigUI.uploadData = null;
  sigUI.photo.rotate = 0;
  $('#upload-preview').innerHTML = '';
  $('#photo-result').hidden = true;
  $('#photo-empty').hidden = false;
}

let photoTimer = 0;
function processUpload() {
  if (!sigUI.uploadImg) return;
  const { ink, strength, rotate } = sigUI.photo;
  const { dataUrl, inkShare } = photoToSignature(sigUI.uploadImg, { ink, strength, rotate });
  sigUI.uploadData = dataUrl;
  const prev = $('#upload-preview');
  prev.innerHTML = '';
  const msg = $('#photo-msg');
  msg.hidden = true;
  if (dataUrl) {
    const i = document.createElement('img');
    i.src = dataUrl;
    i.alt = 'Your digital signature';
    prev.append(i);
    if (inkShare > 0.2) {
      msg.textContent = 'This picks up more than a signature. Try plain paper, move closer, or slide Clean-up towards "more".';
      msg.hidden = false;
    }
  } else {
    prev.innerHTML = '<span class="muted small">No signature found</span>';
    msg.textContent = 'We couldn\u2019t find a signature. Try a darker pen, more light, or slide Clean-up towards "less".';
    msg.hidden = false;
  }
  $('#photo-before').style.transform = `rotate(${rotate}deg)`;
}
const reprocess = () => { clearTimeout(photoTimer); photoTimer = setTimeout(processUpload, 60); };

setupFileDrop($('#sig-drop'), $('#sig-file'), async (file) => {
  if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp)$/i.test(file.name)) return toast('Please choose a photo (JPG or PNG).');
  try {
    const url = await fileToDataUrl(file);
    sigUI.uploadImg = await loadImage(url);
  } catch {
    return toast(/hei[cf]/i.test(file.name) ? 'This photo format (HEIC) isn\u2019t supported. Share it as JPG, or take the photo from this page.' : 'Could not read that photo.');
  }
  sigUI.photo.rotate = 0;
  $('#photo-before').src = sigUI.uploadImg.src;
  $('#photo-empty').hidden = true;
  $('#photo-result').hidden = false;
  processUpload();
});
$$('[data-photo-ink]').forEach((b) => b.addEventListener('click', () => {
  sigUI.photo.ink = b.dataset.photoInk;
  $$('[data-photo-ink]').forEach((x) => x.classList.toggle('active', x === b));
  reprocess();
}));
$('#photo-strength').addEventListener('input', (e) => { sigUI.photo.strength = Number(e.target.value); reprocess(); });
$('#photo-rotate').addEventListener('click', () => { sigUI.photo.rotate = (sigUI.photo.rotate + 90) % 360; processUpload(); });

function openSigModal(kind = 'signature', replace = false) {
  sigUI.replace = replace;
  resetPhoto();
  if (!$('#type-name').value) $('#type-name').value = store.getName();
  modal.showModal();
  setKind(kind);
  setTab('draw');
  return new Promise((resolve) => { sigUI.resolve = resolve; });
}

function closeSigModal(value) {
  if (modal.open) modal.close();
  const r = sigUI.resolve;
  sigUI.resolve = null;
  r?.(value);
}

$('#sig-close').addEventListener('click', () => closeSigModal(null));
$('#sig-cancel').addEventListener('click', () => closeSigModal(null));
modal.addEventListener('cancel', (e) => { e.preventDefault(); closeSigModal(null); });
$('#sig-clear').addEventListener('click', () => {
  if (sigUI.tab === 'draw') pad.clear();
  if (sigUI.tab === 'type') { $('#type-name').value = ''; updateFontChoices(); }
  if (sigUI.tab === 'upload') resetPhoto();
});

$('#sig-use').addEventListener('click', async () => {
  const kind = sigUI.kind;
  let data = null;
  const typedName = $('#type-name').value.trim();
  if (sigUI.tab === 'draw') {
    data = pad.toDataURL();
    if (!data) return toast('Draw your signature first.');
  } else if (sigUI.tab === 'type') {
    if (!typedName) return toast('Type your name first.');
    const text = kind === 'initials' ? initialsOf(typedName) : typedName;
    data = await textToSignature(text, sigUI.font, sigUI.ink);
  } else {
    data = sigUI.uploadData;
    if (!data) return toast('Choose a photo of your signature first.');
  }
  if (!data) return toast('Could not create the signature.');
  if (typedName) store.setName(typedName);

  state.sig[kind] = data;
  store.setSignature(kind, $('#remember-sig').checked ? data : null);
  updateSigPreviews();

  // Update fields of this kind that are already on the page.
  const placed = state.fields.filter((f) => f.type === kind);
  if (placed.length) {
    pushHistory();
    const { w, h } = await imageSize(data);
    for (const f of placed) {
      f.value = data;
      f.w = clamp(f.h * (w / h), 20, state.viewports[f.page].width - f.x);
    }
    renderFields();
  }
  closeSigModal(data);
});

function updateSigPreviews() {
  for (const kind of ['signature', 'initials']) {
    for (const b of $$(`[data-remove-sig="${kind}"]`)) b.hidden = !state.sig[kind];
    const box = $(`#preview-${kind}`);
    box.innerHTML = '';
    if (state.sig[kind]) {
      const img = document.createElement('img');
      img.src = state.sig[kind];
      img.alt = `Saved ${kind}`;
      box.append(img);
    } else {
      box.innerHTML = '<span class="muted small">Not created yet</span>';
    }
  }
  refreshWordSig();
}
function refreshWordSig() {
  const box = $('#word-sig-preview');
  box.innerHTML = '';
  if (state.sig.signature) {
    const img = document.createElement('img');
    img.src = state.sig.signature;
    img.alt = 'Saved signature';
    box.append(img);
  } else box.innerHTML = '<span class="muted small">Not created yet</span>';
  if (state.word && !$('#view-word').hidden) renderWord();
}

$$('[data-edit-sig]').forEach((b) => b.addEventListener('click', () => openSigModal(b.dataset.editSig)));
// Remove a saved signature or initials from this device.
$$('[data-remove-sig]').forEach((b) => b.addEventListener('click', () => {
  const kind = b.dataset.removeSig;
  state.sig[kind] = null;
  store.setSignature(kind, null);
  updateSigPreviews();
  const placed = state.fields.filter((f) => f.type === kind).length;
  const what = kind === 'initials' ? 'Initials' : 'Signature';
  toast(placed
    ? `${what} removed from this device. Copies already on the page stay until you delete them.`
    : `${what} removed from this device.`);
}));
// Tapping a saved signature or initials adds it to the current page.
$$('[data-add-sig]').forEach((b) => b.addEventListener('click', () => addField(b.dataset.addSig)));
$('#nav-signatures').addEventListener('click', () => openSigModal('signature'));

/* ---------------- Word (.docx) ---------------- */
const TOKEN_RE = /\{\{\s*(?:signature|name|date)\s*\}\}|\[\s*(?:signature|name|date)\s*\]/gi;

async function openWord(file) {
  const buffer = await file.arrayBuffer();
  const info = await readDocx(buffer);
  const hasPh = info.placeholders.signature > 0;
  let last = -1;
  info.paragraphs.forEach((p) => { if (p.text.trim()) last = p.index; });
  closePdf();
  Object.assign(state, {
    fileName: file.name, source: { kind: 'word' }, result: null, fields: [],
    word: { buffer, info, mode: hasPh ? 'placeholders' : 'end', selected: last },
  });
  store.addRecent(file.name, 'Draft');
  $('#word-name').textContent = file.name;
  const n = info.paragraphs.length;
  $('#word-sub').textContent = `${n} paragraph${n === 1 ? '' : 's'} · ${hasPh ? 'placeholders found' : 'no placeholders'} · stays on this device`;
  const ph = info.placeholders;
  $('#ph-info').textContent = hasPh
    ? `Found ${ph.signature} {{signature}}${ph.name ? `, ${ph.name} {{name}}` : ''}${ph.date ? `, ${ph.date} {{date}}` : ''}`
    : 'None found. Type {{signature}}, {{name}} or {{date}} in Word to use this.';
  $('#mode-placeholders').disabled = !hasPh;
  $(`#mode-${state.word.mode}`).checked = true;
  if (!$('#word-name-input').value) $('#word-name-input').value = store.getName();
  $('#word-date-input').value = today();
  show('word');
  renderWord();
}

function highlightTokens(el, text) {
  let last = 0;
  for (const m of text.matchAll(TOKEN_RE)) {
    if (m.index > last) el.append(text.slice(last, m.index));
    const mark = document.createElement('mark');
    mark.textContent = m[0];
    el.append(mark);
    last = m.index + m[0].length;
  }
  if (last < text.length) el.append(text.slice(last));
}

function insertPreview() {
  const box = document.createElement('div');
  box.className = 'word-insert';
  if (state.sig.signature) {
    const img = document.createElement('img');
    img.src = state.sig.signature;
    img.alt = 'Your signature';
    // Roughly true to size: 1 cm ≈ 37.8 px at 96 dpi.
    img.style.width = `${Number($('#word-width').value) * 37.8}px`;
    box.append(img);
  } else {
    box.append('[Your signature goes here]');
  }
  const name = $('#word-add-name').checked && $('#word-name-input').value.trim();
  const date = $('#word-add-date').checked && $('#word-date-input').value.trim();
  for (const line of [name, date]) if (line) { const d = document.createElement('div'); d.textContent = line; box.append(d); }
  return box;
}

function renderWord() {
  const w = state.word;
  if (!w) return;
  const doc = $('#word-doc');
  doc.innerHTML = '';
  if (!w.info.paragraphs.length) doc.append('This document has no text.');
  for (const p of w.info.paragraphs) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'wpara';
    if (p.heading) b.classList.add('heading');
    if (p.inTable) b.classList.add('in-table');
    if (!p.text.trim()) b.classList.add('empty');
    if (w.mode === 'after' && p.index === w.selected) b.classList.add('selected');
    b.setAttribute('aria-label', `Paragraph ${p.index + 1}: ${p.text.slice(0, 60) || 'empty line'}. Put signature after this.`);
    highlightTokens(b, p.text);
    b.addEventListener('click', () => {
      w.selected = p.index;
      w.mode = 'after';
      $('#mode-after').checked = true;
      renderWord();
    });
    doc.append(b);
    if (w.mode === 'after' && p.index === w.selected) doc.append(insertPreview());
  }
  if (w.mode === 'end') doc.append(insertPreview());
}

$$('input[name="word-mode"]').forEach((r) => r.addEventListener('change', () => {
  if (!state.word) return;
  state.word.mode = r.value;
  if (r.value === 'after' && state.word.selected < 0) state.word.selected = 0;
  renderWord();
}));
$('#word-width').addEventListener('input', (e) => { $('#word-width-label').textContent = `${e.target.value} cm`; renderWord(); });
['#word-add-name', '#word-add-date', '#word-name-input', '#word-date-input'].forEach((sel) => $(sel).addEventListener('input', renderWord));

$('#word-finish').addEventListener('click', async () => {
  const w = state.word;
  if (!w) return;
  const sig = state.sig.signature || (await openSigModal('signature'));
  if (!sig) return;
  // The signature dialog may have just saved a typed name: use it if the box is empty.
  if (!$('#word-name-input').value.trim()) $('#word-name-input').value = store.getName();
  const name = $('#word-add-name').checked ? $('#word-name-input').value.trim() : '';
  const date = $('#word-add-date').checked ? $('#word-date-input').value.trim() : '';
  if (name) store.setName(name);
  const btn = $('#word-finish');
  btn.disabled = true;
  try {
    const { bytes, placed, mime } = await signDocx(w.buffer, {
      mode: w.mode, afterIndex: w.selected, signature: sig, size: await imageSize(sig),
      widthCm: Number($('#word-width').value), name, date,
    });
    const outName = `${state.fileName.replace(/\.[^.]+$/, '')}_signed.docx`;
    setResult({ blob: new Blob([bytes], { type: mime }), name: outName, type: mime }, null, 'Word file hash (SHA-256)');
    $('#done-hash').textContent = await sha256Hex(bytes);
    const where = { placeholders: `${placed} placeholder${placed === 1 ? '' : 's'} filled`, after: `After paragraph ${w.selected + 1}`, end: 'At the end of the document' }[w.mode];
    fillSummary([
      ['Signer', name || store.getName() || '(no name given)'],
      ['Signed at', new Date().toLocaleString()],
      ['Placed', where],
      ['Format', 'Word (.docx)'],
      ['Tamper seal', 'Not available for Word files (save as PDF to seal)'],
      ['File size', `${(bytes.length / 1024).toFixed(0)} KB`],
    ]);
    setDoneType('docx');
    store.addRecent(state.fileName, 'Signed');
    show('done');
  } catch (err) {
    console.error(err);
    toast(err?.message || 'Could not sign this Word file.');
  } finally {
    btn.disabled = false;
  }
});

/* ---------------- Finish & download ---------------- */
function signerName() {
  const nameField = state.fields.find((f) => f.type === 'name' && f.value);
  return store.getName() || nameField?.value || '';
}

$('#finish').addEventListener('click', async () => {
  if (!state.fields.length) return toast('Add at least one field before finishing.');
  const btn = $('#finish');
  btn.disabled = true;
  const labelEl = $('#finish-label');
  const label = labelEl.textContent;
  labelEl.textContent = 'Building…';
  try {
    const now = new Date();
    const signedAt = now.toISOString();
    const signer = signerName();
    const useSeal = $('#opt-seal').checked;
    const counts = {};
    for (const f of state.fields) counts[f.type] = (counts[f.type] || 0) + 1;
    const fieldSummary = Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(' · ');

    // No signing certificate page: the download is the document with just the fields added.
    let bytes = await buildSignedPdf({ bytes: state.bytes, fields: state.fields, viewports: state.viewports });
    let seal = null;
    if (useSeal) ({ bytes, seal } = await sealPdf(bytes, { signer, signedAt }));
    const hash = seal ? seal.hash : await sha256Hex(bytes);

    const base = state.fileName.replace(/\.[^.]+$/, '');
    const pdfName = `${base}_signed.pdf`;
    const pdfBlob = new Blob([bytes], { type: 'application/pdf' });
    let main = { blob: pdfBlob, name: pdfName, type: 'application/pdf' };
    let alt = null;
    if (state.source.kind === 'image') {
      const { canvas, mime } = state.source;
      const imgBytes = await renderSignedImage(canvas, state.fields, state.viewports[0], mime);
      const ext = mime === 'image/jpeg' ? 'jpg' : 'png';
      main = { blob: new Blob([imgBytes], { type: mime }), name: `${base}_signed.${ext}`, type: mime };
      alt = { blob: pdfBlob, name: pdfName };
    }
    setResult(main, alt, seal ? 'Sealed PDF hash (SHA-256)' : 'PDF hash (SHA-256)');
    $('#done-hash').textContent = hash;

    const rows = [
      ['Signer', signer || '(no name given)'],
      ['Signed at', now.toLocaleString()],
      ['Fields', fieldSummary],
      ...(state.source.kind === 'image'
        ? [['Files', 'Signed image + PDF copy']]
        : [['Pages', `${state.viewports.length}`]]),
      ['Tamper seal', seal ? `ECDSA P-256 · key ${seal.keyId}${state.source.kind === 'image' ? ' (PDF copy)' : ''}` : 'Off'],
      ['File size', `${(main.blob.size / 1024).toFixed(0)} KB`],
    ];
    fillSummary(rows);
    setDoneType(state.source.kind === 'image' ? main.name.split('.').pop() : 'pdf');
    store.addRecent(state.fileName, 'Signed');
    show('done');
  } catch (err) {
    console.error(err);
    const msg = /encrypt/i.test(err?.message) ? 'This PDF is encrypted and cannot be changed.' : `Could not build the PDF: ${err?.message || err}`;
    toast(msg);
  } finally {
    btn.disabled = false;
    labelEl.textContent = label;
  }
});

function setResult(main, alt, hashLabel) {
  if (state.result?.url) URL.revokeObjectURL(state.result.url);
  if (state.result?.altUrl) URL.revokeObjectURL(state.result.altUrl);
  state.result = { ...main, url: URL.createObjectURL(main.blob), altUrl: alt ? URL.createObjectURL(alt.blob) : null };
  const link = $('#download-link');
  link.href = state.result.url;
  link.download = main.name;
  link.textContent = `Download ${main.name.split('.').pop().toUpperCase()}`;
  const altLink = $('#download-alt');
  altLink.hidden = !alt;
  if (alt) { altLink.href = state.result.altUrl; altLink.download = alt.name; }
  $('#done-file').textContent = main.name;
  $('#hash-label').textContent = hashLabel;
  const file = new File([main.blob], main.name, { type: main.type });
  $('#share-btn').hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
}

function setDoneType(ext) {
  const e = String(ext).toLowerCase();
  const kind = e === 'pdf' ? 'pdf' : e === 'docx' ? 'word' : 'img';
  const badge = $('#done-type');
  badge.textContent = e.toUpperCase();
  badge.className = `type-badge type-badge-lg${kind === 'word' ? ' type-badge-word' : kind === 'img' ? ' is-img' : ''}`;
  $('#done-title').textContent = { pdf: 'Your PDF is signed', word: 'Your Word file is signed', img: 'Your image is signed' }[kind];
  const v = $('#done-verify');
  v.hidden = kind === 'word';
  v.textContent = kind === 'img' ? 'Verify the PDF copy' : 'Verify a signed PDF';
}

function fillSummary(rows) {
  const dl = $('#summary-list');
  dl.innerHTML = '';
  for (const [k, v] of rows) {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    dl.append(dt, dd);
  }
}

$('#share-btn').addEventListener('click', async () => {
  const r = state.result;
  if (!r) return;
  try {
    await navigator.share({ files: [new File([r.blob], r.name, { type: r.type })], title: r.name });
  } catch { /* user cancelled */ }
});

$('#copy-hash').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('#done-hash').textContent);
    toast('Hash copied.');
  } catch { toast('Could not copy. Select the text instead.'); }
});

/* ---------------- Boot ---------------- */
fillDateSelects();
$$('[data-date-format]').forEach((sel) => sel.addEventListener('change', () => setDateFormat(sel.value)));
setupFileDrop($('#dropzone'), $('#pdf-input'), openFile);
updateSigPreviews();
rewriteLinks();
show('upload');
// A file handed over from another tool (e.g. "Sign this PDF" after merging).
takeHandOff().then((f) => f && openFile(f)).catch(() => {});

// Expose for debugging in the console.
window.inkwell = { state };
