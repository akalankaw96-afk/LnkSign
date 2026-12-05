// Shared helpers for the extra tools (signature maker, images to PDF, merge, converter).
// Every tool runs entirely in the browser: files are read with the File API and
// never sent anywhere.
import '../style.css'; // Vite bundles the stylesheet from this import
import { ensureHost, rewriteLinks } from '../hosts.js';
import { handOff } from '../handoff.js';
import { toast } from '../ui.js';

ensureHost('app');
rewriteLinks();

export { toast };
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** Show one of the page's views: <section class="view" id="view-NAME">. */
export function show(name) {
  for (const v of $$('.view')) v.hidden = v.id !== `view-${name}`;
  window.scrollTo(0, 0);
}

/** Wire a drop zone + hidden file input that accept several files at once. */
export function pickFiles(zone, input, onFiles) {
  input.addEventListener('change', () => {
    if (input.files.length) onFiles([...input.files]);
    input.value = '';
  });
  if (!zone) return;
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('drag'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('drag');
    if (e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]);
  });
}

/** Let the whole page accept dropped files once the tool is open. */
export function pageDrop(onFiles) {
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    if (e.dataTransfer?.files.length) onFiles([...e.dataTransfer.files]);
  });
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const isPdfFile = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
export const isImageFile = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i.test(f.name);
export const isHeic = (f) => /hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name);

/** Decode an image file to an ImageBitmap (honours EXIF rotation). */
export async function decodeImage(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Some browsers can decode via <img> but not createImageBitmap.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return await createImageBitmap(img);
    } catch {
      throw new Error(isHeic(file)
        ? 'This browser can’t open HEIC photos yet. Safari on iPhone or Mac can.'
        : 'This file couldn’t be opened as an image.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

export { handOff, takeHandOff } from '../handoff.js';

/* ---------- Shared "done" screen ---------- */
/**
 * @param {{title:string, blob:Blob, name:string, badge:string, meta:string,
 *          next?: {title:string, sub:string, icon:string, tone:string, href:string, handoff?:boolean}[]}} o
 */
export function showDone(o) {
  $('#done-title').textContent = o.title;
  $('#done-badge').textContent = o.badge;
  $('#done-name').textContent = o.name;
  $('#done-meta').textContent = o.meta;
  const dl = $('#done-download');
  dl.onclick = () => downloadBlob(o.blob, o.name);
  $('#done-download-label').textContent = `Download ${o.badge}`;

  const share = $('#done-share');
  const file = new File([o.blob], o.name, { type: o.blob.type });
  share.hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
  share.onclick = () => navigator.share({ files: [file] }).catch(() => {});

  const list = $('#done-next');
  list.innerHTML = '';
  for (const n of o.next || []) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'next-card';
    b.innerHTML = `<span class="ticon ${n.tone}">${n.icon}</span><span class="next-text"><b></b><small></small></span><span class="next-go">›</span>`;
    b.querySelector('b').textContent = n.title;
    b.querySelector('small').textContent = n.sub;
    b.onclick = () => (n.handoff ? handOff(o.blob, o.name, n.href) : (location.href = n.href));
    list.append(b);
  }
  $('#done-next-wrap').hidden = !(o.next && o.next.length);
  show('done');
}

export const ICONS = {
  sign: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21c3-1 5-3 7-6l7-9a2 2 0 0 1 3 3l-9 7c-3 2-5 4-6 7"/><path d="M14 7l3 3"/></svg>',
  merge: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3v6a6 6 0 0 0 6 6h0a6 6 0 0 1 6 6"/><path d="M18 3v6a6 6 0 0 1-6 6"/></svg>',
  img2pdf: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="10" height="8" rx="1"/><path d="M3 10l3-3 3 3"/><path d="M15 8h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-3"/></svg>',
};
