// Image editor: crop/rotate, adjustments, filters (incl. "Document" scan look),
// hide private details, text and signature. Everything is drawn on canvases in
// the browser; the same pipeline renders the preview and the saved file.
import { $, $$, toast, show, pickFiles, pageDrop, decodeImage, isImageFile, downloadBlob, handOff, takeHandOff } from './common.js';
import { store } from '../storage.js';
import { loadImage } from '../imageUtils.js';

const PREVIEW_MAX = 1400;
const EXPORT_MAX = 6000;

/* ---------- filters ---------- */
const FILTERS = [
  ['original', 'Original', {}, ''],
  ['document', 'Document', { doc: 1 }, 'Makes a phone photo of paper look like a clean scan: white page, dark text. Crop to the page edges for the cleanest result.'],
  ['vivid', 'Vivid', { saturation: 0.6, contrast: 0.12 }, 'Brighter, punchier colours.'],
  ['warm', 'Warm', { warmth: 0.5, saturation: 0.12, sepia: 0.1 }, 'A golden, sunny tone.'],
  ['cool', 'Cool', { warmth: -0.5, brightness: 0.04 }, 'A fresh, blue tone.'],
  ['bw', 'Black & white', { gray: 1, contrast: 0.15 }, 'Classic black and white.'],
  ['vintage', 'Vintage', { sepia: 0.6, contrast: -0.12, fade: 0.14 }, 'Faded, old-photo look.'],
  ['soft', 'Soft', { contrast: -0.18, brightness: 0.07, saturation: -0.12, fade: 0.06 }, 'Gentle and light.'],
];
const FILTER_BY = Object.fromEntries(FILTERS.map((f) => [f[0], f]));

/* ---------- state ---------- */
const fresh = () => ({
  rotate: 0, flipH: false, flipV: false,
  crop: { x: 0, y: 0, w: 1, h: 1 }, aspect: 'free',
  adj: { brightness: 0, contrast: 0, saturation: 0, warmth: 0, sharpness: 0 },
  filter: 'original', strength: 80,
  boxes: [], texts: [], sigs: [],
});
let ed = fresh();
const app = {
  file: null, src: null, small: null, // full-res bitmap, preview-size bitmap
  tool: 'filters', hideStyle: 'black', format: 'jpg',
  selected: null, undo: [], redo: [], cmp: 50,
  processed: null, processedKey: '', // cached oriented + adjusted preview canvas
};
const imgCache = new Map(); // signature data URL -> HTMLImageElement
let seq = 0;
const uid = () => `i${++seq}`;

/* ---------- history ---------- */
const snap = () => JSON.stringify(ed);
function commit(before) {
  app.undo.push(before);
  if (app.undo.length > 60) app.undo.shift();
  app.redo = [];
  syncButtons();
}
function restore(s) { ed = JSON.parse(s); app.selected = null; loadSigImages().then(() => { syncControls(); render(); }); }
$('#undo').addEventListener('click', () => { if (!app.undo.length) return; app.redo.push(snap()); restore(app.undo.pop()); syncButtons(); });
$('#redo').addEventListener('click', () => { if (!app.redo.length) return; app.undo.push(snap()); restore(app.redo.pop()); syncButtons(); });
$('#reset').addEventListener('click', () => { const b = snap(); ed = fresh(); commit(b); syncControls(); render(); toast('Back to the original photo.'); });
function syncButtons() { $('#undo').disabled = !app.undo.length; $('#redo').disabled = !app.redo.length; }
document.addEventListener('keydown', (e) => {
  if ($('#view-work').hidden || e.target.matches('input, textarea')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? $('#redo') : $('#undo')).click(); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && app.selected) { e.preventDefault(); removeItem(app.selected); }
});

/* ---------- opening a photo ---------- */
async function openFile(files) {
  const file = files.find(isImageFile);
  if (!file) return toast('Please choose a photo (JPG, PNG or WebP).');
  try {
    const src = await decodeImage(file);
    const s = Math.min(1, PREVIEW_MAX / Math.max(src.width, src.height));
    const small = await createImageBitmap(src, { resizeWidth: Math.round(src.width * s), resizeHeight: Math.round(src.height * s), resizeQuality: 'high' });
    app.src?.close?.();
    app.file = file; app.src = src; app.small = small;
    ed = fresh(); app.undo = []; app.redo = []; app.selected = null; app.processedKey = '';
    $('#ed-info').textContent = `${file.name} · ${src.width} × ${src.height}`;
    show('work');
    syncControls(); syncButtons();
    setTool(app.tool);
  } catch (err) { toast(err.message); }
}
pickFiles($('#dropzone'), $('#file-input'), openFile);
pageDrop(openFile);

/* ---------- geometry ---------- */
const orientedSize = (bmp) => (ed.rotate % 180 ? [bmp.height, bmp.width] : [bmp.width, bmp.height]);

/** Draw the bitmap rotated/flipped onto a new canvas at the given scale. */
function orient(bmp, scale = 1) {
  const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
  const turned = ed.rotate % 180 !== 0;
  const c = document.createElement('canvas');
  c.width = turned ? h : w; c.height = turned ? w : h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((ed.rotate * Math.PI) / 180);
  ctx.scale(ed.flipH ? -1 : 1, ed.flipV ? -1 : 1);
  ctx.drawImage(bmp, -w / 2, -h / 2, w, h);
  return c;
}

/* ---------- pixel processing ---------- */
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

function docScan(d, W, H, k) {
  // Same idea as the signature cleaner: estimate the paper's brightness around
  // each pixel, then make paper white and ink dark. Fixes shadows and colour casts.
  const N = W * H;
  const L = new Float32Array(N);
  for (let i = 0, p = 0; i < N; i++, p += 4) L[i] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
  const B = Math.max(12, Math.round(Math.max(W, H) / 36));
  const gw = Math.ceil(W / B), gh = Math.ceil(H / B);
  const grid = new Float32Array(gw * gh), hist = new Uint32Array(256);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    hist.fill(0); let n = 0;
    for (let y = gy * B; y < Math.min(H, (gy + 1) * B); y++) for (let x = gx * B; x < Math.min(W, (gx + 1) * B); x++) { hist[L[y * W + x] | 0]++; n++; }
    let acc = 0, v = 255; for (; v > 0; v--) { acc += hist[v]; if (acc >= n * 0.12) break; }
    grid[gy * gw + gx] = v;
  }
  // Smooth the map (average of each block and its neighbours) so the result
  // has no blocky edges. Each area is judged against its own surroundings, so a
  // table around the page turns light instead of black.
  const g2 = new Float32Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    let sum = 0, n = 0, m = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const x = gx + i, y = gy + j; if (x >= 0 && y >= 0 && x < gw && y < gh) { const v = grid[y * gw + x]; sum += v; n++; m = Math.max(m, v); } }
    g2[gy * gw + gx] = Math.max(grid[gy * gw + gx], (sum / n + m) / 2 * 0.92);
  }
  for (let y = 0; y < H; y++) {
    const fy = Math.min(gh - 1, Math.max(0, y / B - 0.5)), y0 = fy | 0, y1 = Math.min(gh - 1, y0 + 1), ay = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(gw - 1, Math.max(0, x / B - 0.5)), x0 = fx | 0, x1 = Math.min(gw - 1, x0 + 1), ax = fx - x0;
      const bg = Math.max(40, (g2[y0 * gw + x0] * (1 - ax) + g2[y0 * gw + x1] * ax) * (1 - ay) + (g2[y1 * gw + x0] * (1 - ax) + g2[y1 * gw + x1] * ax) * ay);
      const i = y * W + x, p = i * 4;
      let v = Math.min(1, L[i] / bg);
      v = Math.max(0, Math.min(1, (v - 0.5) / 0.4));
      v = 255 * Math.pow(v, 1.6);
      d[p] += (v - d[p]) * k; d[p + 1] += (v - d[p + 1]) * k; d[p + 2] += (v - d[p + 2]) * k;
    }
  }
}

function processPixels(canvas) {
  const f = FILTER_BY[ed.filter][2];
  const k = ed.strength / 100;
  const a = ed.adj;
  const P = {
    brightness: a.brightness / 100 * 0.5 + (f.brightness || 0) * k,
    contrast: a.contrast / 100 * 0.7 + (f.contrast || 0) * k,
    saturation: a.saturation / 100 + (f.saturation || 0) * k,
    warmth: a.warmth / 100 + (f.warmth || 0) * k,
    sepia: (f.sepia || 0) * k, gray: (f.gray || 0) * k, fade: (f.fade || 0) * k,
  };
  const plain = !f.doc && !a.sharpness && Object.values(P).every((v) => Math.abs(v) < 1e-6);
  if (plain) return;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const W = canvas.width, H = canvas.height;
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  if (f.doc && k > 0) docScan(d, W, H, k);
  const bMul = 1 + P.brightness, cMul = 1 + P.contrast, sMul = 1 + P.saturation;
  const wr = P.warmth * 28, wb = -P.warmth * 28, wg = P.warmth * 4;
  for (let p = 0; p < d.length; p += 4) {
    let r = d[p], g = d[p + 1], b = d[p + 2];
    r *= bMul; g *= bMul; b *= bMul;
    r = (r - 128) * cMul + 128; g = (g - 128) * cMul + 128; b = (b - 128) * cMul + 128;
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    r = l + (r - l) * sMul; g = l + (g - l) * sMul; b = l + (b - l) * sMul;
    r += wr; g += wg; b += wb;
    if (P.sepia) {
      const sr = 0.393 * r + 0.769 * g + 0.189 * b, sg = 0.349 * r + 0.686 * g + 0.168 * b, sb = 0.272 * r + 0.534 * g + 0.131 * b;
      r += (sr - r) * P.sepia; g += (sg - g) * P.sepia; b += (sb - b) * P.sepia;
    }
    if (P.gray) { const m = 0.299 * r + 0.587 * g + 0.114 * b; r += (m - r) * P.gray; g += (m - g) * P.gray; b += (m - b) * P.gray; }
    if (P.fade) { r = r * (1 - P.fade) + 215 * P.fade; g = g * (1 - P.fade) + 205 * P.fade; b = b * (1 - P.fade) + 190 * P.fade; }
    d[p] = clamp(r); d[p + 1] = clamp(g); d[p + 2] = clamp(b);
  }
  if (a.sharpness > 0) sharpen(d, W, H, a.sharpness / 100);
  ctx.putImageData(img, 0, 0);
}

function sharpen(d, W, H, amt) {
  const src = new Uint8ClampedArray(d);
  const s = amt * 1.2;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const p = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) {
      const i = p + c;
      const avg = (src[i - 4] + src[i + 4] + src[i - W * 4] + src[i + W * 4]) / 4;
      d[i] = clamp(src[i] + (src[i] - avg) * s);
    }
  }
}

/* ---------- compositing (shared by preview and export) ---------- */
/**
 * @param {HTMLCanvasElement} base oriented + processed image (full frame)
 * @param {{crop?: boolean, items?: boolean}} opt
 */
function composite(base, { crop = true, items = true } = {}) {
  const W = base.width, H = base.height;
  const c = crop ? ed.crop : { x: 0, y: 0, w: 1, h: 1 };
  const cx = Math.round(c.x * W), cy = Math.round(c.y * H);
  const cw = Math.max(1, Math.round(c.w * W)), ch = Math.max(1, Math.round(c.h * H));
  const out = document.createElement('canvas');
  out.width = cw; out.height = ch;
  const ctx = out.getContext('2d');
  ctx.drawImage(base, cx, cy, cw, ch, 0, 0, cw, ch);
  if (!items) return out;
  const minSide = Math.min(W, H);
  const px = (nx) => nx * W - cx, py = (ny) => ny * H - cy;
  for (const bx of ed.boxes) {
    const x = Math.round(px(bx.x)), y = Math.round(py(bx.y)), w = Math.round(bx.w * W), h = Math.round(bx.h * H);
    if (w < 2 || h < 2) continue;
    if (bx.style === 'black') { ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h); continue; }
    const region = document.createElement('canvas');
    region.width = w; region.height = h;
    region.getContext('2d').drawImage(out, x, y, w, h, 0, 0, w, h);
    const block = Math.max(4, Math.round(Math.min(w, h) / (bx.style === 'pixel' ? 9 : 5)));
    const sw = Math.max(1, Math.round(w / block)), sh = Math.max(1, Math.round(h / block));
    const tiny = document.createElement('canvas');
    tiny.width = sw; tiny.height = sh;
    const tctx = tiny.getContext('2d');
    tctx.imageSmoothingQuality = 'high';
    tctx.drawImage(region, 0, 0, sw, sh);
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.imageSmoothingEnabled = bx.style !== 'pixel';
    ctx.imageSmoothingQuality = 'high';
    if (bx.style === 'blur') {
      // Blur by shrinking and growing twice; strong enough to make text unreadable.
      const mid = document.createElement('canvas');
      mid.width = Math.max(1, sw * 3); mid.height = Math.max(1, sh * 3);
      const mctx = mid.getContext('2d'); mctx.imageSmoothingQuality = 'high';
      mctx.drawImage(tiny, 0, 0, mid.width, mid.height);
      tctx.clearRect(0, 0, sw, sh); tctx.drawImage(mid, 0, 0, sw, sh);
      ctx.drawImage(tiny, x - block, y - block, w + 2 * block, h + 2 * block);
    } else {
      ctx.drawImage(tiny, x, y, w, h);
    }
    ctx.restore();
  }
  for (const s of ed.sigs) {
    const img = imgCache.get(s.src);
    if (!img) continue;
    const w = s.w * W, h = w * (img.naturalHeight / img.naturalWidth);
    ctx.drawImage(img, px(s.x) - w / 2, py(s.y) - h / 2, w, h);
  }
  for (const t of ed.texts) {
    const size = t.size / 100 * minSide;
    ctx.font = `${t.bold ? 700 : 500} ${size}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, px(t.x), py(t.y));
  }
  return out;
}

function processedPreview() {
  const key = JSON.stringify([ed.rotate, ed.flipH, ed.flipV, ed.adj, ed.filter, ed.strength]);
  if (key !== app.processedKey) {
    const c = orient(app.small);
    processPixels(c);
    app.processed = c;
    app.processedKey = key;
  }
  return app.processed;
}

/* ---------- preview rendering ---------- */
const view = $('#view'), before = $('#before'), overlay = $('#overlay'), stage = $('#stage');
let raf = 0;
function render() { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }

function draw() {
  if (!app.small) return;
  const cropping = app.tool === 'crop';
  const base = processedPreview();
  const out = composite(base, { crop: !cropping, items: !cropping });
  // Fit inside the stage area.
  const wrap = $('#stage-wrap');
  const maxW = Math.max(200, wrap.clientWidth - 48), maxH = Math.max(200, wrap.clientHeight - 64);
  const s = Math.min(maxW / out.width, maxH / out.height, 2);
  const dw = Math.round(out.width * s), dh = Math.round(out.height * s);
  view.width = out.width; view.height = out.height;
  view.getContext('2d').drawImage(out, 0, 0);
  for (const el of [view, before, stage]) { el.style.width = `${dw}px`; el.style.height = `${dh}px`; }
  // Before/after compare (adjust + filters).
  const comparing = (app.tool === 'filters' || app.tool === 'adjust');
  $('#cmp').hidden = !comparing;
  before.hidden = !comparing;
  if (comparing) {
    const plain = orient(app.small);
    const b = composite(plain, { crop: true, items: false });
    before.width = b.width; before.height = b.height;
    before.getContext('2d').drawImage(b, 0, 0);
    setCompare(app.cmp);
  }
  drawOverlay(dw, dh);
  updateOutSize();
}

/* ---------- compare slider ---------- */
function setCompare(p) {
  app.cmp = Math.max(0, Math.min(100, p));
  before.style.clipPath = `inset(0 ${100 - app.cmp}% 0 0)`;
  $('#cmp').style.left = `${app.cmp}%`;
}
$('#cmp').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const r = stage.getBoundingClientRect();
  const move = (ev) => setCompare(((ev.clientX - r.left) / r.width) * 100);
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
});

/* ---------- overlay: crop frame, boxes, text, signatures ---------- */
function toDisp(nx, ny) { const c = ed.crop; return [((nx - c.x) / c.w) * 100, ((ny - c.y) / c.h) * 100]; }

function drawOverlay() {
  overlay.innerHTML = '';
  overlay.className = `ed-overlay tool-${app.tool}`;
  if (app.tool === 'crop') return drawCropFrame();
  const [W, H] = orientedSize(app.small);
  const minSide = Math.min(W, H);
  const c = ed.crop;
  const add = (it, kind, l, t, w, h, label) => {
    const el = document.createElement('div');
    el.className = `ov-item ov-${kind}${app.selected === it.id ? ' sel' : ''}`;
    el.style.left = `${l}%`; el.style.top = `${t}%`; el.style.width = `${w}%`; el.style.height = `${h}%`;
    el.dataset.id = it.id;
    el.innerHTML = `<span class="ov-handle" data-handle="1"></span><button type="button" class="ov-x" aria-label="Remove ${label}">×</button>`;
    overlay.append(el);
  };
  for (const b of ed.boxes) { const [l, t] = toDisp(b.x, b.y); add(b, 'box', l, t, (b.w / c.w) * 100, (b.h / c.h) * 100, 'hidden area'); }
  for (const s of ed.sigs) {
    const img = imgCache.get(s.src); if (!img) continue;
    const hN = (s.w * W * (img.naturalHeight / img.naturalWidth)) / H;
    const [l, t] = toDisp(s.x - s.w / 2, s.y - hN / 2);
    add(s, 'sig', l, t, (s.w / c.w) * 100, (hN / c.h) * 100, 'signature');
  }
  const mctx = document.createElement('canvas').getContext('2d');
  for (const t of ed.texts) {
    const size = (t.size / 100) * minSide;
    mctx.font = `${t.bold ? 700 : 500} ${size}px Inter, system-ui, sans-serif`;
    const wN = (mctx.measureText(t.text).width + size * 0.4) / W, hN = (size * 1.25) / H;
    const [l, tp] = toDisp(t.x - wN / 2, t.y - hN / 2);
    add(t, 'text', l, tp, (wN / c.w) * 100, (hN / c.h) * 100, 'text');
  }
}

function drawCropFrame() {
  const c = ed.crop;
  const el = document.createElement('div');
  el.className = 'crop-frame';
  el.style.left = `${c.x * 100}%`; el.style.top = `${c.y * 100}%`; el.style.width = `${c.w * 100}%`; el.style.height = `${c.h * 100}%`;
  el.innerHTML = '<span class="grid-v"></span><span class="grid-h"></span>' + ['nw', 'ne', 'sw', 'se'].map((k) => `<span class="crop-h ${k}" data-corner="${k}"></span>`).join('');
  overlay.append(el);
}

const findItem = (id) => ed.boxes.find((x) => x.id === id) || ed.texts.find((x) => x.id === id) || ed.sigs.find((x) => x.id === id);
function removeItem(id) {
  const b = snap();
  ed.boxes = ed.boxes.filter((x) => x.id !== id); ed.texts = ed.texts.filter((x) => x.id !== id); ed.sigs = ed.sigs.filter((x) => x.id !== id);
  if (app.selected === id) app.selected = null;
  commit(b); syncControls(); render();
}

overlay.addEventListener('pointerdown', (e) => {
  const r = overlay.getBoundingClientRect();
  const [W, H] = orientedSize(app.small);
  const c = ed.crop;
  const start = { x: e.clientX, y: e.clientY };
  const toN = (dx, dy, frame = c) => [(dx / r.width) * frame.w, (dy / r.height) * frame.h];
  const b4 = snap();
  let changed = false;
  const finish = (onMove, onEnd) => {
    e.preventDefault();
    const move = (ev) => { changed = true; onMove(ev.clientX - start.x, ev.clientY - start.y, ev); render(); };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      const keep = onEnd ? onEnd() : true;
      if (changed && keep) commit(b4);
      syncControls();
      render();
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };

  // Crop tool: move or resize the frame (in full-frame coordinates).
  if (app.tool === 'crop') {
    const corner = e.target.dataset.corner;
    const o = { ...ed.crop };
    const full = { w: 1, h: 1 };
    if (!e.target.closest('.crop-frame')) return;
    return finish((dx, dy) => {
      const [nx, ny] = toN(dx, dy, full);
      if (!corner) {
        ed.crop.x = Math.min(1 - o.w, Math.max(0, o.x + nx));
        ed.crop.y = Math.min(1 - o.h, Math.max(0, o.y + ny));
        return;
      }
      let { x, y, w, h } = o;
      if (corner.includes('e')) w = o.w + nx; else { w = o.w - nx; x = o.x + nx; }
      if (corner.includes('s')) h = o.h + ny; else { h = o.h - ny; y = o.y + ny; }
      const ratio = aspectRatio();
      if (ratio) { h = (w * W) / (ratio * H); if (corner.includes('n')) y = o.y + o.h - h; }
      const min = 0.05;
      if (w < min || h < min) return;
      if (x < 0 || y < 0 || x + w > 1.0001 || y + h > 1.0001) return;
      ed.crop = { x, y, w, h };
    });
  }

  const itemEl = e.target.closest('.ov-item');
  if (e.target.classList.contains('ov-x')) { removeItem(itemEl.dataset.id); return; }
  if (itemEl) {
    const it = findItem(itemEl.dataset.id);
    app.selected = it.id;
    syncControls();
    const o = JSON.parse(JSON.stringify(it));
    const resizing = Boolean(e.target.dataset.handle);
    return finish((dx, dy) => {
      const [nx, ny] = toN(dx, dy);
      if (!resizing) { it.x = o.x + nx; it.y = o.y + ny; return; }
      if (o.style !== undefined) { it.w = Math.max(0.01, o.w + nx); it.h = Math.max(0.01, o.h + ny); }
      else if (o.src) it.w = Math.max(0.03, o.w + nx * 2);
      else it.size = Math.max(1, o.size * (1 + (dy / r.height) * 2.2));
    });
  }

  // Hide tool: drag on the photo to draw a new box.
  if (app.tool === 'hide') {
    const [x0, y0] = [c.x + ((e.clientX - r.left) / r.width) * c.w, c.y + ((e.clientY - r.top) / r.height) * c.h];
    const box = { id: uid(), x: x0, y: y0, w: 0, h: 0, style: app.hideStyle };
    ed.boxes.push(box);
    app.selected = box.id;
    return finish((dx, dy) => {
      const [nx, ny] = toN(dx, dy);
      box.x = Math.min(x0, x0 + nx); box.y = Math.min(y0, y0 + ny);
      box.w = Math.abs(nx); box.h = Math.abs(ny);
    }, () => {
      // A tap without a drag doesn't leave a tiny box behind.
      if (box.w * W > 6 && box.h * H > 6) return true;
      ed.boxes = ed.boxes.filter((b) => b !== box);
      app.selected = null;
      return false;
    });
  }
  if (app.selected) { app.selected = null; syncControls(); render(); }
});
/* ---------- tools ---------- */
const HINTS = {
  crop: 'Drag the corners to crop. Drag inside to move.',
  adjust: 'Drag the handle on the photo to compare before and after.',
  filters: 'Drag the handle on the photo to compare before and after.',
  hide: 'Drag a box over anything you want to hide.',
  text: 'Type your text on the right, then drag it into place.',
  sign: 'Add your signature, then drag it into place.',
};
function setTool(t) {
  app.tool = t;
  for (const b of $$('.rail-btn')) b.classList.toggle('on', b.dataset.tool === t);
  for (const p of $$('.ed-tool')) p.hidden = p.dataset.panel !== t;
  $('#ed-hint').textContent = HINTS[t];
  if (t === 'filters') renderFilterGrid();
  if (t === 'sign') renderSavedSig();
  render();
}
$$('.rail-btn').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));

function onSeg(name, fn) {
  const seg = $(`[data-seg="${name}"]`);
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    for (const x of seg.querySelectorAll('button')) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }
    fn(b.dataset.v);
  });
}

/* crop */
function aspectRatio() {
  const [W, H] = orientedSize(app.small);
  return { free: 0, 1: 1, a4: 210 / 297, '4:3': W >= H ? 4 / 3 : 3 / 4, '16:9': W >= H ? 16 / 9 : 9 / 16, id: 35 / 45 }[ed.aspect];
}
$$('#aspect-chips .chip').forEach((b) => b.addEventListener('click', () => {
  const b4 = snap();
  ed.aspect = b.dataset.aspect;
  const r = aspectRatio();
  if (r) {
    const [W, H] = orientedSize(app.small);
    let w = 1, h = (W / r) / H;
    if (h > 1) { h = 1; w = (H * r) / W; }
    ed.crop = { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
  }
  commit(b4); syncControls(); render();
}));
$('#crop-reset').addEventListener('click', () => { const b4 = snap(); ed.crop = { x: 0, y: 0, w: 1, h: 1 }; ed.aspect = 'free'; commit(b4); syncControls(); render(); });

function mapItems(fn) {
  for (const b of ed.boxes) Object.assign(b, fn(b.x, b.y, b.w, b.h));
  for (const t of ed.texts) { const p = fn(t.x, t.y, 0, 0); t.x = p.x; t.y = p.y; }
  for (const s of ed.sigs) { const p = fn(s.x, s.y, 0, 0); s.x = p.x; s.y = p.y; }
  Object.assign(ed.crop, fn(ed.crop.x, ed.crop.y, ed.crop.w, ed.crop.h));
}
$$('[data-rot]').forEach((b) => b.addEventListener('click', () => {
  const b4 = snap();
  const cw = Number(b.dataset.rot) > 0;
  // Keep everything in place on the photo as it turns.
  mapItems((x, y, w, h) => (cw ? { x: 1 - y - h, y: x, w: h, h: w } : { x: y, y: 1 - x - w, w: h, h: w }));
  ed.rotate = (ed.rotate + (cw ? 90 : 270)) % 360;
  commit(b4); render();
}));
$$('[data-flip]').forEach((b) => b.addEventListener('click', () => {
  const b4 = snap();
  const h = b.dataset.flip === 'h';
  mapItems((x, y, w, hh) => (h ? { x: 1 - x - w, y, w, h: hh } : { x, y: 1 - y - hh, w, h: hh }));
  const sideways = ed.rotate % 180 !== 0;
  if (h !== sideways) ed.flipH = !ed.flipH; else ed.flipV = !ed.flipV;
  commit(b4); render();
}));

/* adjust */
let adjBefore = null;
$$('[data-adj]').forEach((s) => {
  s.addEventListener('pointerdown', () => { adjBefore = snap(); });
  s.addEventListener('input', () => { adjBefore ??= snap(); ed.adj[s.dataset.adj] = Number(s.value); $(`#${s.id}-val`).textContent = s.value; render(); });
  s.addEventListener('change', () => { if (adjBefore) commit(adjBefore); adjBefore = null; scheduleFilterGrid(); });
});
$('#adj-reset').addEventListener('click', () => { const b4 = snap(); ed.adj = fresh().adj; commit(b4); syncControls(); render(); });

/* filters */
let gridTimer = 0;
const scheduleFilterGrid = () => { clearTimeout(gridTimer); gridTimer = setTimeout(() => app.tool === 'filters' && renderFilterGrid(), 200); };
function renderFilterGrid() {
  if (!app.small) return;
  const grid = $('#filter-grid');
  grid.innerHTML = '';
  const s = Math.min(1, 220 / Math.max(app.small.width, app.small.height));
  const keep = { filter: ed.filter, strength: ed.strength };
  const small = orient(app.small, s);
  for (const [key, name] of FILTERS) {
    const c = document.createElement('canvas');
    c.width = small.width; c.height = small.height;
    c.getContext('2d').drawImage(small, 0, 0);
    ed.filter = key; ed.strength = key === keep.filter ? keep.strength : 80;
    processPixels(c);
    const cropped = composite(c, { crop: true, items: false });
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `filter-btn${key === keep.filter ? ' on' : ''}`;
    b.dataset.filter = key;
    const thumb = document.createElement('canvas');
    const side = 96; thumb.width = side; thumb.height = side;
    const tctx = thumb.getContext('2d');
    const k = Math.max(side / cropped.width, side / cropped.height);
    tctx.drawImage(cropped, (side - cropped.width * k) / 2, (side - cropped.height * k) / 2, cropped.width * k, cropped.height * k);
    b.append(thumb);
    const label = document.createElement('span'); label.textContent = name; b.append(label);
    b.addEventListener('click', () => {
      const b4 = snap();
      ed.filter = key;
      commit(b4);
      for (const x of $$('.filter-btn')) x.classList.toggle('on', x === b);
      syncControls(); render();
    });
    grid.append(b);
  }
  Object.assign(ed, keep);
}
let strengthBefore = null;
$('#strength').addEventListener('input', (e) => { strengthBefore ??= snap(); ed.strength = Number(e.target.value); $('#strength-val').textContent = `${ed.strength}%`; render(); });
$('#strength').addEventListener('change', () => { if (strengthBefore) commit(strengthBefore); strengthBefore = null; });

/* hide */
onSeg('hide', (v) => {
  app.hideStyle = v;
  const it = ed.boxes.find((b) => b.id === app.selected);
  if (it) { const b4 = snap(); it.style = v; commit(b4); render(); syncControls(); }
});

/* text */
$('#text-add').addEventListener('click', () => {
  const text = $('#text-input').value.trim();
  if (!text) { $('#text-input').focus(); return toast('Type some text first.'); }
  const b4 = snap();
  const c = ed.crop;
  const t = { id: uid(), text, x: c.x + c.w / 2, y: c.y + c.h / 2, size: 6, color: '#111111', bold: true };
  ed.texts.push(t); app.selected = t.id;
  commit(b4); syncControls(); render();
});
$('#text-input').addEventListener('input', (e) => {
  const t = ed.texts.find((x) => x.id === app.selected);
  if (t && e.target.value.trim()) { t.text = e.target.value; render(); }
});
$('#text-size').addEventListener('input', (e) => { const t = ed.texts.find((x) => x.id === app.selected); if (t) { t.size = Number(e.target.value); render(); } });
$$('#text-colors [data-color]').forEach((b) => b.addEventListener('click', () => {
  const t = ed.texts.find((x) => x.id === app.selected); if (!t) return;
  const b4 = snap(); t.color = b.dataset.color; commit(b4); syncControls(); render();
}));
$('#text-bold').addEventListener('click', () => { const t = ed.texts.find((x) => x.id === app.selected); if (!t) return; const b4 = snap(); t.bold = !t.bold; commit(b4); syncControls(); render(); });
$('#text-delete').addEventListener('click', () => app.selected && removeItem(app.selected));

/* signature */
async function loadSigImages() {
  for (const s of ed.sigs) if (!imgCache.has(s.src)) imgCache.set(s.src, await loadImage(s.src));
}
function renderSavedSig() {
  const sig = store.getSignature('signature');
  const box = $('#sig-saved');
  box.innerHTML = sig ? `<img alt="Your saved signature" src="${sig}" />` : '<span class="muted small">No signature saved on this device yet.</span>';
  $('#sig-add').disabled = !sig;
}
$('#sig-add').addEventListener('click', async () => {
  const src = store.getSignature('signature');
  if (!src) return;
  const b4 = snap();
  const c = ed.crop;
  const s = { id: uid(), src, x: c.x + c.w * 0.68, y: c.y + c.h * 0.8, w: c.w * 0.3 };
  imgCache.set(src, imgCache.get(src) || await loadImage(src));
  ed.sigs.push(s); app.selected = s.id;
  commit(b4); render();
});

/* ---------- keeping controls in sync with the state ---------- */
function syncControls() {
  for (const s of $$('[data-adj]')) { s.value = ed.adj[s.dataset.adj]; $(`#${s.id}-val`).textContent = s.value; }
  $('#strength').value = ed.strength; $('#strength-val').textContent = `${ed.strength}%`;
  $('#filter-tip').textContent = FILTER_BY[ed.filter][3];
  $('#filter-tip').hidden = !FILTER_BY[ed.filter][3];
  for (const b of $$('.filter-btn')) b.classList.toggle('on', b.dataset.filter === ed.filter);
  for (const b of $$('#aspect-chips .chip')) b.classList.toggle('on', b.dataset.aspect === ed.aspect);
  // hidden areas list
  const list = $('#hide-list');
  list.innerHTML = '';
  const names = { blur: 'Blur', black: 'Black box', pixel: 'Pixelate' };
  ed.boxes.forEach((b, i) => {
    const li = document.createElement('li');
    li.className = `item-row${b.id === app.selected ? ' sel' : ''}`;
    li.innerHTML = `<span class="swatch sw-${b.style}"></span><span class="grow">${names[b.style]} ${i + 1}</span><button type="button" class="icon-btn" aria-label="Remove">×</button>`;
    li.querySelector('button').addEventListener('click', () => removeItem(b.id));
    li.addEventListener('click', (e) => { if (e.target.closest('button')) return; app.selected = b.id; syncControls(); render(); });
    list.append(li);
  });
  $('#hide-count').textContent = `Hidden areas (${ed.boxes.length})`;
  const selBox = ed.boxes.find((b) => b.id === app.selected);
  if (selBox) for (const x of $$('[data-seg="hide"] button')) x.classList.toggle('on', x.dataset.v === selBox.style);
  // text options
  const t = ed.texts.find((x) => x.id === app.selected);
  $('#text-opts').hidden = !t;
  if (t) {
    $('#text-input').value = t.text;
    $('#text-size').value = t.size;
    for (const b of $$('#text-colors [data-color]')) b.classList.toggle('on', b.dataset.color === t.color);
    $('#text-bold').classList.toggle('on', t.bold);
  }
}

/* ---------- saving ---------- */
onSeg('format', (v) => { app.format = v; updateOutSize(); });
$('#smaller').addEventListener('change', updateOutSize);

function exportScale() {
  const [W, H] = orientedSize(app.src);
  const cw = W * ed.crop.w, ch = H * ed.crop.h;
  const cap = $('#smaller').checked ? 2000 : EXPORT_MAX;
  return Math.min(1, cap / Math.max(cw, ch));
}
function updateOutSize() {
  if (!app.src) return;
  const [W, H] = orientedSize(app.src);
  const s = exportScale();
  $('#out-size').textContent = `${Math.round(W * ed.crop.w * s)} × ${Math.round(H * ed.crop.h * s)} px`;
}

async function exportBlob() {
  const s = exportScale();
  const scaled = s < 1 ? await createImageBitmap(app.src, { resizeWidth: Math.round(app.src.width * s), resizeHeight: Math.round(app.src.height * s), resizeQuality: 'high' }) : app.src;
  const base = orient(scaled);
  processPixels(base);
  const out = composite(base);
  let canvas = out;
  if (app.format === 'jpg') { // JPG has no see-through areas
    canvas = document.createElement('canvas');
    canvas.width = out.width; canvas.height = out.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(out, 0, 0);
  }
  const mime = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[app.format];
  const blob = await new Promise((r) => canvas.toBlob(r, mime, $('#smaller').checked ? 0.8 : 0.92));
  const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
  const name = `${app.file.name.replace(/\.[^.]+$/, '') || 'photo'}-edited.${ext}`;
  return { blob, name, ext };
}

async function withBusy(btn, label, fn) {
  const old = btn.innerHTML;
  btn.disabled = true; btn.textContent = label;
  try { await fn(); } catch (err) { console.error(err); toast('Something went wrong saving the image.'); }
  finally { btn.disabled = false; btn.innerHTML = old; }
}
$('#download').addEventListener('click', () => withBusy($('#download'), 'Saving…', async () => {
  const { blob, name, ext } = await exportBlob();
  downloadBlob(blob, name);
  toast(ext !== app.format ? `This browser can't save ${app.format.toUpperCase()}, so it was saved as ${ext.toUpperCase()}.` : 'Image saved.');
}));
$('#to-pdf').addEventListener('click', () => withBusy($('#to-pdf'), 'Preparing…', async () => { const { blob, name } = await exportBlob(); await handOff(blob, name, '/images-to-pdf/'); }));
$('#to-sign').addEventListener('click', () => withBusy($('#to-sign'), 'Preparing…', async () => { const { blob, name } = await exportBlob(); await handOff(blob, name, '/sign-pdf/'); }));

window.addEventListener('resize', render);
syncButtons();
takeHandOff().then((f) => f && openFile([f]));
window.imageEditor = { get ed() { return ed; }, app }; // for debugging in the console
