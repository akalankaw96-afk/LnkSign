// Signing Word (.docx) files, entirely in the browser.
//
// A .docx is a zip of XML files. Word lays text out itself, so a browser cannot
// know exactly where a line will land on a page. Instead of guessing pixel
// positions, we insert the signature INTO the document's text flow:
//   - at placeholders like {{signature}}, {{name}}, {{date}} (or [Signature] …), or
//   - as new lines after a paragraph the user picks (or at the end).
// The result is a normal .docx that opens in Word, Google Docs and LibreOffice.
import JSZip from 'jszip';

const NS = {
  w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  pic: 'http://schemas.openxmlformats.org/drawingml/2006/picture',
  rel: 'http://schemas.openxmlformats.org/package/2006/relationships',
  ct: 'http://schemas.openxmlformats.org/package/2006/content-types',
  xml: 'http://www.w3.org/XML/1998/namespace',
};
const IMAGE_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';
const EMU_PER_CM = 360000;
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export const TOKENS = {
  signature: /\{\{\s*signature\s*\}\}|\[\s*signature\s*\]/i,
  name: /\{\{\s*name\s*\}\}|\[\s*name\s*\]/i,
  date: /\{\{\s*date\s*\}\}|\[\s*date\s*\]/i,
};

export function isDocx(file) {
  return file.type === DOCX_MIME || /\.docx$/i.test(file.name);
}

const parse = (text) => {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('This Word file looks damaged.');
  return doc;
};
const serialize = (doc) => {
  const s = new XMLSerializer().serializeToString(doc);
  return s.startsWith('<?xml') ? s : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${s}`;
};
const wAll = (node, name) => [...node.getElementsByTagNameNS(NS.w, name)];
const textOf = (p) => wAll(p, 't').map((t) => t.textContent).join('');
const escapeXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function ancestor(node, localName) {
  for (let n = node.parentNode; n && n.nodeType === 1; n = n.parentNode) if (n.localName === localName) return n;
  return null;
}

async function open(buffer) {
  let zip;
  try { zip = await JSZip.loadAsync(buffer); } catch { throw new Error('This is not a valid .docx file.'); }
  const main = zip.file('word/document.xml');
  if (!main) throw new Error('This .docx has no document body.');
  const doc = parse(await main.async('string'));
  const body = doc.getElementsByTagNameNS(NS.w, 'body')[0];
  if (!body) throw new Error('This .docx has no document body.');
  return { zip, doc, body, paragraphs: wAll(body, 'p') };
}

/** Read paragraphs for the preview and find placeholders. */
export async function readDocx(buffer) {
  const { paragraphs } = await open(buffer);
  const found = { signature: 0, name: 0, date: 0 };
  const list = paragraphs.map((p, index) => {
    const text = textOf(p);
    for (const k of Object.keys(TOKENS)) if (TOKENS[k].test(text)) found[k]++;
    const style = wAll(p, 'pStyle')[0]?.getAttributeNS(NS.w, 'val') || '';
    return { index, text, heading: /heading|title/i.test(style), inTable: Boolean(ancestor(p, 'tc')) };
  });
  return { paragraphs: list, placeholders: found };
}

function fragment(doc, xml) {
  const wrapped = `<x xmlns:w="${NS.w}" xmlns:r="${NS.r}" xmlns:wp="${NS.wp}" xmlns:a="${NS.a}" xmlns:pic="${NS.pic}">${xml}</x>`;
  return doc.importNode(parse(wrapped).documentElement.firstElementChild, true);
}

function drawingRunXml({ relId, cx, cy, docPrId }) {
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${docPrId}" name="Inkwell signature ${docPrId}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="signature.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

const textRunXml = (text) => `<w:r><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
const paraXml = (inner) => `<w:p>${inner}</w:p>`;

/**
 * Replace the first match of `regex` in paragraph `p`. The token may be split
 * across several runs, so we cut it out run by run. `insert` is either a string
 * (text put where the token was) or a function returning a run element placed
 * right after the run where the token started.
 */
function replaceToken(doc, p, regex, insert) {
  const ts = wAll(p, 't');
  const full = ts.map((t) => t.textContent).join('');
  const m = regex.exec(full);
  if (!m) return false;
  const start = m.index, end = start + m[0].length;
  let pos = 0, done = false;
  for (const t of ts) {
    const s = t.textContent, a = pos, b = pos + s.length;
    pos = b;
    if (b <= start || a >= end) continue;
    const before = s.slice(0, Math.max(start, a) - a);
    const after = s.slice(Math.min(end, b) - a);
    t.setAttributeNS(NS.xml, 'xml:space', 'preserve');
    if (done) { t.textContent = before + after; continue; }
    done = true;
    if (typeof insert === 'string') {
      t.textContent = before + insert + after;
    } else {
      t.textContent = before;
      const run = ancestor(t, 'r');
      const newRun = insert();
      run.parentNode.insertBefore(newRun, run.nextSibling);
      if (after) {
        const tail = run.cloneNode(true);
        for (const n of [...tail.childNodes]) if (n.localName !== 'rPr') tail.removeChild(n);
        tail.appendChild(fragment(doc, `<w:t xml:space="preserve">${escapeXml(after)}</w:t>`));
        newRun.parentNode.insertBefore(tail, newRun.nextSibling);
      }
    }
  }
  return true;
}

/**
 * Insert a signature into a .docx.
 * @param {ArrayBuffer} buffer
 * @param {object} o
 * @param {'placeholders'|'after'|'end'} o.mode
 * @param {number} o.afterIndex   paragraph index for mode 'after'
 * @param {string} o.signature    PNG data URL
 * @param {{w:number,h:number}} o.size  signature image size in px
 * @param {number} o.widthCm
 * @param {string} o.name         '' to skip
 * @param {string} o.date         '' to skip
 */
export async function signDocx(buffer, o) {
  const { zip, doc, body, paragraphs } = await open(buffer);

  // 1. Add the image file, its relationship and its content type.
  const relsPath = 'word/_rels/document.xml.rels';
  const rels = parse((await zip.file(relsPath)?.async('string')) || `<Relationships xmlns="${NS.rel}"/>`);
  const relRoot = rels.documentElement;
  const ids = new Set([...relRoot.getElementsByTagNameNS(NS.rel, 'Relationship')].map((r) => r.getAttribute('Id')));
  let n = 1;
  while (ids.has(`rIdInkwell${n}`) || zip.file(`word/media/inkwell-signature-${n}.png`)) n++;
  const relId = `rIdInkwell${n}`;
  const mediaName = `inkwell-signature-${n}.png`;
  const rel = rels.createElementNS(NS.rel, 'Relationship');
  rel.setAttribute('Id', relId);
  rel.setAttribute('Type', IMAGE_REL);
  rel.setAttribute('Target', `media/${mediaName}`);
  relRoot.appendChild(rel);

  const ct = parse(await zip.file('[Content_Types].xml').async('string'));
  const hasPng = [...ct.documentElement.getElementsByTagNameNS(NS.ct, 'Default')].some((d) => d.getAttribute('Extension')?.toLowerCase() === 'png');
  if (!hasPng) {
    const d = ct.createElementNS(NS.ct, 'Default');
    d.setAttribute('Extension', 'png');
    d.setAttribute('ContentType', 'image/png');
    ct.documentElement.insertBefore(d, ct.documentElement.firstChild);
  }

  // 2. Build the drawing for the signature.
  const maxId = Math.max(0, ...[...doc.getElementsByTagNameNS(NS.wp, 'docPr')].map((e) => Number(e.getAttribute('id')) || 0));
  let nextId = maxId + 1;
  const cx = Math.round(o.widthCm * EMU_PER_CM);
  const cy = Math.round(cx * (o.size.h / o.size.w));
  const drawingRun = () => fragment(doc, drawingRunXml({ relId, cx, cy, docPrId: nextId++ }));

  // 3. Put it in the document.
  let placed = 0;
  if (o.mode === 'placeholders') {
    let signatures = 0;
    for (const p of paragraphs) {
      while (replaceToken(doc, p, TOKENS.signature, drawingRun)) { signatures++; placed++; }
      // Unticked name/date options still remove their placeholders.
      while (replaceToken(doc, p, TOKENS.name, o.name || '')) placed++;
      while (replaceToken(doc, p, TOKENS.date, o.date || '')) placed++;
    }
    if (!signatures) throw new Error('No {{signature}} placeholder was found in this document.');
  } else {
    const blocks = [paraXml(drawingRunXml({ relId, cx, cy, docPrId: nextId++ }))];
    if (o.name) blocks.push(paraXml(textRunXml(o.name)));
    if (o.date) blocks.push(paraXml(textRunXml(o.date)));
    const nodes = blocks.map((x) => fragment(doc, x));
    let ref;
    if (o.mode === 'after' && paragraphs[o.afterIndex]) {
      ref = paragraphs[o.afterIndex].nextSibling;
      for (const node of nodes) paragraphs[o.afterIndex].parentNode.insertBefore(node, ref);
    } else {
      // End of the document, before the final section properties.
      const sect = [...body.childNodes].reverse().find((c) => c.localName === 'sectPr');
      for (const node of nodes) body.insertBefore(node, sect || null);
    }
    placed = blocks.length;
  }

  // 4. Write everything back.
  const png = Uint8Array.from(atob(o.signature.split(',')[1]), (c) => c.charCodeAt(0));
  zip.file(`word/media/${mediaName}`, png);
  zip.file(relsPath, serialize(rels));
  zip.file('[Content_Types].xml', serialize(ct));
  zip.file('word/document.xml', serialize(doc));
  const out = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: DOCX_MIME });
  return { bytes: out, placed, mime: DOCX_MIME };
}
