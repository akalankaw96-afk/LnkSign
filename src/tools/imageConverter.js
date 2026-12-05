// Image converter: JPG / PNG / WebP, resize and shrink, many files at once.
// Re-drawing on a canvas drops all metadata (location, camera), always.
import JSZip from 'jszip';
import { $, toast, show, pickFiles, pageDrop, decodeImage, isImageFile, formatBytes, downloadBlob } from './common.js';

const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const state = { items: [], format: 'jpg', resize: 'keep', quality: 85, busy: false };
let seq = 0;

const extOf = (f) => (f.name.split('.').pop() || '').toLowerCase().replace('jpeg', 'jpg');
const base = (f) => f.name.replace(/\.[^.]+$/, '') || 'image';

function onSeg(name, fn) {
  const seg = $(`[data-seg="${name}"]`);
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    for (const x of seg.querySelectorAll('button')) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }
    fn(b.dataset.v);
  });
}
const resetResults = () => { for (const it of state.items) { it.result = null; it.note = ''; } render(); };
onSeg('format', (v) => { state.format = v; $('#quality-group').hidden = v === 'png'; resetResults(); });
onSeg('resize', (v) => { state.resize = v; $('#custom-wrap').hidden = v !== 'custom'; resetResults(); });
$('#custom-px').addEventListener('input', resetResults);
const qLabel = () => {
  const q = state.quality;
  $('#quality-label').textContent = `${q}% · ${q >= 92 ? 'best quality' : q >= 75 ? 'good balance' : 'smallest files'}`;
};
$('#quality').addEventListener('input', (e) => { state.quality = Number(e.target.value); qLabel(); resetResults(); });
qLabel();

async function addFiles(files) {
  for (const file of files) {
    if (!isImageFile(file)) { toast(`${file.name} isn't an image.`); continue; }
    const it = { id: ++seq, file, result: null, note: '', error: '' };
    try {
      const bmp = await decodeImage(file);
      it.w = bmp.width; it.h = bmp.height;
      const s = Math.min(1, 112 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s));
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      it.thumb = c.toDataURL('image/jpeg', 0.8);
      bmp.close?.();
    } catch (err) { it.error = err.message; }
    state.items.push(it);
  }
  if (state.items.length) { show('work'); render(); }
}
pickFiles($('#dropzone'), $('#file-input'), addFiles);
pickFiles(null, $('#more-input'), addFiles);
pageDrop(addFiles);

function render() {
  const list = $('#img-list');
  list.innerHTML = '';
  const to = state.format.toUpperCase();
  state.items.forEach((it, i) => {
    const li = document.createElement('li');
    li.className = 'file-row img-row';
    const from = (extOf(it.file) || '?').toUpperCase();
    const status = it.error
      ? '<span class="status bad"></span>'
      : it.result
        ? `<span class="status ok">✓ ${formatBytes(it.result.size)}</span>`
        : '<span class="status muted">Ready</span>';
    li.innerHTML = `
      ${it.thumb ? `<img class="img-thumb" alt="" src="${it.thumb}" />` : '<span class="img-thumb"></span>'}
      <span class="file-text"><b></b><small>${it.w ? `${it.w} × ${it.h} · ` : ''}${formatBytes(it.file.size)}</small></span>
      <span class="fmt"><span class="fmt-from">${from}</span>→<span class="fmt-to">${to}</span></span>
      ${status}
      <span class="row-actions">
        ${it.result ? '<button type="button" class="btn btn-sm" data-act="save">Save</button>' : ''}
        <button type="button" class="icon-btn" data-act="remove" aria-label="Remove"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </span>`;
    li.querySelector('b').textContent = it.file.name;
    if (it.error) li.querySelector('.status').textContent = it.error;
    if (it.note) { const n = document.createElement('small'); n.className = 'row-note'; n.textContent = it.note; li.querySelector('.file-text').append(n); }
    li.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'save') downloadBlob(it.result.blob, it.result.name);
      if (act === 'remove') { state.items.splice(i, 1); if (!state.items.length) show('start'); else render(); }
    });
    list.append(li);
  });
  const ok = state.items.filter((x) => !x.error).length;
  if (!state.busy) $('#convert').textContent = `Convert ${ok} image${ok === 1 ? '' : 's'}`;
  $('#convert').disabled = !ok || state.busy;
  $('#zip').disabled = state.busy || !state.items.some((x) => x.result);
}

function targetSize(w, h) {
  const max = state.resize === 'keep' ? Infinity : state.resize === 'custom' ? Math.max(16, Number($('#custom-px').value) || 1000) : Number(state.resize);
  const s = Math.min(1, max / Math.max(w, h));
  return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
}

async function convertOne(it) {
  const bmp = await decodeImage(it.file);
  const [w, h] = targetSize(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  if (state.format === 'jpg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); } // JPG has no see-through
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const want = MIME[state.format];
  const blob = await new Promise((r) => c.toBlob(r, want, state.quality / 100));
  let ext = state.format;
  it.note = '';
  if (blob.type !== want) { // e.g. a browser that can't write WebP
    ext = blob.type === 'image/png' ? 'png' : 'jpg';
    it.note = `This browser can't save ${state.format.toUpperCase()}, so it was saved as ${ext.toUpperCase()}.`;
  }
  const pct = Math.round((1 - blob.size / it.file.size) * 100);
  if (pct > 0) it.note = it.note || `${pct}% smaller`;
  it.result = { blob, size: blob.size, name: `${base(it.file)}.${ext}` };
}

$('#convert').addEventListener('click', async () => {
  const btn = $('#convert');
  state.busy = true;
  btn.disabled = true;
  const todo = state.items.filter((x) => !x.error);
  for (let i = 0; i < todo.length; i++) {
    btn.textContent = `Converting ${i + 1} of ${todo.length}…`;
    try { await convertOne(todo[i]); } catch (err) { todo[i].error = err.message || 'Could not convert'; }
    render();
  }
  state.busy = false;
  render();
  if (todo.length === 1 && todo[0].result) downloadBlob(todo[0].result.blob, todo[0].result.name);
  else toast('Done. Save each one, or download them all as a ZIP.');
});

$('#zip').addEventListener('click', async () => {
  const zip = new JSZip();
  const used = new Set();
  for (const it of state.items) {
    if (!it.result) continue;
    let name = it.result.name;
    for (let n = 2; used.has(name); n++) name = it.result.name.replace(/(\.[^.]+)$/, ` (${n})$1`);
    used.add(name);
    zip.file(name, it.result.blob);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, 'converted-images.zip');
});
