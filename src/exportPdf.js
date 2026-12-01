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
 * @param {object|null} opts.audit     audit info, or null to skip the audit page
 */
export async function buildSignedPdf({ bytes, fields, viewports, audit }) {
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

  if (audit) addAuditPage(doc, font, bold, audit);

  return doc.save();
}

function addAuditPage(doc, font, bold, a) {
  const page = doc.addPage([612, 792]);
  const ink = rgb(0.08, 0.09, 0.15);
  const grey = rgb(0.35, 0.38, 0.47);
  let y = 730;
  page.drawText('Signing certificate', { x: 56, y, size: 22, font: bold, color: ink });
  y -= 22;
  page.drawText('Signed privately with SignLocally (signlocally.com). No data left the signer’s device.', { x: 56, y, size: 10, font, color: grey });
  y -= 36;

  const rows = [
    ['Document', a.fileName],
    ['Signer', a.signer || '(not given)'],
    ['Signed at', `${a.signedAtLocal}  (${a.signedAt})`],
    ['Pages', `${a.pageCount} original + this page`],
    ['Fields', a.fieldSummary],
    ['Original SHA-256', a.originalHash],
    ['Tamper seal', a.seal ? 'Yes — ECDSA P-256 seal appended to this file' : 'No'],
    ['Time source', 'Signer’s device clock (not independently verified)'],
  ];
  for (const [k, v] of rows) {
    page.drawText(k, { x: 56, y, size: 10, font: bold, color: grey });
    const lines = wrap(safeText(font, v), font, 10, 380);
    for (const line of lines) {
      page.drawText(line, { x: 180, y, size: 10, font, color: ink });
      y -= 15;
    }
    y -= 9;
  }

  y -= 10;
  page.drawText('Fields placed', { x: 56, y, size: 13, font: bold, color: ink });
  y -= 20;
  for (const f of a.fields.slice(0, 30)) {
    page.drawText(safeText(font, `Page ${f.page + 1} · ${f.type}${f.text ? ': ' + f.text : ''}`).slice(0, 90), { x: 56, y, size: 10, font, color: ink });
    y -= 14;
    if (y < 60) break;
  }
}

function wrap(text, font, size, maxWidth) {
  const out = [];
  let line = '';
  for (const word of String(text).split(/(\s+)/)) {
    // Break very long tokens (like hashes) by character.
    let w = word;
    while (font.widthOfTextAtSize(line + w, size) > maxWidth) {
      if (!line.trim() && w.length > 1) {
        let i = w.length;
        while (i > 1 && font.widthOfTextAtSize(w.slice(0, i), size) > maxWidth) i--;
        out.push(w.slice(0, i));
        w = w.slice(i);
      } else {
        out.push(line.trimEnd());
        line = '';
        w = w.trimStart();
      }
    }
    line += w;
  }
  if (line.trim()) out.push(line.trimEnd());
  return out.length ? out : [''];
}
