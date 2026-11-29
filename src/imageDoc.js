// Signing images (JPG, PNG, WebP).
//
// An image is opened as a one-page PDF so the normal editor works unchanged.
// On export we draw the fields straight onto the original pixels, so the user
// gets a signed image in the same format (plus a PDF copy if they want it).
import { PDFDocument } from 'pdf-lib';

const MAX_SIDE = 6000; // keeps canvases within browser limits
const PX_TO_PT = 72 / 96;

export function isImage(file) {
  return /^image\/(png|jpe?g|webp)$/.test(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name);
}

export function imageMime(file) {
  if (/jpe?g/i.test(file.type) || /\.jpe?g$/i.test(file.name)) return 'image/jpeg';
  return 'image/png'; // PNG and WebP are saved as PNG (keeps transparency, works everywhere)
}

/** Decode an image file (respecting phone-photo rotation) into a canvas. */
export async function loadImageFile(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Could not read that image.');
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas;
}

function canvasToBytes(canvas, mime, quality = 0.95) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) return reject(new Error('Could not encode the image.'));
      resolve(new Uint8Array(await blob.arrayBuffer()));
    }, mime, quality);
  });
}

/** Wrap the image in a one-page PDF (page size = image size at 96 dpi). */
export async function imageToPdf(canvas, mime) {
  const doc = await PDFDocument.create();
  const bytes = await canvasToBytes(canvas, mime);
  const img = mime === 'image/jpeg' ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
  const w = canvas.width * PX_TO_PT;
  const h = canvas.height * PX_TO_PT;
  doc.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
  return doc.save();
}

function loadDataUrl(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load signature image.'));
    img.src = src;
  });
}

/**
 * Draw fields onto a copy of the original image.
 * Field coordinates are in PDF points of the one-page viewport; k converts to pixels.
 */
export async function renderSignedImage(source, fields, viewport, mime) {
  const out = document.createElement('canvas');
  out.width = source.width;
  out.height = source.height;
  const ctx = out.getContext('2d');
  if (mime === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out.width, out.height); }
  ctx.drawImage(source, 0, 0);
  const k = out.width / viewport.width;

  for (const f of fields) {
    if (f.page !== 0) continue;
    const x = f.x * k, y = f.y * k, w = f.w * k, h = f.h * k;
    if (f.type === 'signature' || f.type === 'initials') {
      if (!f.value) continue;
      const img = await loadDataUrl(f.value);
      const s = Math.min(w / img.naturalWidth, h / img.naturalHeight);
      const iw = img.naturalWidth * s, ih = img.naturalHeight * s;
      ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
    } else if (f.type === 'checkbox') {
      if (!f.value) continue;
      ctx.fillStyle = '#000';
      ctx.font = `bold ${h * 0.9}px Helvetica, Arial, sans-serif`;
      ctx.textBaseline = 'alphabetic';
      const tw = ctx.measureText('X').width;
      ctx.fillText('X', x + (w - tw) / 2, y + h * 0.82);
    } else {
      const text = String(f.value ?? '');
      if (!text.trim()) continue;
      ctx.fillStyle = '#000';
      ctx.font = `${h * 0.62}px Helvetica, Arial, sans-serif`;
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(text, x + 3 * k, y + h * 0.76);
    }
  }
  return canvasToBytes(out, mime, 0.92);
}
