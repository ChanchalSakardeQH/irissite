// 3.37: Display — the visitor chooses a theme and text size, with or without signing in. Kept on this device
// (browser storage); the small script in each page's <head> applies it before the page is drawn.
const THEMES = [
  ['auto', 'Automatic', 'Follows your phone or computer (light or dark)'],
  ['light', 'Light', 'Society blue on white'],
  ['dark', 'Dark', 'Easier at night'],
  ['warm', 'Warm paper', 'Soft cream, easy on the eyes'],
  ['green', 'Green', 'Calm green and white'],
  ['contrast', 'High contrast', 'Black on white, strongest outlines']
];
const SIZES = [['', 'Normal', 'A'], ['large', 'Large', 'A+'], ['larger', 'Larger', 'A++']];
const DARK = ['dark'];
const root = document.documentElement;
const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const get = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const put = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch {} };

/** Applies a theme and text size to the page (and the browser bar colour on phones). */
export function applyTheme(theme = get('siteTheme', 'auto'), text = get('siteText', '')) {
  if (!THEMES.some(([k]) => k === theme)) theme = 'auto';
  root.dataset.theme = theme;
  root.dataset.scheme = DARK.includes(theme) || (theme === 'auto' && mq?.matches) ? 'dark' : 'light';
  if (text) root.dataset.text = text; else delete root.dataset.text;
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); }
  meta.content = getComputedStyle(root).getPropertyValue('--surface').trim() || '#FFFFFF';
}

function build() {
  const inner = document.querySelector('.site-header .header-inner');
  if (!inner || inner.querySelector('.theme-wrap')) return;
  const wrap = document.createElement('div');
  wrap.className = 'theme-wrap';
  wrap.innerHTML = `<button class="theme-btn" type="button" aria-expanded="false" aria-controls="theme-panel" aria-label="Display: theme and text size" title="Theme and text size"><svg class="ti" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg><span class="tl">Display</span></button>
    <div class="theme-panel" id="theme-panel" role="dialog" aria-label="Display" hidden>
      <h2>Display</h2>
      <fieldset><legend>Theme</legend><div class="theme-options">${THEMES.map(([k, label, hint]) =>
        `<label class="theme-opt" title="${hint}"><input type="radio" name="site-theme" value="${k}"><span><i class="swatch sw-${k}" aria-hidden="true"></i>${label}</span></label>`).join('')}</div></fieldset>
      <fieldset><legend>Text size</legend><div class="theme-options sizes">${SIZES.map(([k, label, a]) =>
        `<label class="theme-opt"><input type="radio" name="site-text" value="${k}" aria-label="${label}"><span><b class="ts-a" aria-hidden="true">${a}</b>${label}</span></label>`).join('')}</div></fieldset>
      <p class="note">Saved on this device only. No sign-in needed.</p>
    </div>`;
  const toggle = inner.querySelector('.nav-toggle');
  inner.insertBefore(wrap, toggle || null);
  const btn = wrap.querySelector('.theme-btn'), panel = wrap.querySelector('.theme-panel');
  const sync = () => {
    wrap.querySelector(`input[name=site-theme][value="${root.dataset.theme || 'auto'}"]`).checked = true;
    wrap.querySelector(`input[name=site-text][value="${root.dataset.text || ''}"]`).checked = true;
  };
  const open = (on) => {
    panel.hidden = !on; btn.setAttribute('aria-expanded', String(on));
    if (on) { sync(); panel.querySelector('input:checked')?.focus(); }
  };
  btn.addEventListener('click', () => open(panel.hidden));
  panel.addEventListener('change', (e) => {
    if (e.target.name === 'site-theme') put('siteTheme', e.target.value === 'auto' ? '' : e.target.value);
    if (e.target.name === 'site-text') put('siteText', e.target.value);
    applyTheme();
  });
  document.addEventListener('click', (e) => { if (!panel.hidden && !wrap.contains(e.target)) open(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { open(false); btn.focus(); } });
}

applyTheme();
mq?.addEventListener?.('change', () => applyTheme());
window.addEventListener('storage', (e) => { if (e.key === 'siteTheme' || e.key === 'siteText') applyTheme(); });
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
