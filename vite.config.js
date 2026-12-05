import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Every HTML page is a build entry: the generated content pages
// (listed by scripts/generate.mjs) plus the app (tool) pages.
const root = path.dirname(fileURLToPath(import.meta.url));
const generated = JSON.parse(fs.readFileSync(path.join(root, 'content/.generated.json'), 'utf8'));
// Normalise to forward slashes in case the list was made on Windows.
const APP_PAGES = ['sign-pdf', 'verify-pdf', 'signature-maker', 'images-to-pdf', 'merge-pdf', 'image-converter', 'image-editor'].map((d) => `${d}/index.html`);
const pages = [...generated, ...APP_PAGES].map((p) => p.replace(/\\/g, '/').replace(/^\/+/, ''));

export default defineConfig({
  build: {
    rollupOptions: {
      input: Object.fromEntries(pages.map((p) => [p.replace(/\/?index\.html$/, '') || 'home', path.join(root, p)])),
    },
  },
});
