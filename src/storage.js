// Everything is stored on this device only: localStorage for small settings
// and signatures, IndexedDB for the signing key (CryptoKey objects can be
// stored there without ever exporting the private key).

const LS = {
  sig: 'inkwell.signature',
  initials: 'inkwell.initials',
  name: 'inkwell.name',
  recent: 'inkwell.recent',
  dateFormat: 'inkwell.dateFormat',
};

function safeGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function safeSet(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* storage full or blocked: ignore */ }
}

export const store = {
  getSignature: (kind) => safeGet(kind === 'initials' ? LS.initials : LS.sig),
  setSignature: (kind, dataUrl) => safeSet(kind === 'initials' ? LS.initials : LS.sig, dataUrl),
  getDateFormat: () => safeGet(LS.dateFormat) || 'auto',
  setDateFormat: (f) => safeSet(LS.dateFormat, f),
  getName: () => safeGet(LS.name) || '',
  setName: (n) => safeSet(LS.name, n),
  getRecent() {
    try { return JSON.parse(safeGet(LS.recent) || '[]'); } catch { return []; }
  },
  addRecent(name, status) {
    const list = store.getRecent().filter((r) => r.name !== name);
    list.unshift({ name, status, at: Date.now() });
    safeSet(LS.recent, JSON.stringify(list.slice(0, 5)));
  },
};

// ---- IndexedDB (key-value) ----
const DB_NAME = 'inkwell';
const STORE = 'kv';

// Some browsers (private modes, in-app browsers) never answer an IndexedDB
// request. Every call gets a time limit, so callers can fall back instead of
// waiting forever.
const IDB_TIMEOUT_MS = 2000;

function withTimeout(promise, ms = IDB_TIMEOUT_MS) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('IndexedDB did not respond')), ms)),
  ]);
}

let dbPromise = null;
function openDb() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB not available'));
  dbPromise ||= withTimeout(new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB blocked'));
  })).catch((err) => { dbPromise = null; throw err; });
  return dbPromise;
}

export async function idbGet(key) {
  const db = await openDb();
  return withTimeout(new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

export async function idbSet(key, value) {
  const db = await openDb();
  return withTimeout(new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  }));
}
