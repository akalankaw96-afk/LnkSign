// Keeps content pages on the site hostname and the tool on the app hostname.
import config from '../site.config.js';

const hostOf = (url) => { try { return new URL(url).hostname; } catch { return ''; } };
const trim = (url) => url.replace(/\/+$/, '');

export const SITE_HOST = hostOf(config.siteUrl);
export const APP_HOST = hostOf(config.appUrl);

/** True once real, different hostnames are set in site.config.js. */
export const hostsConfigured = Boolean(
  SITE_HOST && APP_HOST && SITE_HOST !== APP_HOST && !/example\.com$/.test(SITE_HOST + APP_HOST),
);

const active = hostsConfigured && !import.meta.env.DEV;

/** Redirect to the right hostname for this kind of page ('site' | 'app'). */
export function ensureHost(kind) {
  if (!active) return;
  const want = kind === 'app' ? APP_HOST : SITE_HOST;
  if (location.hostname !== want) {
    const base = trim(kind === 'app' ? config.appUrl : config.siteUrl);
    location.replace(base + location.pathname + location.search + location.hash);
  }
}

export const appHref = (path) => (active ? trim(config.appUrl) + path : path);
export const siteHref = (path) => (active ? trim(config.siteUrl) + path : path);

/** Rewrite <a data-app-href="/x/"> and <a data-site-href="/x/"> to the right host. */
export function rewriteLinks(root = document) {
  for (const a of root.querySelectorAll('[data-app-href]')) a.href = appHref(a.dataset.appHref);
  for (const a of root.querySelectorAll('[data-site-href]')) a.href = siteHref(a.dataset.siteHref);
}
