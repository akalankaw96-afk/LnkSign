// Site settings. Edit these before deploying.
//
// SignLocally runs on TWO hostnames from ONE deployment:
//   siteUrl → content pages (home, landing pages, guides). Ads are allowed here.
//   appUrl  → the signing tool (/sign-pdf/, /verify-pdf/). Never any ads.
//
// They must be different hostnames (e.g. www.inkwell.app and app.inkwell.app).
// Browsers keep localStorage/IndexedDB separate per hostname, so ad scripts on
// the content pages can never read saved signatures, file names or the seal key
// that the tool keeps on the app hostname.
//
// Point both domains at the same Netlify / Vercel / Cloudflare Pages site.
// While these still say example.com, links stay relative and nothing redirects.
export default {
  name: 'SignLocally',
  siteUrl: 'https://www.signlocally.com',
  appUrl: 'https://app.signlocally.com',

  // Google AdSense. Leave empty until your account is approved.
  adsenseClient: '', // e.g. 'ca-pub-1234567890123456'
  // Ad unit IDs from AdSense → Ads → By ad unit, keyed by slot name used in pages.
  adSlots: {
    'home-mid': '',
    'home-bottom': '',
    'article-mid': '',
    'article-bottom': '',
  },
};
