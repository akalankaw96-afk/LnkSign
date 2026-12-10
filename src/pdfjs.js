// pdf.js setup. Vite turns the `?url` import into a URL for the worker file,
// so the worker is bundled with the app and nothing is fetched from a CDN.
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// Start the worker as soon as the page loads, not when the first PDF is
// opened, so the tool keeps working if the internet goes away afterwards.
try {
  pdfjsLib.GlobalWorkerOptions.workerPort = new Worker(workerUrl, { type: 'module' });
} catch {
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
}

export { pdfjsLib };
