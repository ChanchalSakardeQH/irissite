/**
 * 4.0: the website's look, set by the committee in Accounts → Website → Look of the website (public/site):
 *   theme:  the society's colour, one of BRANDS (buttons, links and a bar across the top of every page)
 *   banner: { on, text, tone: 'info'|'warn'|'urgent', place: 'top'|'bottom', link, linkText, until, onAccounts,
 *             audience: 'all' (everyone, 4.0) | 'signedIn' (4.0.1: only people signed in: member pages and the accounts page) }
 * The colour is kept in this browser too, so the next visit opens in it at once. It is shown with the visitor's own
 * Display choice Automatic, Light or Dark; a visitor who picks Warm paper, Green or High contrast keeps that.
 * Stored as html[data-brand] (the visitor's Display choice is html[data-theme]).
 */
import { esc } from './data.js';
import { DEFAULT_SITE } from './defaults.js';

export const BRANDS = {
  classic: { label: 'Classic blue', colour: '#2D3E9A' },
  iris: { label: 'Iris (purple)', colour: '#5B3A9B' },
  teal: { label: 'Teal', colour: '#0E6B68' },
  green: { label: 'Green', colour: '#2E6B33' },
  maroon: { label: 'Maroon', colour: '#8A2638' },
  saffron: { label: 'Saffron', colour: '#C96A12' }
};
/** The society's colour until the committee picks one (DEFAULT_SITE.theme in defaults.js). */
export const DEFAULT_BRAND = BRANDS[DEFAULT_SITE?.theme] ? DEFAULT_SITE.theme : 'classic';
export const BANNER_TONES = { info: 'Information', warn: 'Important (amber)', urgent: 'Urgent (red)' };

export function applyBrand(brand) {
  const b = BRANDS[brand] ? brand : DEFAULT_BRAND;
  document.documentElement.dataset.brand = b;
  try { localStorage.setItem('siteBrand', b); } catch (e) { /* private mode */ }
  return b;
}

const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

/** Shows (or removes) the banner. where: 'public' or 'accounts'; signedIn: someone is signed in on this page. */
export function applyBanner(banner, where = 'public', signedIn = false) {
  document.querySelectorAll('.site-banner').forEach((el) => el.remove());
  const b = banner || {};
  if (!b.on || !String(b.text || '').trim()) return;
  const onlySignedIn = b.audience === 'signedIn';
  if (where === 'accounts' && !b.onAccounts && !onlySignedIn) return;
  if (where === 'public' && onlySignedIn && !signedIn) return;
  if (b.until && b.until < todayIST()) return;
  const key = `bannerClosed:${String(b.text).slice(0, 60)}`;
  try { if (b.tone !== 'urgent' && sessionStorage.getItem(key)) return; } catch (e) { /* ignore */ }
  const link = /^https?:\/\/|^#|^[\w-]+\.html/.test(String(b.link || '')) ? b.link : '';
  const el = document.createElement('div');
  el.className = `site-banner tone-${BANNER_TONES[b.tone] ? b.tone : 'info'}${b.place === 'bottom' ? ' at-bottom' : ''}`;
  el.setAttribute('role', b.tone === 'urgent' ? 'alert' : 'status');
  el.innerHTML = `<div class="wrap"><span>${esc(b.text)}</span>${link ? `<a href="${esc(link)}"${/^https?:/.test(link) ? ' target="_blank" rel="noopener"' : ''}>${esc(b.linkText || 'More')}</a>` : ''}${b.tone !== 'urgent' ? '<button class="sb-close" type="button" aria-label="Hide this message">×</button>' : ''}</div>`;
  el.querySelector('.sb-close')?.addEventListener('click', () => { el.remove(); try { sessionStorage.setItem(key, '1'); } catch (e) { /* ignore */ } });
  const header = document.querySelector('.site-header');
  if (b.place === 'bottom') document.body.appendChild(el);
  else if (header) header.before(el);
  else document.body.prepend(el);
}

export function applySiteLook(site, where = 'public', signedIn = false) {
  applyBrand(site?.theme);
  applyBanner(site?.banner, where, signedIn);
}
