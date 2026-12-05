// Images to PDF: photos or scans -> one PDF, in the user's order.
import { PDFDocument } from 'pdf-lib';
import { $, $$, toast, show, pickFiles, pageDrop, decodeImage, isImageFile, formatBytes, showDone, takeHandOff, ICONS } from './common.js';

const PAGE = { a4: [595.28, 841.89], letter: [612, 792] };
const MARGIN = { none: 0, small: 24, large: 54 };
const state = { items: [], selected: null, size: 'a4', orient: 'auto', margin: 'small' };
let seq = 0;

function onSeg(name, fn) {
  const seg = $(`[data-seg="${name}"]`);
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    for (const x of seg.querySelectorAll('button')) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }
    fn(b.dataset.v);
  });
}
onSeg('size', (v) => { state.size = v; $('#orient-group').hidden = v === 'fit'; render(); });
onSeg('orient', (v) => { state.orient = v; render(); });
onSeg('margin', (v) => { state.margin = v; render(); });

/* ---------- adding photos ---------- */
async function thumbOf(bmp) {
  const s = Math.min(1, 360 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.8);
}

async function addFiles(files) {
  const imgs = files.filter(isImageFile);
  if (!imgs.length) return toast('Please choose photos (JPG, PNG or WebP).');
  let failed = 0;
  for (const file of imgs) {
    try {
      const bmp = await decodeImage(file);
      state.items.push({ id: ++seq, file, w: bmp.width, h: bmp.height, rotate: 0, thumb: await thumbOf(bmp) });
      bmp.close?.();
    } catch (err) {
      failed++;
      if (failed === 1) toast(`${file.name}: ${err.message}`);
    }
  }
  if (state.items.length) { show('work'); render(); }
}
pickFiles($('#dropzone'), $('#file-input'), addFiles);
pickFiles(null, $('#more-input'), addFiles);
pageDrop(addFiles);

/* ---------- page layout ---------- */
function pageFor(item) {
  const rot = item.rotate % 180 !== 0;
  const iw = rot ? item.h : item.w;
  const ih = rot ? item.w : item.h;
  const m = MARGIN[state.margin];
  if (state.size === 'fit') {
    const s = 842 / Math.max(iw, ih);
    return { pw: iw * s + 2 * m, ph: ih * s + 2 * m, iw, ih, m };
  }
  let [pw, ph] = PAGE[state.size];
  const land = state.orient === 'landscape' || (state.orient === 'auto' && iw > ih);
  if (land) [pw, ph] = [ph, pw];
  return { pw, ph, iw, ih, m };
}

/* ---------- rendering the page grid ---------- */
function render() {
  const n = state.items.length;
  $('#count-line').textContent = n
    ? `${n} photo${n === 1 ? '' : 's'} → a ${n}-page PDF. Drag to change the order.`
    : 'Add some photos to begin.';
  const grid = $('#page-grid');
  grid.innerHTML = '';
  state.items.forEach((it, i) => {
    const { pw, ph, iw, ih, m } = pageFor(it);
    const scale = 170 / Math.max(pw, ph);
    const card = document.createElement('div');
    card.className = 'page-card' + (state.selected === it.id ? ' selected' : '');
    card.draggable = true;
    card.dataset.id = it.id;
    card.tabIndex = 0;
    const fit = Math.min((pw - 2 * m) / iw, (ph - 2 * m) / ih);
    const dw = iw * fit * scale, dh = ih * fit * scale;
    card.innerHTML = `
      <div class="page-paper" style="width:${Math.round(pw * scale)}px;height:${Math.round(ph * scale)}px">
        <span class="page-num">${i + 1}</span>
        <img alt="" src="${it.thumb}" style="transform:rotate(${it.rotate}deg);${it.rotate % 180 ? `width:${dh}px;height:${dw}px` : `width:${dw}px;height:${dh}px`}" />
      </div>
      <span class="page-name"></span>`;
    card.querySelector('.page-name').textContent = it.file.name;
    card.addEventListener('click', () => { state.selected = state.selected === it.id ? null : it.id; render(); });
    card.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-page', String(it.id)); e.dataTransfer.effectAllowed = 'move'; card.classList.add('dragging'); });
    card.addEventListener('dragend', () => card.classList.remove('dragging'));
    card.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/x-page')) { e.preventDefault(); card.classList.add('drop-target'); } });
    card.addEventListener('dragleave', () => card.classList.remove('drop-target'));
    card.addEventListener('drop', (e) => {
      const from = Number(e.dataTransfer.getData('text/x-page'));
      if (!from) return;
      e.preventDefault(); e.stopPropagation();
      move(from, state.items.findIndex((x) => x.id === it.id));
    });
    grid.append(card);
  });
  const add = document.createElement('label');
  add.className = 'page-add';
  add.htmlFor = 'more-input';
  add.innerHTML = '<span class="plus">+</span>Add more';
  grid.append(add);
  $('#page-tools').hidden = !state.selected;
  $('#make').disabled = !n;
}

function move(id, toIndex) {
  const from = state.items.findIndex((x) => x.id === id);
  if (from < 0 || toIndex < 0) return;
  const [it] = state.items.splice(from, 1);
  state.items.splice(Math.min(toIndex, state.items.length), 0, it);
  render();
}

$('#page-tools').addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  const i = state.items.findIndex((x) => x.id === state.selected);
  if (!act || i < 0) return;
  const it = state.items[i];
  if (act === 'left' && i > 0) move(it.id, i - 1);
  if (act === 'right' && i < state.items.length - 1) move(it.id, i + 1);
  if (act === 'rotate') { it.rotate = (it.rotate + 90) % 360; render(); }
  if (act === 'remove') {
    state.items.splice(i, 1);
    state.selected = null;
    if (!state.items.length) show('start'); else render();
  }
});

/* ---------- making the PDF ---------- */
async function jpegBytes(item, compress) {
  const bmp = await decodeImage(item.file);
  const maxSide = compress ? 1600 : 3000;
  const s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
  const rot = item.rotate % 180 !== 0;
  const c = document.createElement('canvas');
  c.width = rot ? h : w; c.height = rot ? w : h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((item.rotate * Math.PI) / 180);
  ctx.drawImage(bmp, -w / 2, -h / 2, w, h);
  bmp.close?.();
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', compress ? 0.72 : 0.9));
  return new Uint8Array(await blob.arrayBuffer());
}

$('#make').addEventListener('click', async () => {
  if (!state.items.length) return;
  const btn = $('#make');
  btn.disabled = true;
  const label = btn.textContent;
  try {
    const compress = $('#compress').checked;
    const doc = await PDFDocument.create();
    for (let i = 0; i < state.items.length; i++) {
      btn.textContent = `Making page ${i + 1} of ${state.items.length}…`;
      const it = state.items[i];
      const img = await doc.embedJpg(await jpegBytes(it, compress));
      const { pw, ph, m } = pageFor(it);
      const fit = Math.min((pw - 2 * m) / img.width, (ph - 2 * m) / img.height);
      const w = img.width * fit, h = img.height * fit;
      doc.addPage([pw, ph]).drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
    }
    doc.setProducer('SignLocally');
    doc.setCreator('SignLocally Images to PDF');
    const bytes = await doc.save();
    let name = $('#out-name').value.trim() || 'Photos.pdf';
    if (!/\.pdf$/i.test(name)) name += '.pdf';
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const n = state.items.length;
    showDone({
      title: 'Your PDF is ready', badge: 'PDF', name, blob,
      meta: `${n} page${n === 1 ? '' : 's'} · ${formatBytes(blob.size)}`,
      next: [
        { title: 'Sign this PDF', sub: 'Add your signature and the date', icon: ICONS.sign, tone: 't-blue', href: '/sign-pdf/', handoff: true },
        { title: 'Merge it with other PDFs', sub: 'Combine it with more files', icon: ICONS.merge, tone: 't-red', href: '/merge-pdf/', handoff: true },
      ],
    });
  } catch (err) {
    console.error(err);
    toast('Something went wrong making the PDF. Try fewer or smaller photos.');
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
});

$('#done-back').addEventListener('click', () => show('work'));
$('#done-restart').addEventListener('click', () => { state.items = []; state.selected = null; show('start'); });

takeHandOff().then((f) => f && addFiles([f]));
