// pdf.js setup. Vite turns the `?url` import into a URL for the worker file,
// so the worker is bundled with the app and nothing is fetched from a CDN.
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export { pdfjsLib };
