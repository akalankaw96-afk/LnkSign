import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Every HTML page is a build entry: the generated content pages
// (listed by scripts/generate.mjs) plus the two app pages.
const root = path.dirname(fileURLToPath(import.meta.url));
const generated = JSON.parse(fs.readFileSync(path.join(root, 'content/.generated.json'), 'utf8'));
// Normalise to forward slashes in case the list was made on Windows.
const pages = [...generated, 'sign-pdf/index.html', 'verify-pdf/index.html'].map((p) => p.replace(/\\/g, '/').replace(/^\/+/, ''));

export default defineConfig({
  build: {
    rollupOptions: {
      input: Object.fromEntries(pages.map((p) => [p.replace(/\/?index\.html$/, '') || 'home', path.join(root, p)])),
    },
  },
});
