// Writes the placed fields into the original PDF with pdf-lib.
//
// Field coordinates are stored in "viewport space" at scale 1: the page as the
// user sees it (top-left origin, page rotation already applied), in PDF points.
// pdf.js gives us viewport.convertToPdfPoint() to map that back to real PDF
// coordinates, and we rotate each drawing by the page's /Rotate so it appears
// upright, which makes rotated pages work too.
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';

function dataUrlToBytes(dataUrl) {
  const b64 = dataUrl.split(',')[1];
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Standard PDF fonts only cover Latin (WinAnsi). Replace anything else. */
function safeText(font, text) {
  let out = '';
  for (const ch of String(text ?? '')) {
    try { font.encodeText(ch); out += ch; } catch { out += '?'; }
  }
  return out;
}

/**
 * @param {object} opts
 * @param {Uint8Array} opts.bytes      original PDF bytes
 * @param {Array} opts.fields          placed fields
 * @param {Array} opts.viewports       pdf.js viewports at scale 1, one per page
 */
// The signed PDF has exactly the original pages: no certificate or extra page is added.
export async function buildSignedPdf({ bytes, fields, viewports }) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages = doc.getPages();
  const images = new Map();

  for (const f of fields) {
    const page = pages[f.page];
    const vp = viewports[f.page];
    if (!page || !vp) continue;
    const rot = degrees(((vp.rotation % 360) + 360) % 360);

    if (f.type === 'signature' || f.type === 'initials') {
      if (!f.value) continue;
      let img = images.get(f.value);
      if (!img) {
        img = await doc.embedPng(dataUrlToBytes(f.value));
        images.set(f.value, img);
      }
      // Fit image inside the box, keeping its aspect ratio.
      const s = Math.min(f.w / img.width, f.h / img.height);
      const w = img.width * s;
      const h = img.height * s;
      const [ix, iy] = vp.convertToPdfPoint(f.x + (f.w - w) / 2, f.y + (f.h + h) / 2);
      page.drawImage(img, { x: ix, y: iy, width: w, height: h, rotate: rot });
    } else if (f.type === 'checkbox') {
      if (!f.value) continue;
      const size = f.h * 0.9;
      const [cx, cy] = vp.convertToPdfPoint(f.x + (f.w - bold.widthOfTextAtSize('X', size)) / 2, f.y + f.h * 0.82);
      page.drawText('X', { x: cx, y: cy, size, font: bold, color: rgb(0, 0, 0), rotate: rot });
    } else {
      const text = safeText(font, f.value);
      if (!text.trim()) continue;
      const size = f.h * 0.62;
      // Baseline sits a little above the bottom of the box.
      const [tx, ty] = vp.convertToPdfPoint(f.x + 3, f.y + f.h * 0.76);
      page.drawText(text, { x: tx, y: ty, size, font, color: rgb(0, 0, 0), rotate: rot });
    }
  }

  return doc.save();
}
