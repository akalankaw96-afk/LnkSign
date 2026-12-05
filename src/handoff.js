// Pass a file from one tool to another on the same site (e.g. "Sign this PDF"
// after merging). The file is parked in this browser's IndexedDB for the next
// page to pick up, because pages can't share open files directly.
// Nothing leaves the device, and the parked copy is removed when it's picked up.
import { idbGet, idbSet } from './storage.js';

export async function handOff(blob, name, href) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  await idbSet('handoff', { name, type: blob.type, bytes, at: Date.now() });
  location.href = `${href}?open=handoff`;
}

/** If this page was opened with ?open=handoff, return the waiting File (once). */
export async function takeHandOff() {
  if (new URLSearchParams(location.search).get('open') !== 'handoff') return null;
  history.replaceState(null, '', location.pathname);
  const h = await idbGet('handoff');
  await idbSet('handoff', null);
  if (!h || !h.bytes || Date.now() - h.at > 10 * 60_000) return null;
  return new File([h.bytes], h.name, { type: h.type });
}
