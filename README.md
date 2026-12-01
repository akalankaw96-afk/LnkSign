# SignLocally: private e-signing in the browser

Live: https://www.signlocally.com · Tool: https://app.signlocally.com

Sign PDFs entirely in the browser. The file is never uploaded: it is read,
rendered, edited and saved on the user's own device.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173  (home) · /sign-pdf/ (the tool)
npm run build      # static site in dist/
```

Needs Node 20+. `npm run dev` and `npm run build` first run `scripts/generate.mjs`,
which builds the content pages, `sitemap.xml` and `robots.txt` from `content/pages.js`.

## Site structure

| URL | What | Ads |
| --- | --- | --- |
| `/` | Home page | Yes (2 slots) |
| `/sign-pdf-without-uploading/`, `/fill-and-sign-pdf/`, `/sign-word-document/`, `/sign-image/`, `/sign-pdf-on-iphone-android/`, `/add-initials-and-date-to-pdf/` | Landing pages, one per search need | Yes (2 slots) |
| `/guides/electronic-vs-digital-signature/` | Guide | Yes (2 slots) |
| `/privacy/` | Privacy policy | No |
| `/sign-pdf/` | The signing tool (upload, editor, done) | **Never** |
| `/verify-pdf/` | Seal checker | **Never** |

Every content page has its own title, meta description, canonical URL, Open Graph tags,
FAQ structured data (FAQPage), and the home page has WebApplication structured data.

To add a page: add an entry to `pages` in `content/pages.js` and run `npm run pages`.

## Two hostnames: keep ads away from documents

Ad scripts run with full access to the page and its storage. So the tool runs on a
**separate hostname** from the pages that show ads:

- `siteUrl`, e.g. `https://www.inkwell.app`: content pages, ads allowed
- `appUrl`, e.g. `https://app.inkwell.app`: `/sign-pdf/` and `/verify-pdf/`, no ads

Browsers keep localStorage and IndexedDB separate per hostname, so ads can never read
saved signatures, recent file names or the seal key. In production:

- content pages opened on the app host redirect to the site host, and vice versa
- links between them point at the right host
- `src/ads.js` only loads AdSense on the site host; the app pages never import it and
  their Content-Security-Policy blocks all third-party scripts

### Deploy

1. Set `siteUrl`, `appUrl` in `site.config.js`.
2. `npm run build` and deploy `dist/` to Netlify or Cloudflare Pages (`public/_headers`
   sets the security headers there), or to Vercel (`vercel.json` sets build settings and headers).
3. Add **both** domains to the same site in your host's dashboard.
4. Submit `https://<siteUrl>/sitemap.xml` in Google Search Console.
5. After AdSense approval: put your `ca-pub-…` ID and ad unit IDs in `site.config.js`,
   add `public/ads.txt` with the line AdSense gives you, rebuild and deploy.

Preview ad placement any time with `?ads=preview` on a content page (dev shows them always).

## Features

- **Open a PDF, Word file or image:** drag and drop or file picker (up to 50 MB). Password-protected PDFs and old `.doc` files are rejected with a message.
- **Images (JPG, PNG, WebP):** opened as a one-page document in the same editor. Export gives the signed image in the
  same format (WebP → PNG) plus a PDF copy (which carries the audit page and seal). Phone photos are auto-rotated.
- **Word (.docx):** the signature, name and date are inserted into the document itself (`src/docx.js`, using JSZip),
  so the result is still a normal .docx:
  - at placeholders `{{signature}}`, `{{name}}`, `{{date}}` (or `[Signature]`, `[Name]`, `[Date]`), even when Word
    split the placeholder across formatting runs, or
  - on new lines after a paragraph the user clicks, or at the end.
  Word decides layout, so exact x/y placement isn't possible; for that, save as PDF and sign the PDF.
  No tamper seal for Word files.
- **Render:** every page drawn with pdf.js, page thumbnails, zoom, page indicator.
- **Signature & initials:** three ways
  - Draw: smooth pen strokes, 3 ink colours, pen width, undo stroke
  - Type: 3 handwriting fonts
  - Upload: PNG/JPG with automatic white-background removal
  - Optionally remembered on this device (localStorage)
- **Fields:** signature, initials, date (auto-filled), name, free text, checkbox.
  Click a field to add it to the current page, or drag it onto any page.
- **Edit fields:** move, resize (images keep their proportions), delete, copy to all pages,
  arrow-key nudge (Shift = 10 pt), Delete key, undo/redo (Ctrl/Cmd+Z, Ctrl+Y).
- **Export:** pdf-lib writes the fields into the original PDF. Rotated pages are handled.
- **Audit page (optional):** signer, time, fields placed, original file SHA-256.
- **Tamper seal (optional):** see below.
- **Verify page:** checks the seal of any SignLocally-signed PDF, offline.
- **Share:** uses the Web Share API on devices that support it.

## How the tamper seal works

1. The signed PDF is built (bytes `B`).
2. `SHA-256(B)` is computed, and `hash|signer|time` is signed with an **ECDSA P-256** key
   made by the Web Crypto API. The private key is non-extractable and is kept in IndexedDB.
3. The seal (hash, signature, public key, signer, time) is appended after the PDF's `%%EOF`
   as a comment line. PDF readers ignore it.
4. Verification splits the file at the seal, re-hashes the part before it and checks the signature.

It proves the file **has not changed** since it was sealed. It does **not** prove **who** signed:
the key is self-generated, and the time comes from the device clock.

## Project layout

```
site.config.js        hostnames + AdSense settings
content/pages.js      text of all content pages (edit here)
scripts/generate.mjs  builds content pages, sitemap.xml, robots.txt
sign-pdf/index.html   the tool: upload, editor, signature dialog, done
verify-pdf/index.html seal checker
src/main.js           tool: state, views, field placement, export flow
src/verify.js         verify page
src/imageDoc.js       image → one-page PDF, and signed-image export
src/docx.js           read and sign .docx files
src/site.js, ads.js   content pages entry + AdSense loader
src/hosts.js          hostname redirects and links
src/ui.js             shared helpers
src/pdfjs.js          pdf.js + bundled worker setup
src/signaturePad.js   drawing pad (no dependency)
src/imageUtils.js     trim, background removal, typed signatures
src/exportPdf.js      writes fields + audit page with pdf-lib
src/seal.js           SHA-256 / ECDSA seal and verification
src/storage.js        localStorage + IndexedDB helpers
src/style.css         styles
```

Field positions are stored in PDF points in the page's *viewport* space (what the user sees).
On export, `viewport.convertToPdfPoint()` maps them back to real PDF coordinates.

## Known limits / next steps

- **Fonts:** the handwriting fonts and UI fonts load from Google Fonts. For true offline use,
  self-host them (e.g. `@fontsource/dancing-script`) and remove the `<link>` in `index.html`.
- **Text fields:** these use Helvetica, which only covers Latin characters (others become `?`).
  For other scripts, add `@pdf-lib/fontkit` and embed a TTF such as Noto Sans.
- **Not a certificate-based (PAdES) signature:** Adobe won't show "Signed by…". That needs a
  certificate and a PKCS#7 signature inside the PDF.
- **Legal identity, trusted timestamps and multi-party signing** need a small backend
  (email/OTP checks, a timestamp server, sending documents to others).
- **Offline:** add a service worker (e.g. `vite-plugin-pwa`) to make it installable as an app.
