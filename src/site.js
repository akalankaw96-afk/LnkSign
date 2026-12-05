// Entry for content pages (home, landing pages, guides, privacy).
import './style.css';
import { ensureHost, rewriteLinks } from './hosts.js';
import { initAds } from './ads.js';

ensureHost('site');
rewriteLinks();
initAds();

// Tools page: filter the tool cards as you type.
const search = document.querySelector('#tool-search');
if (search) {
  search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    let shown = 0;
    for (const group of document.querySelectorAll('.tools-group')) {
      let any = false;
      for (const card of group.querySelectorAll('.tool-card')) {
        const hit = !q || card.textContent.toLowerCase().includes(q);
        card.hidden = !hit;
        if (hit) { any = true; shown++; }
      }
      group.hidden = !any;
    }
    document.querySelector('#tools-none').hidden = shown > 0;
  });
}
