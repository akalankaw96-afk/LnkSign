// Entry for content pages (home, landing pages, guides, privacy).
import './style.css';
import { ensureHost, rewriteLinks } from './hosts.js';
import { initAds } from './ads.js';
import './analytics.js';

ensureHost('site');
rewriteLinks();
initAds();
