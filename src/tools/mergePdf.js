// Merge PDFs: several PDFs (and photos) -> one PDF, in the user's order.
import { PDFDocument } from 'pdf-lib';
import { $, toast, show, pickFiles, pageDrop, decodeImage, isPdfFile, isImageFile, formatBytes, showDone, takeHandOff, ICONS } from './common.js';

const state = { items: [] };
let seq = 0;
const ICON_X = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const ICON_UP = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>';
const ICON_DOWN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

async function addFiles(files) {
  for (const file of files) {
    if (isPdfFile(file)) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const doc = await PDFDocument.load(bytes, { updateMetadata: false });
        state.items.push({ id: ++seq, file, kind: 'pdf', bytes, pages: doc.getPageCount() });
      } catch (err) {
        toast(/encrypt/i.test(String(err))
          ? `${file.name} is password-protected, so it can't be merged.`
          : `${file.name} couldn't be opened as a PDF.`);
      }
    } else if (isImageFile(file)) {
      try {
        const bmp = await decodeImage(file);
        state.items.push({ id: ++seq, file, kind: 'image', w: bmp.width, h: bmp.height, pages: 1 });
        bmp.close?.();
      } catch (err) { toast(`${file.name}: ${err.message}`); }
    } else {
      toast(`${file.name} isn't a PDF or a photo.`);
    }
  }
  if (state.items.length) { show('work'); render(); }
}
pickFiles($('#dropzone'), $('#file-input'), addFiles);
pickFiles(null, $('#more-input'), addFiles);
pageDrop(addFiles);

function render() {
  const list = $('#file-list');
  list.innerHTML = '';
  state.items.forEach((it, i) => {
    const li = document.createElement('li');
    li.className = 'file-row';
    li.draggable = true;
    const ext = it.kind === 'pdf' ? 'PDF' : (it.file.name.split('.').pop() || 'IMG').toUpperCase().slice(0, 4);
    li.innerHTML = `
      <span class="grip" aria-hidden="true">⋮⋮</span>
      <span class="file-icon ${it.kind === 'pdf' ? 'pdf' : 'img'}">${ext}</span>
      <span class="file-text"><b></b><small>${it.pages} page${it.pages === 1 ? '' : 's'} · ${formatBytes(it.file.size)}</small></span>
      <span class="row-actions">
        <button type="button" class="icon-btn" data-act="up" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>${ICON_UP}</button>
        <button type="button" class="icon-btn" data-act="down" aria-label="Move down" ${i === state.items.length - 1 ? 'disabled' : ''}>${ICON_DOWN}</button>
        <button type="button" class="icon-btn" data-act="remove" aria-label="Remove">${ICON_X}</button>
      </span>`;
    li.querySelector('b').textContent = it.file.name;
    li.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'up') move(i, i - 1);
      if (act === 'down') move(i, i + 1);
      if (act === 'remove') { state.items.splice(i, 1); if (!state.items.length) show('start'); else render(); }
    });
    li.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-row', String(i)); li.classList.add('dragging'); });
    li.addEventListener('dragend', () => li.classList.remove('dragging'));
    li.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/x-row')) { e.preventDefault(); li.classList.add('drop-target'); } });
    li.addEventListener('dragleave', () => li.classList.remove('drop-target'));
    li.addEventListener('drop', (e) => {
      const from = e.dataTransfer.getData('text/x-row');
      if (from === '') return;
      e.preventDefault(); e.stopPropagation();
      move(Number(from), i);
    });
    list.append(li);
  });
  const files = state.items.length;
  const pages = state.items.reduce((s, x) => s + x.pages, 0);
  const size = state.items.reduce((s, x) => s + x.file.size, 0);
  $('#sum-title').textContent = `${files} file${files === 1 ? '' : 's'} · ${pages} page${pages === 1 ? '' : 's'}`;
  $('#sum-size').textContent = `About ${formatBytes(size)}`;
  $('#merge').disabled = files < 1;
}

function move(from, to) {
  if (to < 0 || to >= state.items.length || from === to) return;
  const [it] = state.items.splice(from, 1);
  state.items.splice(to, 0, it);
  render();
}

async function imagePage(out, it) {
  const bmp = await decodeImage(it.file);
  const s = Math.min(1, 3000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
  const img = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
  let [pw, ph] = [595.28, 841.89];
  if (img.width > img.height) [pw, ph] = [ph, pw];
  const m = 24;
  const fit = Math.min((pw - 2 * m) / img.width, (ph - 2 * m) / img.height);
  const w = img.width * fit, h = img.height * fit;
  out.addPage([pw, ph]).drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
}

$('#merge').addEventListener('click', async () => {
  const btn = $('#merge');
  const label = btn.innerHTML;
  btn.disabled = true;
  try {
    const out = await PDFDocument.create();
    const blank = $('#blank').checked;
    for (let i = 0; i < state.items.length; i++) {
      btn.textContent = `Merging file ${i + 1} of ${state.items.length}…`;
      const it = state.items[i];
      if (it.kind === 'pdf') {
        const src = await PDFDocument.load(it.bytes, { updateMetadata: false });
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach((p) => out.addPage(p));
      } else {
        await imagePage(out, it);
      }
      if (blank && i < state.items.length - 1) {
        const last = out.getPage(out.getPageCount() - 1);
        out.addPage([last.getWidth(), last.getHeight()]);
      }
    }
    out.setProducer('SignLocally');
    out.setCreator('SignLocally Merge PDFs');
    const bytes = await out.save();
    let name = $('#out-name').value.trim() || 'Merged.pdf';
    if (!/\.pdf$/i.test(name)) name += '.pdf';
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const n = out.getPageCount();
    showDone({
      title: 'Your merged PDF is ready', badge: 'PDF', name, blob,
      meta: `${state.items.length} files · ${n} page${n === 1 ? '' : 's'} · ${formatBytes(blob.size)}`,
      next: [
        { title: 'Sign this PDF', sub: 'Add your signature and the date', icon: ICONS.sign, tone: 't-blue', href: '/sign-pdf/', handoff: true },
        { title: 'Add photos as pages', sub: 'Turn photos into a PDF first', icon: ICONS.img2pdf, tone: 't-red', href: '/images-to-pdf/' },
      ],
    });
  } catch (err) {
    console.error(err);
    toast('Something went wrong merging these files.');
  } finally {
    btn.disabled = false;
    btn.innerHTML = label;
  }
});

$('#done-back').addEventListener('click', () => show('work'));
$('#done-restart').addEventListener('click', () => { state.items = []; show('start'); });

takeHandOff().then((f) => f && addFiles([f]));
