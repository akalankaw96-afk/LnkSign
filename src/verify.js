import './style.css';
import { verifyPdf } from './seal.js';
import { toast, isPdf, setupFileDrop } from './ui.js';
import { ensureHost, rewriteLinks } from './hosts.js';
import './analytics.js';

ensureHost('app');
rewriteLinks();

function addRow(dl, k, v) {
  const dt = document.createElement('dt'); dt.textContent = k;
  const dd = document.createElement('dd'); dd.textContent = v;
  dl.append(dt, dd);
}

async function verifyFile(file) {
  if (!isPdf(file)) return toast('Please choose a PDF file.');
  const result = await verifyPdf(new Uint8Array(await file.arrayBuffer()));
  const box = document.querySelector('#verify-result');
  box.innerHTML = '';
  const card = document.createElement('div');
  card.className = `result ${result.status}`;
  const h = document.createElement('h3');
  const p = document.createElement('p');
  p.style.margin = '0';
  if (result.status === 'valid') {
    h.textContent = '✓ Seal is valid. The document has not changed.';
    p.textContent = 'The file is exactly as it was when it was sealed.';
  } else if (result.status === 'invalid') {
    h.textContent = '✗ Seal check failed';
    p.textContent = result.reason;
  } else {
    h.textContent = 'No Inkwell seal found';
    p.textContent = 'This file was not sealed by Inkwell, or the seal was removed.';
  }
  card.append(h, p);
  if (result.seal) {
    const dl = document.createElement('dl');
    addRow(dl, 'File', file.name);
    addRow(dl, 'Signer', result.seal.signer || '(not given)');
    addRow(dl, 'Sealed at', new Date(result.seal.signedAt).toLocaleString());
    addRow(dl, 'Key ID', result.keyId);
    addRow(dl, 'Hash', result.hash);
    card.append(dl);
  }
  box.append(card);
}

setupFileDrop(document.querySelector('#verify-drop'), document.querySelector('#verify-input'), verifyFile);
