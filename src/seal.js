// Tamper seal using the Web Crypto API.
//
// How it works:
//   1. The signed PDF is built normally (bytes B).
//   2. We hash B with SHA-256 and sign "hash|signer|signedAt" with an ECDSA
//      P-256 key that lives in this browser's IndexedDB.
//   3. The seal (hash, signature, public key, signer, time) is appended after
//      the PDF's final %%EOF as a PDF comment line. PDF readers ignore it.
//   4. To verify, we split the file at the seal marker, re-hash the part before
//      it, and check the ECDSA signature with the embedded public key.
//
// What this proves: the file has not changed since this key sealed it.
// What it does NOT prove: who the person is (the key is self-generated).
import { idbGet, idbSet } from './storage.js';

const MARKER = '\n%INKWELL-SEAL ';
const enc = new TextEncoder();
const dec = new TextDecoder();

export async function sha256Hex(bytes) {
  const buf = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function toB64(buf) {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s);
}
function fromB64(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

let sessionKey = null; // used when the browser's storage is unavailable

async function getKeyPair() {
  if (sessionKey) return sessionKey;
  let storageOk = true;
  let kp = await idbGet('signing-key').catch(() => { storageOk = false; return null; });
  if (!kp) {
    // Private key is non-extractable: it can sign but can never be read out.
    kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    // If storage is unavailable, keep the key for this session only.
    if (storageOk) await idbSet('signing-key', kp).catch(() => { sessionKey = kp; });
    else sessionKey = kp;
  }
  return kp;
}

export async function keyId(jwk) {
  const hex = await sha256Hex(enc.encode(`${jwk.x}.${jwk.y}`));
  return hex.slice(0, 16).match(/.{4}/g).join(' ');
}

function message(hash, signer, signedAt) {
  return enc.encode(`${hash}|${signer}|${signedAt}`);
}

/** Append a seal to PDF bytes. Returns { bytes, seal }. */
export async function sealPdf(pdfBytes, { signer, signedAt }) {
  const kp = await getKeyPair();
  const hash = await sha256Hex(pdfBytes);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, message(hash, signer, signedAt));
  const { kty, crv, x, y } = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const seal = { v: 1, alg: 'ES256', hash, signer, signedAt, sig: toB64(sig), jwk: { kty, crv, x, y } };
  const tail = enc.encode(`${MARKER}${JSON.stringify(seal)}\n`);
  const out = new Uint8Array(pdfBytes.length + tail.length);
  out.set(pdfBytes, 0);
  out.set(tail, pdfBytes.length);
  return { bytes: out, seal: { ...seal, keyId: await keyId(seal.jwk) } };
}

function lastIndexOf(haystack, needle) {
  outer: for (let i = haystack.length - needle.length; i >= 0; i--) {
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

/** Remove an existing seal (used when an already-sealed PDF is signed again). */
export function stripSeal(bytes) {
  const idx = lastIndexOf(bytes, enc.encode(MARKER));
  return idx < 0 ? bytes : bytes.slice(0, idx);
}

/** Verify a sealed PDF. Returns { status: 'valid' | 'invalid' | 'none', ... }. */
export async function verifyPdf(bytes) {
  const idx = lastIndexOf(bytes, enc.encode(MARKER));
  if (idx < 0) return { status: 'none' };
  let seal;
  try {
    seal = JSON.parse(dec.decode(bytes.subarray(idx + MARKER.length)).trim());
  } catch {
    return { status: 'invalid', reason: 'The seal is damaged and cannot be read.' };
  }
  const content = bytes.subarray(0, idx);
  const hash = await sha256Hex(content);
  const kid = await keyId(seal.jwk);
  if (hash !== seal.hash) {
    return { status: 'invalid', reason: 'The document was changed after it was sealed.', seal, hash, keyId: kid };
  }
  try {
    const pub = await crypto.subtle.importKey('jwk', { ...seal.jwk, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, fromB64(seal.sig), message(seal.hash, seal.signer, seal.signedAt));
    return ok
      ? { status: 'valid', seal, hash, keyId: kid }
      : { status: 'invalid', reason: 'The seal signature does not match.', seal, hash, keyId: kid };
  } catch {
    return { status: 'invalid', reason: 'The seal key is not valid.', seal, hash, keyId: kid };
  }
}
