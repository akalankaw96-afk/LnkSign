// Content pages. `npm run dev` / `npm run build` turn these into static HTML
// (scripts/generate.mjs). Edit text here, not in the generated index.html files.
//
// Body text may use simple HTML. Links to the tool use the token {{APP}}, which
// becomes the app hostname in production, e.g. href="{{APP}}/sign-pdf/".
//
// Each page:
//   path         URL path, ending in /
//   title        <title> (aim for under 60 characters)
//   description  meta description (aim for 120–160 characters)
//   h1, lead     main heading and first paragraph
//   steps        optional numbered how-to steps
//   sections     [{ h2, html }]
//   faq          [{ q, a }]  → also emitted as FAQPage structured data
//   related      paths of other pages to link to

export const home = {
  path: '/',
  title: 'Sign PDF, Word & Images Online Free – No Upload | SignLocally',
  description: 'Sign PDFs, Word files and images in your browser for free. Draw, type or upload your signature, add the date and initials. Nothing is uploaded.',
  h1: 'Sign PDF, Word and image files online, free, without uploading them.',
  lead: 'Draw, type or upload your signature, add it to a PDF, a Word document or a photo, add the date and your initials, and download the signed file. Everything happens in your browser, so your document never leaves your device.',
  features: [
    ['Draw, type or upload', 'Smooth pen strokes, handwriting fonts, or a photo of your real signature with the white background removed automatically.'],
    ['Signature, initials, date, text', 'Every field a form usually asks for. Drag, resize and copy fields to every page.'],
    ['Nothing is uploaded', 'Your PDF is opened by your browser. There is no server that receives it, and the signing page has no ads or trackers.'],
    ['Tamper seal', 'Optionally seal the signed file with SHA-256 and ECDSA, so anyone can check later that it has not been changed.'],
    ['Audit page', 'Optionally add a last page listing the signer, time, fields and the original file’s hash.'],
    ['PDF, Word and images', 'Sign PDFs, Word (.docx) files and JPG, PNG or WebP images. Word files come back as Word, images as images.'],
    ['Works on any device', 'Windows, Mac, Linux, iPhone, iPad and Android, in any modern browser. No app or account.'],
  ],
  steps: [
    'Open the signing tool and choose your PDF, Word file or image.',
    'Create your signature: draw it, type it or upload a picture.',
    'Click Signature, Date, Name or Text and drag each field into place.',
    'Download the signed file: PDFs as PDF, Word files as Word, images as images.',
  ],
  faq: [
    { q: 'Is SignLocally really free?', a: 'Yes. Signing is free with no account, no watermark on your pages and no limit on documents. The content pages show ads; the signing tool itself never does.' },
    { q: 'Is my file uploaded to a server?', a: 'No. Your file is read and edited by your browser using JavaScript. You can turn off your internet connection after the page loads and it still works.' },
    { q: 'Is an electronic signature legally valid?', a: 'Many countries accept electronic signatures for most everyday documents, for example under the ESIGN Act in the US and the eIDAS regulation in the EU. Some documents, such as wills or property deeds, may need more. Check the rules for your document and country.' },
    { q: 'Can I sign Word files and images?', a: 'Yes. Word (.docx) files get the signature inserted and come back as .docx. JPG, PNG and WebP images come back as signed images, with a PDF copy.' },
    { q: 'Can I sign on my phone?', a: 'Yes. Open the tool in Safari or Chrome on your phone, choose the PDF from Files or Downloads, and draw your signature with your finger.' },
    { q: 'Does SignLocally keep my signature?', a: 'Only if you tick “Remember on this device”. It is then saved in your browser’s storage on your device, never on a server.' },
  ],
  related: ['/sign-pdf-without-uploading/', '/fill-and-sign-pdf/', '/sign-word-document/', '/sign-image/', '/sign-pdf-on-iphone-android/', '/add-initials-and-date-to-pdf/', '/guides/electronic-vs-digital-signature/'],
};

export const pages = [
  {
    path: '/sign-pdf-without-uploading/',
    nav: 'Private PDF signer',
    title: 'Sign a PDF Without Uploading It – Private & Free | SignLocally',
    description: 'Sign PDFs privately in your browser. The file never leaves your device: no upload, no account, no server. Free, with optional tamper seal.',
    h1: 'Sign a PDF without uploading it',
    lead: 'Most online PDF signers send your document to their servers. SignLocally does not: the PDF is opened, signed and saved by your own browser, so contracts, ID documents and medical forms stay on your device.',
    steps: [
      'Open the signing tool. The page loads once and then works without the internet.',
      'Choose your PDF. It is read into your browser’s memory only.',
      'Add your signature and any other fields.',
      'Download the signed PDF. Close the tab and nothing is left behind except what you chose to remember.',
    ],
    sections: [
      { h2: 'How “no upload” works', html: '<p>SignLocally is a static web page. It uses <b>pdf.js</b> (from Mozilla) to show your PDF and <b>pdf-lib</b> to write your signature into it, both running inside the browser tab. There is no upload endpoint for your file to be sent to.</p><p>You can check it yourself: open your browser’s developer tools, go to the Network tab and sign a document. You will see no request carrying your file.</p>' },
      { h2: 'Why this matters', html: '<p>Uploaded files can be stored, logged, backed up or leaked, even by honest services. Signing locally removes that risk for documents such as employment contracts, rental agreements, bank forms, NDAs and anything with personal details.</p>' },
      { h2: 'No ads on the signing page', html: '<p>SignLocally is paid for by ads on its information pages like this one. The signing tool runs on a separate address with <b>no ads, trackers or third-party scripts</b>, and its security policy blocks them from loading.</p>' },
    ],
    faq: [
      { q: 'Can I use it offline?', a: 'Yes. Once the signing page has loaded, you can disconnect from the internet and sign as many PDFs as you like.' },
      { q: 'Where is my saved signature stored?', a: 'If you tick “Remember on this device”, the signature image is stored in your browser on this device. Clear your browser data to remove it.' },
      { q: 'Is the code open source?', a: 'The project is designed to be published openly so anyone can check that files are never sent anywhere.' },
    ],
    related: ['/fill-and-sign-pdf/', '/guides/electronic-vs-digital-signature/', '/privacy/'],
  },
  {
    path: '/fill-and-sign-pdf/',
    nav: 'Fill and sign',
    title: 'Fill and Sign a PDF Online Free – Text, Date, Checkbox | SignLocally',
    description: 'Fill in and sign PDF forms for free: add text, your name, the date, checkmarks, initials and your signature. No upload and no account needed.',
    h1: 'Fill and sign a PDF form online',
    lead: 'Got a form that needs your name, the date, a few ticks and a signature? Add them all in one place and download a finished PDF, without printing or scanning.',
    steps: [
      'Open the signing tool and choose the PDF form.',
      'Click Text or Name and type into the box; drag it onto the line.',
      'Add a Date field (filled with today’s date) and Checkbox ticks where needed.',
      'Add your signature and initials, then press Finish & download.',
    ],
    sections: [
      { h2: 'Fields you can add', html: '<ul><li><b>Signature</b>: drawn, typed or uploaded</li><li><b>Initials</b>: for every page of a contract</li><li><b>Date</b>: today’s date, editable</li><li><b>Name</b>: remembered for next time</li><li><b>Text</b>: any words, such as an address or reference number</li><li><b>Checkbox</b>: an X mark you can toggle</li></ul>' },
      { h2: 'Tips for neat results', html: '<p>Zoom in before placing small fields. Drag the corner handle to resize text so it matches the form. Use the arrow keys to nudge a selected field by one point (hold Shift for ten).</p><p>Need your initials on every page? Place them once and use <b>Copy to all pages</b>.</p>' },
    ],
    faq: [
      { q: 'Can I type into the existing form boxes of a fillable PDF?', a: 'Not yet. For now, place Text fields on top of the boxes. Native form filling is planned.' },
      { q: 'Which characters can I type?', a: 'Text fields currently support Latin letters (English and most European languages). Other scripts are planned.' },
    ],
    related: ['/add-initials-and-date-to-pdf/', '/sign-pdf-on-iphone-android/', '/sign-pdf-without-uploading/'],
  },
  {
    path: '/sign-pdf-on-iphone-android/',
    nav: 'Sign on phone',
    title: 'Sign a PDF on iPhone or Android – Free, No App | SignLocally',
    description: 'Sign PDFs on your iPhone, iPad or Android phone in the browser. Draw your signature with your finger and download. No app, no account, no upload.',
    h1: 'Sign a PDF on iPhone or Android',
    lead: 'You do not need to install an app to sign a PDF on your phone. Open SignLocally in Safari or Chrome, draw your signature with your finger, and save the signed file back to your phone.',
    steps: [
      'Open the signing tool in Safari (iPhone/iPad) or Chrome (Android).',
      'Tap Choose PDF and pick the file from Files, Downloads, Drive or your email attachment.',
      'Tap Signature and draw with your finger on the pad. Turn the phone sideways for more room.',
      'Tap the page to place fields, drag them into position, then tap Finish & download.',
    ],
    sections: [
      { h2: 'Finding the signed file', html: '<p><b>iPhone and iPad:</b> after the download, open the Files app and look in Downloads, or tap the share icon to send the PDF straight to Mail or WhatsApp.</p><p><b>Android:</b> the file is saved in Downloads. Open it from the notification or from the Files app.</p>' },
      { h2: 'Tips for a clean signature on a small screen', html: '<p>Rotate to landscape before drawing, use the thinner pen setting, and sign slowly. If you do not like a stroke, tap Undo stroke instead of starting again. You can also upload a photo of your signature written on white paper.</p>' },
    ],
    faq: [
      { q: 'Does it work on iPad with Apple Pencil?', a: 'Yes. The pad accepts mouse, finger and stylus input.' },
      { q: 'Can I share the signed PDF directly?', a: 'Yes. On phones that support it, the Signed page shows a Share button that opens your phone’s share menu.' },
    ],
    related: ['/fill-and-sign-pdf/', '/sign-pdf-without-uploading/', '/add-initials-and-date-to-pdf/'],
  },
  {
    path: '/add-initials-and-date-to-pdf/',
    nav: 'Initials and date',
    title: 'Add Initials and Date to a PDF Online – Free | SignLocally',
    description: 'Add your initials to every page of a PDF and insert today’s date in seconds. Free, private and in your browser, with no upload.',
    h1: 'Add initials and the date to a PDF',
    lead: 'Contracts often ask for your initials on every page and a date next to your signature. SignLocally lets you create your initials once, copy them to all pages in one click, and add a date field filled with today’s date.',
    steps: [
      'Open the signing tool and choose your PDF.',
      'Click Initials and create them: draw, or type your name and SignLocally makes the initials.',
      'Place the initials on page 1, then choose Copy to all pages.',
      'Click Date to add today’s date, move it next to your signature, and download.',
    ],
    sections: [
      { h2: 'Changing the date format', html: '<p>The Date field uses your device’s date format, such as “Nov 28, 2026” or “28 Nov 2026”. Click the field to type any other format, for example 28/11/2026.</p>' },
      { h2: 'Moving initials on one page only', html: '<p>Copies are separate fields. After copying, you can drag the initials on any single page without affecting the others, or delete the ones you do not need.</p>' },
    ],
    faq: [
      { q: 'Can I use a different style for my initials?', a: 'Yes. Initials are created separately from your signature, so you can draw them or pick a different handwriting font.' },
      { q: 'Is the date checked or certified?', a: 'No. The date is text you place. If you add the tamper seal, the sealing time comes from your device clock.' },
    ],
    related: ['/fill-and-sign-pdf/', '/sign-pdf-on-iphone-android/', '/guides/electronic-vs-digital-signature/'],
  },
  {
    path: '/sign-word-document/',
    cta: 'Sign a Word file \u2014 free',
    nav: 'Sign a Word document',
    title: 'Sign a Word Document Online Free – No Upload | SignLocally',
    description: 'Add your signature, name and date to a Word (.docx) file in your browser and get a .docx back. Free, private, no upload and no account.',
    h1: 'Sign a Word document (.docx)',
    lead: 'Need to sign a Word file and send it back as Word? SignLocally inserts your signature, name and date into the .docx itself, so it still opens and edits normally in Word, Google Docs and LibreOffice.',
    steps: [
      'Open the signing tool and choose your .docx file.',
      'Pick where the signature goes: at placeholders, after a paragraph you click, or at the end.',
      'Create your signature by drawing, typing or uploading it.',
      'Press Sign & download .docx.',
    ],
    sections: [
      { h2: 'Use placeholders for an exact spot', html: '<p>Word lays out text itself, so the safest way to choose an exact spot is to type a placeholder in the document: <b>{{signature}}</b>, <b>{{name}}</b> and <b>{{date}}</b> (or [Signature], [Name], [Date]). SignLocally replaces each one with your signature image, your name and the date.</p><p>No placeholders? Click any paragraph and the signature is added on new lines after it.</p>' },
      { h2: 'Word file or PDF?', html: '<p>Return a <b>Word file</b> when the other person still needs to edit it. Return a <b>PDF</b> when the document is final: save it as PDF in Word, then sign the PDF in SignLocally to place the signature anywhere on the page and add the optional tamper seal.</p>' },
    ],
    faq: [
      { q: 'Does it work with old .doc files?', a: 'No. Open the file in Word or LibreOffice and save it as .docx (or as PDF) first.' },
      { q: 'Is my Word file uploaded?', a: 'No. The .docx is unzipped and edited inside your browser. Nothing is sent to a server.' },
      { q: 'Can I add the tamper seal to a Word file?', a: 'Not yet. Save the document as PDF and sign the PDF to add the seal.' },
    ],
    related: ['/fill-and-sign-pdf/', '/sign-image/', '/sign-pdf-without-uploading/'],
  },
  {
    path: '/sign-image/',
    cta: 'Sign an image \u2014 free',
    nav: 'Sign an image or photo',
    title: 'Add a Signature to an Image or Photo – Free | SignLocally',
    description: 'Put your signature, initials and date on a JPG, PNG or WebP image in your browser. Download the signed image and a PDF copy. No upload.',
    h1: 'Add a signature to an image or photo',
    lead: 'Signing a photo of a delivery note, a scanned form or a picture of a document? Open the image in SignLocally, place your signature and the date, and download a signed image in the same format, plus a PDF copy.',
    steps: [
      'Open the signing tool and choose a JPG, PNG or WebP image.',
      'Click Signature and create it, then drag it into place.',
      'Add the date, your name, initials or any text.',
      'Press Finish & download to get the signed image (and a PDF copy).',
    ],
    sections: [
      { h2: 'Same quality, same format', html: '<p>The signature is drawn onto the original pixels, so the result has the same size and quality as your photo. JPG stays JPG; PNG and WebP are saved as PNG. Photos from phones are turned the right way up automatically.</p>' },
      { h2: 'When to use the PDF copy', html: '<p>Many offices prefer documents as PDF. The PDF copy can also carry the optional audit page and tamper seal, which lets anyone check later that the file has not been changed.</p>' },
    ],
    faq: [
      { q: 'Which image types are supported?', a: 'JPG, PNG and WebP, up to 50 MB. Very large photos are scaled to 6,000 pixels on the longest side.' },
      { q: 'Is the image uploaded?', a: 'No. The image is opened and edited in your browser only.' },
    ],
    related: ['/sign-pdf-on-iphone-android/', '/sign-word-document/', '/add-initials-and-date-to-pdf/'],
  },
  {
    path: '/guides/electronic-vs-digital-signature/',
    nav: 'Electronic vs digital signature',
    title: 'Electronic vs Digital Signature: What’s the Difference? | SignLocally',
    description: 'Electronic and digital signatures are not the same. Learn what each one is, how they prove a document was not changed, and which one you need.',
    h1: 'Electronic signature vs digital signature',
    lead: 'People use the two terms as if they meant the same thing, but they do not. An electronic signature shows that you agreed. A digital signature uses cryptography to prove the document was not changed and, with a certificate, who signed it.',
    sections: [
      { h2: 'Electronic signature', html: '<p>An electronic signature is any electronic sign of agreement: a drawn signature placed on a PDF, a typed name, or a click on “I agree”. Many countries accept electronic signatures for most everyday documents, such as under the ESIGN Act and UETA in the US and the eIDAS regulation in the EU.</p><p>On its own, a signature image does not stop someone from editing the document afterwards. That is why services add audit trails and tamper protection.</p>' },
      { h2: 'Digital signature', html: '<p>A digital signature is a cryptographic calculation over the document’s exact bytes, made with a private key. Anyone with the matching public key can check that the document has not changed by even one character. When the key belongs to a certificate issued by a trusted authority, the signature also identifies the signer. PDF readers show this as “Signed by…”.</p>' },
      { h2: 'Side by side', html: '<table><thead><tr><th></th><th>Electronic signature</th><th>Digital signature</th></tr></thead><tbody><tr><td>What it is</td><td>A mark of agreement (image, typed name, click)</td><td>A cryptographic proof over the file</td></tr><tr><td>Detects changes</td><td>Not by itself</td><td>Yes, any change breaks it</td></tr><tr><td>Proves identity</td><td>Only with extra checks (email, ID)</td><td>Yes, when backed by a trusted certificate</td></tr><tr><td>Typical use</td><td>Everyday contracts, forms, agreements</td><td>Regulated, high-value or government documents</td></tr></tbody></table>' },
      { h2: 'Where SignLocally fits', html: '<p>SignLocally creates an <b>electronic signature</b> (your drawn, typed or uploaded signature on the page) and can add a <b>tamper seal</b>: a SHA-256 hash signed with an ECDSA key that lives in your browser. The seal lets anyone check on the <a href="{{APP}}/verify-pdf/">Verify page</a> that the file has not changed since it was sealed. Because the key is created on your device rather than issued by an authority, the seal does not prove who you are.</p>' },
      { h2: 'Which one do you need?', html: '<p>For most everyday paperwork, such as rental agreements, offer letters, school and club forms, an electronic signature is what is asked for. If a bank, court or government office specifies a qualified or certificate-based digital signature, use a provider that issues certificates. When unsure, ask whoever requested the signature.</p>' },
    ],
    faq: [
      { q: 'Is a scanned signature an electronic signature?', a: 'Yes. A picture of your handwritten signature placed on a document is a common form of electronic signature.' },
      { q: 'Is this legal advice?', a: 'No. Rules vary by country and document type. Check with the person requesting the signature or a qualified lawyer.' },
    ],
    related: ['/sign-pdf-without-uploading/', '/fill-and-sign-pdf/'],
  },
];

export const privacy = {
  path: '/privacy/',
  nav: 'Privacy',
  title: 'Privacy Policy | SignLocally',
  description: 'How SignLocally handles your data: PDFs are processed only in your browser and never uploaded. Ads appear on information pages only.',
  h1: 'Privacy policy',
  lead: 'Short version: your documents never leave your device. The signing tool has no ads, analytics or trackers. Information pages like this one may show ads to keep SignLocally free.',
  sections: [
    { h2: 'Your documents', html: '<p>PDFs, Word files and images you open in the signing tool are processed entirely in your browser. They are not uploaded to, stored on, or seen by any server we run. When you close the tab, the document is gone from SignLocally.</p>' },
    { h2: 'What is stored on your device', html: '<ul><li>Your signature and initials images, only if you tick “Remember on this device”.</li><li>Your name, to fill Name fields.</li><li>The names (not contents) of your last five files, with their status.</li><li>A signing key for the tamper seal. The private part cannot be exported.</li></ul><p>All of this lives in your browser storage for the tool’s address only. Clear your browser data for that address to remove it.</p>' },
    { h2: 'Two separate addresses', html: '<p>The signing tool runs on a separate address from these information pages. Browsers keep the storage of different addresses apart, so nothing on these pages, including ads, can read what the tool stores.</p>' },
    { h2: 'Ads and cookies on information pages', html: '<p>Information pages may show ads from Google AdSense. Google and its partners may use cookies to show ads based on your visits to this and other sites. You can manage personalised advertising at <a href="https://adssettings.google.com" rel="nofollow">Google Ad Settings</a>. Visitors in the EU and UK are asked for consent before personalised ads are shown.</p>' },
    { h2: 'Analytics', html: '<p>Information pages (like this one) use a privacy-friendly, cookie-free analytics service to count page views, see which pages are popular and which sites send visitors. It does not use cookies, does not build a profile of you and does not identify you personally. The signing tool and the Verify page load no analytics at all.</p>' },
    { h2: 'Changes to this policy', html: '<p>If this policy changes, the updated version will be posted on this page with a new date.</p><p><b>Last updated:</b> 1 December 2026</p>' },
    { h2: 'Contact', html: '<p>Questions about privacy? Email <a href="mailto:hello@signlocally.com">hello@signlocally.com</a>.</p>' },
  ],
  faq: [],
  related: [],
};

export const trust = [
  {
    path: '/about/',
    nav: 'About',
    title: 'About SignLocally – Private Document Signing in Your Browser',
    description: 'SignLocally is a free tool for signing PDFs, Word files and images in your browser. Why it exists, how it works and how it is funded.',
    h1: 'About SignLocally',
    lead: 'SignLocally lets anyone sign a PDF, a Word document or an image for free, without uploading it anywhere. It is an independent project, built and run by an independent developer.',
    sections: [
      { h2: 'Why SignLocally exists', html: '<p>Most online signing tools ask you to upload your document to their servers. For a rental agreement, a job offer or a medical form, that means trusting a company you may know nothing about with your personal details.</p><p>SignLocally was built on a simple idea: signing a document should not require sending it anywhere. Everything happens inside your own browser, on your own device.</p>' },
      { h2: 'How it works', html: '<ul><li>Your file is opened by your browser using open-source libraries: <b>pdf.js</b> from Mozilla to display PDFs, and <b>pdf-lib</b> and <b>JSZip</b> to write your signature into PDF and Word files.</li><li>You draw, type or upload your signature and place it where you want.</li><li>The signed file is created on your device and downloaded straight to it.</li><li>An optional tamper seal lets anyone check later, on the <a href=\"{{APP}}/verify-pdf/\">Verify page</a>, that a signed PDF has not been changed.</li></ul><p>There is no upload step and no server that receives your documents. Once the tool has loaded, it even works offline.</p>' },
      { h2: 'Open source', html: '<p>The code is published openly, so anyone can check that files are never sent anywhere: <a href=\"https://github.com/akalankaw96-afk/LnkSign\" rel=\"noopener\">SignLocally on GitHub</a>.</p>' },
      { h2: 'How SignLocally is funded', html: '<p>Signing is free, with no account and no watermark on your pages. To pay for running the site, information pages like this one may show ads. The signing tool itself runs on a separate address and never shows ads or loads trackers. You can read the details in our <a href=\"/privacy/\">privacy policy</a>.</p>' },
      { h2: 'Get in touch', html: '<p>Found a bug, have an idea or a question? Email <a href=\"mailto:hello@signlocally.com\">hello@signlocally.com</a> or see the <a href=\"/contact/\">contact page</a>.</p>' },
    ],
    faq: [],
    related: ['/sign-pdf-without-uploading/', '/guides/electronic-vs-digital-signature/', '/contact/'],
  },
  {
    path: '/contact/',
    nav: 'Contact',
    title: 'Contact SignLocally',
    description: 'Contact SignLocally by email for bug reports, feature ideas, privacy questions or business enquiries.',
    h1: 'Contact',
    lead: 'The best way to reach SignLocally is by email: hello@signlocally.com. Messages are usually answered within a few days.',
    sections: [
      { h2: 'Email', html: '<p><a href=\"mailto:hello@signlocally.com\"><b>hello@signlocally.com</b></a></p>' },
      { h2: 'What to write about', html: '<ul><li><b>Bugs:</b> what you did, what happened, and which browser and device you used.</li><li><b>Feature ideas:</b> what you are trying to sign and what would make it easier.</li><li><b>Privacy questions:</b> anything about how your data is handled.</li><li><b>Business enquiries:</b> partnerships or using SignLocally in your organisation.</li></ul>' },
      { h2: 'Please do not send documents', html: '<p>SignLocally never needs your documents, and nobody from SignLocally will ask for them. Please do not attach contracts, ID documents or other private files to your email. A short description or a screenshot with personal details hidden is enough.</p>' },
      { h2: 'Developers', html: '<p>You can also report issues or look at the code on <a href=\"https://github.com/akalankaw96-afk/LnkSign\" rel=\"noopener\">GitHub</a>.</p>' },
    ],
    faq: [],
    related: ['/about/', '/privacy/'],
  },
  {
    path: '/terms/',
    nav: 'Terms',
    title: 'Terms of Use | SignLocally',
    description: 'The terms for using SignLocally, a free in-browser tool for signing PDFs, Word files and images.',
    h1: 'Terms of use',
    lead: 'By using SignLocally you agree to these terms. They are short and written in plain language.',
    sections: [
      { h2: 'The service', html: '<p>SignLocally is a free tool that lets you add signatures, initials, dates and text to PDFs, Word (.docx) files and images. All processing happens in your browser. SignLocally does not receive, store or see your documents.</p>' },
      { h2: 'Your responsibility', html: '<ul><li>Only sign documents you are entitled to sign, and only with your own signature or one you are authorised to use.</li><li>Do not use SignLocally to forge signatures, to mislead anyone, or for any unlawful purpose.</li><li>Keep your own copies of signed documents. SignLocally does not keep them for you.</li></ul>' },
      { h2: 'Legal validity', html: '<p>Whether an electronic signature is accepted depends on your country, the type of document and the people involved. SignLocally does not guarantee that a signed document will be legally valid or accepted for any purpose. Nothing on this site is legal advice. If in doubt, ask the person who requested the signature or a qualified lawyer.</p>' },
      { h2: 'Tamper seal', html: '<p>The optional tamper seal shows whether a sealed PDF has been changed since it was sealed. It does not prove who signed the document, and the time it records comes from the signer’s device.</p>' },
      { h2: 'No warranty', html: '<p>SignLocally is provided “as is”, without warranty of any kind. We work to keep it reliable, but we cannot promise it will be free of errors or always available. To the extent the law allows, SignLocally is not liable for any loss arising from its use.</p>' },
      { h2: 'Ads and other sites', html: '<p>Information pages may show ads and links to other websites. We are not responsible for the content of other websites. See the <a href=\"/privacy/\">privacy policy</a> for how ads and analytics work here.</p>' },
      { h2: 'Changes', html: '<p>These terms may be updated from time to time. The latest version is always on this page.</p><p><b>Last updated:</b> 1 December 2026</p>' },
      { h2: 'Contact', html: '<p>Questions about these terms? Email <a href=\"mailto:hello@signlocally.com\">hello@signlocally.com</a>.</p>' },
    ],
    faq: [],
    related: ['/privacy/', '/about/'],
  },
];
