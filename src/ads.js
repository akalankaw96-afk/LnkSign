// Loads Google AdSense on content pages only.
//
// Safety rules (see site.config.js):
//   - This file is imported by src/site.js, which only content pages load.
//     App pages (/sign-pdf/, /verify-pdf/) never import it, and their CSP
//     blocks third-party scripts anyway.
//   - In production, ads load only on the site hostname, never the app hostname.
import config from '../site.config.js';
import { hostsConfigured, SITE_HOST } from './hosts.js';

function preview(slot) {
  slot.classList.add('ad-preview');
  slot.textContent = `Ad slot: ${slot.dataset.adSlot}`;
}

export function initAds() {
  const slots = [...document.querySelectorAll('.ad-slot[data-ad-slot]')];
  if (!slots.length) return;

  // In dev (or with ?ads=preview) show labelled boxes so you can judge placement.
  const params = new URLSearchParams(location.search);
  if (import.meta.env.DEV || params.get('ads') === 'preview') {
    slots.forEach(preview);
    return;
  }

  const client = config.adsenseClient;
  if (!client || !hostsConfigured || location.hostname !== SITE_HOST) return;

  const s = document.createElement('script');
  s.async = true;
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  s.crossOrigin = 'anonymous';
  document.head.append(s);

  window.adsbygoogle = window.adsbygoogle || [];
  for (const slot of slots) {
    const id = config.adSlots[slot.dataset.adSlot];
    if (!id) continue;
    const label = document.createElement('span');
    label.className = 'ad-label';
    label.textContent = 'Advertisement';
    const ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.style.display = 'block';
    ins.dataset.adClient = client;
    ins.dataset.adSlot = id;
    ins.dataset.adFormat = 'auto';
    ins.dataset.fullWidthResponsive = 'true';
    slot.append(label, ins);
    window.adsbygoogle.push({});
  }
}
