// The tool list used by the content site (Tools menu, /tools/ page, home page).
// The app pages' header menus mirror this list (see each tool's index.html).
const p = (d) => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICONS = {
  sign: p('<path d="M3 21c3-1 5-3 7-6l7-9a2 2 0 0 1 3 3l-9 7c-3 2-5 4-6 7"/><path d="M14 7l3 3"/>'),
  maker: p('<path d="M4 17c2-6 4-9 6-9s1 6 3 6 2-4 4-4 2 3 3 3"/><path d="M3 21h18"/>'),
  check: p('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>'),
  img2pdf: p('<rect x="3" y="4" width="10" height="8" rx="1"/><path d="M3 10l3-3 3 3"/><path d="M15 8h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-3"/>'),
  merge: p('<path d="M6 3v6a6 6 0 0 0 6 6h0a6 6 0 0 1 6 6"/><path d="M18 3v6a6 6 0 0 1-6 6"/>'),
  edit: p('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
  convert: p('<path d="M4 7h13l-3-3"/><path d="M20 17H7l3 3"/>'),
};

// [key, colour, name, one line, app path, isNew]
export const toolGroups = [
  ['Sign', [
    ['sign', 't-blue', 'Sign a document', 'PDF, Word or photo. Add signature, date, initials.', '/sign-pdf/', false],
    ['maker', 't-violet', 'Signature maker', 'Draw, type or photograph it. Download a clear PNG.', '/signature-maker/', true],
    ['check', 't-green', 'Check a signed PDF', 'See if a sealed PDF was changed after signing.', '/verify-pdf/', false],
  ]],
  ['PDF', [
    ['img2pdf', 't-red', 'Images to PDF', 'Turn photos or scans into one PDF.', '/images-to-pdf/', true],
    ['merge', 't-red', 'Merge PDFs', 'Combine several PDFs into one file.', '/merge-pdf/', true],
  ]],
  ['Edit', [
    ['edit', 't-amber', 'Image editor', 'Crop, filters, blur private details, add text.', '/image-editor/', true],
  ]],
  ['Images', [
    ['convert', 't-teal', 'Image converter', 'JPG, PNG and WebP. Resize and shrink photos.', '/image-converter/', true],
  ]],
];

export const comingSoon = ['Split PDF', 'Rotate PDF pages', 'Compress PDF', 'PDF to JPG', 'HEIC to JPG'];

export const toolsPage = {
  path: '/tools/',
  nav: 'All tools',
  title: 'Free private PDF & image tools: sign, merge, convert (no upload) – SignLocally',
  description: 'Free document tools that run in your browser: sign documents, make a signature, turn images into a PDF, merge PDFs and convert images. Nothing is uploaded.',
  h1: 'Free document tools',
  h1Accent: 'that keep your files private',
  lead: 'Sign, make, merge and convert files right in your browser. No sign-up, no watermark, no upload.',
};
