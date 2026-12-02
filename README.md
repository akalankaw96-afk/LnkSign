# SignLocally

**Sign PDF, Word and image files in your browser. Your file never leaves your device.**

👉 **Try it: [www.signlocally.com](https://www.signlocally.com)**: free, no account, no upload, no watermark.

![SignLocally editor: a PDF with a typed signature and date placed on the signature line](docs/screenshot.png)

## Why

Most online signing tools upload your document to their servers. For a rental agreement, a job offer
or a medical form, that means handing your personal details to a company you know nothing about.

SignLocally does everything **inside your browser**. There is no upload endpoint and no server that
receives your documents. Once the page has loaded, it even works offline. You can check it yourself:
open your browser's developer tools, watch the Network tab, and sign a document.

## What it does

- **PDF:** place signature, initials, date, name, text and checkboxes anywhere, on any page
- **Word (.docx):** inserts your signature, name and date into the document at `{{signature}}`-style
  placeholders or after a paragraph you pick, and gives you back a normal .docx
- **Images (JPG, PNG, WebP):** sign a photo or scan; get the signed image plus a PDF copy
- **Signatures:** draw (mouse, finger or stylus), type in a handwriting font, or upload a photo of
  your real signature with the white background removed automatically
- **Tamper seal (optional):** a SHA-256 hash signed with an ECDSA key that lives in your browser.
  Anyone can check on the [Verify page](https://app.signlocally.com/verify-pdf/) that a sealed PDF hasn't changed
- **Audit page (optional):** signer, time, fields placed and the original file's hash
- **Works on phones:** iPhone, Android, tablets and desktop, in any modern browser

## How it works

| Step | Library | Where it runs |
| --- | --- | --- |
| Show the PDF | [pdf.js](https://github.com/mozilla/pdf.js) (Mozilla) | Your browser |
| Write the signed PDF | [pdf-lib](https://github.com/Hopding/pdf-lib) | Your browser |
| Edit Word files | [JSZip](https://github.com/Stuk/jszip) | Your browser |
| Tamper seal | Web Crypto API (SHA-256, ECDSA P-256) | Your browser |

The signing tool runs on its own address (`app.signlocally.com`) with a strict Content-Security-Policy
that blocks every third-party script. The information pages that may show ads run on `www.`, and
browsers keep the two addresses' storage apart, so nothing on those pages can read your saved
signature or anything else the tool stores.

**Limits, honestly:** the tamper seal proves a file hasn't changed, not *who* signed it (the key is
self-generated and the time comes from your device). Whether an e-signature is accepted depends on
your country and document; nothing here is legal advice.

---

## For developers

### Run it

```bash
npm install
npm run dev        # http://localhost:5173  (home) · /sign-pdf/ (the tool)
npm run build      # static site in dist/
```

Needs Node 20+. `npm run dev` and `npm run build` first run `scripts/generate.mjs`,
which builds the content pages, `sitemap.xml` and `robots.txt` from `content/pages.js`.

### Site structure

| URL | What | Ads |
| --- | --- | --- |
| `/` | Home page | Slots ready (off until AdSense is set up) |
| `/sign-pdf-without-uploading/`, `/fill-and-sign-pdf/`, `/sign-word-document/`, `/sign-image/`, `/sign-pdf-on-iphone-android/`, `/add-initials-and-date-to-pdf/` | Landing pages, one per search need | Slots ready |
| `/guides/…` | Guides | Slots ready |
| `/about/`, `/contact/`, `/privacy/`, `/terms/` | Trust pages | Never |
| `/sign-pdf/` | The signing tool (upload, editor, done) | **Never** |
| `/verify-pdf/` | Seal checker | **Never** |

Every content page has its own title, meta description, canonical URL, Open Graph tags and
FAQ structured data; the home page has WebApplication structured data.
To add a page, add an entry to `pages` in `content/pages.js` and run `npm run pages`.

### Two hostnames: keep ads away from documents

Ad scripts run with full access to the page and its storage, so the tool runs on a
**separate hostname** from the pages that may show ads (`site.config.js`):

- `siteUrl` (`https://www.signlocally.com`): content pages, ads allowed
- `appUrl` (`https://app.signlocally.com`): `/sign-pdf/` and `/verify-pdf/`, never ads

In production, pages opened on the wrong host redirect to the right one, links between them
point at the right host, `src/ads.js` only loads AdSense on the site host, and the app pages'
Content-Security-Policy blocks all third-party scripts.

### Deploy

1. Set `siteUrl` and `appUrl` in `site.config.js`.
2. Deploy to Vercel (`vercel.json`), Netlify or Cloudflare Pages (`public/_headers` sets the
   security headers): build command `npm run build`, output directory `dist`.
3. Add **both** hostnames to the same project.
4. Submit `https://<siteUrl>/sitemap.xml` in Google Search Console.
5. After AdSense approval: put your `ca-pub-…` ID and ad unit IDs in `site.config.js`,
   add `public/ads.txt`, rebuild and deploy. Preview ad placement with `?ads=preview`.

### How the tamper seal works

1. The signed PDF is built (bytes `B`).
2. `SHA-256(B)` is computed, and `hash|signer|time` is signed with an **ECDSA P-256** key made by
   the Web Crypto API. The private key is non-extractable and kept in IndexedDB (or in memory for
   the session if the browser's storage doesn't respond).
3. The seal (hash, signature, public key, signer, time) is appended after the PDF's `%%EOF` as a
   comment line, which PDF readers ignore.
4. Verification splits the file at the seal, re-hashes the part before it and checks the signature.

### Project layout

```
site.config.js        hostnames + AdSense settings
content/pages.js      text of all content pages (edit here)
scripts/generate.mjs  builds content pages, sitemap.xml, robots.txt
sign-pdf/index.html   the tool: upload, editor, signature dialog, Word view, done
verify-pdf/index.html seal checker
src/main.js           tool: state, views, field placement, export flow
src/docx.js           read and sign .docx files
src/imageDoc.js       image → one-page PDF, and signed-image export
src/exportPdf.js      writes fields + audit page with pdf-lib
src/seal.js           SHA-256 / ECDSA seal and verification
src/signaturePad.js   drawing pad (no dependency)
src/imageUtils.js     trim, background removal, typed signatures
src/storage.js        localStorage + IndexedDB helpers (with time limits)
src/hosts.js          hostname redirects and links
src/site.js, ads.js   content pages entry + AdSense loader
src/verify.js, ui.js, pdfjs.js, style.css
```

Field positions are stored in PDF points in the page's *viewport* space (what the user sees);
on export, `viewport.convertToPdfPoint()` maps them back to real PDF coordinates, so rotated pages work.

### Known limits / ideas

- Handwriting and UI fonts load from Google Fonts; self-host them for fully offline use.
- Text fields use Helvetica (Latin only). Other scripts need `@pdf-lib/fontkit` and an embedded font.
- Not a certificate-based (PAdES) signature, so Adobe won't show "Signed by…".
- Identity checks, trusted timestamps and sending documents to others would need a small backend.
- Installable offline app (PWA) via a service worker.

## Contact

Questions, bugs or ideas: [hello@signlocally.com](mailto:hello@signlocally.com) or open an issue.
