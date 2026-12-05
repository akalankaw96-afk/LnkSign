// Signature maker: draw, type or photograph a signature and download it as
// a see-through PNG (or a JPG on white). Can also hand it to the signing tool.
import { $, $$, toast, downloadBlob, decodeImage } from './common.js';
import { createSignaturePad } from '../signaturePad.js';
import { textToSignature, photoToSignature, loadImage } from '../imageUtils.js';
import { store } from '../storage.js';

const WIDTHS = { small: 300, medium: 600, large: 1200 };
const state = {
  tab: 'draw', ink: '#1A2350', photoInk: 'original', bg: 'png', size: 'medium',
  font: 'Dancing Script', photo: null, strength: 1, rotate: 0,
  current: null, // data URL of the signature in its chosen ink, trimmed, transparent
};

/* ---------- segmented controls ---------- */
function onSeg(name, fn) {
  const seg = $(`[data-seg="${name}"]`);
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    for (const x of seg.querySelectorAll('button')) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }
    fn(b.dataset.v);
  });
}

/* ---------- inputs ---------- */
const pad = createSignaturePad($('#pad'), { onChange: () => schedule() });
pad.setColor(state.ink);
requestAnimationFrame(() => pad.resize());

onSeg('tab', (t) => {
  state.tab = t;
  for (const p of $$('.tab-panel')) p.hidden = p.dataset.panel !== t;
  $('#pen-wrap').hidden = t !== 'draw';
  $('[data-ink="original"]').hidden = t !== 'photo';
  if (t === 'draw') requestAnimationFrame(() => pad.resize());
  if (t === 'type') $('#type-name').focus();
  refreshInkButtons();
  schedule();
});
onSeg('bg', (v) => { state.bg = v; renderPreview(); });
onSeg('size', (v) => { state.size = v; renderPreview(); });

$('#pad-undo').addEventListener('click', () => pad.undo());
$('#clear').addEventListener('click', () => {
  if (state.tab === 'draw') pad.clear();
  else if (state.tab === 'type') { $('#type-name').value = ''; schedule(); }
  else { state.photo = null; $('#photo-controls').hidden = true; schedule(); }
});
$('#pen-width').addEventListener('input', (e) => { pad.setWidth(Number(e.target.value)); schedule(); });

function refreshInkButtons() {
  const active = state.tab === 'photo' ? state.photoInk : state.ink;
  for (const b of $$('[data-ink]')) b.classList.toggle('on', b.dataset.ink === active);
}
$$('[data-ink]').forEach((b) => b.addEventListener('click', () => {
  if (state.tab === 'photo') state.photoInk = b.dataset.ink;
  else { state.ink = b.dataset.ink; pad.setColor(state.ink); }
  refreshInkButtons();
  schedule();
}));

const nameInput = $('#type-name');
nameInput.value = store.getName();
nameInput.addEventListener('input', () => {
  for (const b of $$('#font-choices button')) b.textContent = nameInput.value || 'Your Name';
  schedule();
});
for (const b of $$('#font-choices button')) {
  b.style.fontFamily = `"${b.dataset.font}", cursive`;
  b.textContent = nameInput.value || 'Your Name';
  b.addEventListener('click', () => {
    state.font = b.dataset.font;
    for (const x of $$('#font-choices button')) x.classList.toggle('active', x === b);
    schedule();
  });
}

$('#photo-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const bmp = await decodeImage(file);
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    c.getContext('2d').drawImage(bmp, 0, 0);
    state.photo = c;
    state.rotate = 0;
    $('#photo-controls').hidden = false;
    schedule();
  } catch (err) { toast(err.message); }
});
$('#photo-strength').addEventListener('input', (e) => { state.strength = Number(e.target.value); schedule(); });
$('#photo-rotate').addEventListener('click', () => { state.rotate = (state.rotate + 90) % 360; schedule(); });

/* ---------- build the signature ---------- */
const PHOTO_INKS = { '#111111': 'black', '#1A2350': 'navy', '#1D4ED8': 'blue' };

async function tint(dataUrl, color) {
  const img = await loadImage(dataUrl);
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}

async function build() {
  if (state.tab === 'draw') return pad.toDataURL();
  if (state.tab === 'type') {
    const t = nameInput.value.trim();
    if (!t) return null;
    store.setName(t);
    return textToSignature(t, state.font, state.ink);
  }
  if (!state.photo) return null;
  const known = PHOTO_INKS[state.photoInk];
  const { dataUrl } = photoToSignature(state.photo, {
    ink: state.photoInk === 'original' ? 'original' : known || 'black',
    strength: state.strength, rotate: state.rotate,
  });
  if (dataUrl && state.photoInk !== 'original' && !known) return tint(dataUrl, state.photoInk); // red
  return dataUrl;
}

let timer = 0;
function schedule() { clearTimeout(timer); timer = setTimeout(async () => { state.current = await build(); renderPreview(); }, 80); }

/** Final image at the chosen size and background. */
async function output() {
  if (!state.current) return null;
  const img = await loadImage(state.current);
  const w = WIDTHS[state.size];
  const h = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * w));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  if (state.bg === 'jpg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
  ctx.drawImage(img, 0, 0, w, h);
  const type = state.bg === 'jpg' ? 'image/jpeg' : 'image/png';
  const blob = await new Promise((r) => c.toBlob(r, type, 0.95));
  return { blob, w, h, ext: state.bg === 'jpg' ? 'jpg' : 'png' };
}

async function renderPreview() {
  const box = $('#preview');
  const has = Boolean(state.current);
  $('#download').disabled = !has;
  $('#use-sign').disabled = !has;
  box.classList.toggle('white', state.bg === 'jpg');
  if (!has) {
    box.innerHTML = `<span class="muted small">${state.tab === 'photo' ? 'Choose a photo of your signature' : state.tab === 'type' ? 'Type your name' : 'Draw your signature on the left'}</span>`;
    $('#size-note').textContent = `${state.size[0].toUpperCase() + state.size.slice(1)}: ${WIDTHS[state.size]} px wide`;
    return;
  }
  box.innerHTML = '';
  const i = document.createElement('img');
  i.src = state.current;
  i.alt = 'Your signature';
  box.append(i);
  const img = await loadImage(state.current);
  const w = WIDTHS[state.size];
  const h = Math.round((img.naturalHeight / img.naturalWidth) * w);
  const use = { small: 'good for email signatures', medium: 'good for documents and emails', large: 'sharp when printed' }[state.size];
  $('#size-note').textContent = `${w} × ${h} px, ${use}`;
}

$('#download').addEventListener('click', async () => {
  const out = await output();
  if (!out) return;
  downloadBlob(out.blob, `signature.${out.ext}`);
  toast('Signature downloaded.');
});

$('#use-sign').addEventListener('click', () => {
  if (!state.current) return;
  // Same site as the signing tool, so it is picked up there. Stays on this device.
  store.setSignature('signature', state.current);
  location.href = '/sign-pdf/';
});

renderPreview();
