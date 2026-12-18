import { getDues, getNotices, fmt, esc, fmtDate, ownerCell, bpmCell, totals, normalise } from './data.js';
import { initFirebase, currentUser } from './firebase.js';
import { initOfflineUi } from './offline.js';
import { checkSitePause } from './sitepause.js';
initOfflineUi();
import { maskAmount } from './billing-core.js';
import { DEFAULT_SITE } from './defaults.js';
import { noticeFileBlob, attSize } from './noticefiles.js';
import { applySiteLook, applyBanner } from './sitelook.js';

const TABS = ['home', 'about', 'dues', 'notices', 'committee', 'library', 'contact', 'member'];
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

/* ---------- Tabs (hash routing) ---------- */
let applicationsShown = false;   // 4.2.2: the member page applications box, when shown
let committeeShown = false;   // 3.42: the Committee page only when the committee chooses to show it (Accounts → Website)
function showTab() {
  let id = location.hash.slice(1);
  if (!TABS.includes(id) || (id === 'committee' && !committeeShown)) id = 'home';
  $$('.tab').forEach((s) => (s.hidden = s.dataset.tab !== id));
  $$('.site-nav a').forEach((a) => {
    if (a.getAttribute('href') === '#' + id) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  $('#site-nav').classList.remove('open');
  $('.nav-toggle').setAttribute('aria-expanded', 'false');
  window.scrollTo(0, 0);
  const h1 = $(`.tab[data-tab="${id}"] h1`);
  if (h1 && document.activeElement !== document.body) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
}
window.addEventListener('hashchange', showTab);
showTab();

$('.nav-toggle').addEventListener('click', (e) => {
  const open = $('#site-nav').classList.toggle('open');
  e.currentTarget.setAttribute('aria-expanded', String(open));
});

/* ---------- Dues ---------- */
// Visitors see names with masked amounts ("x,xx,xxx", one x per digit). The eye button shows the real
// amounts to signed-in approved members and the committee, read from private/dues (protected by the rules).
const state = { block: 'all', q: '', revealed: false };
let masked = null;   // public data (names + masks)
let full = null;     // real amounts, once revealed

const EYE = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 5C6.5 5 2.7 9.1 1.5 12c1.2 2.9 5 7 10.5 7s9.3-4.1 10.5-7C21.3 9.1 17.5 5 12 5Zm0 11.5A4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 0 1 0 9Zm0-2.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/></svg>';
const eyeBtn = () => `<button type="button" class="eye" data-reveal title="${state.revealed ? 'Hide amounts' : 'Show amounts (members only)'}" aria-label="${state.revealed ? 'Hide amounts' : 'Show amounts'}">${EYE}</button>`;

/** Accepts the masked public format, older documents with amounts, or the fallback file, and returns masked rows. */
// 4.7.0: owner names only where this viewer may see them: everyone when the committee shows them publicly; else a
// signed-in member their own unit's name, and the committee and staff every name (read from the units).
let names = null;
const nameOf = (u) => names?.get(u.id) || '';
const showNames = () => Boolean(names && names.size);
function toMasked(d) {
  const pub = d.namesPublic === true;
  names = pub ? new Map(d.units.filter((u) => u.name).map((u) => [u.id, u.name])) : null;
  const units = d.units.map(({ name, ...u0 }) => {
    const u = pub ? { ...u0, name } : u0;
    return u.ownerMask !== undefined || u.owner === undefined ? u : {
      ...u, ownerMask: u.owner == null ? null : maskAmount(u.owner), cr: Number(u.owner) < 0, bpmMask: u.bpm ? maskAmount(u.bpm) : null
    };
  });
  return { ...d, units };
}
/** After signing in: the names this person may see (own unit; all units for the committee and staff). */
async function loadNames(fb, data) {
  const add = (id, n) => { if (n) (names ??= new Map()).set(id, n); };
  if (data?.ownOnly) { data.units.forEach((u) => add(u.id, u.name)); return; }
  try {
    const snap = await fb.F.getDocs(fb.F.collection(fb.db, 'units'));
    snap.docs.forEach((d) => add(d.id, d.data().name));
  } catch { /* a member allowed to see all units' amounts, but not the names */ }
}

function renderFilter(data) {
  const btns = [{ id: 'all', name: 'All' }, ...data.blocks]
    .map((b) => `<button type="button" data-block="${b.id}" aria-pressed="${state.block === b.id}">${esc(b.name)}</button>`)
    .join('');
  $('#block-filter').innerHTML = btns;
}

const realRow = (u) => (state.revealed && full ? full.units.find((x) => x.id === u.id) : null);

function ownerHTML(u) {
  const r = realRow(u);
  if (r) return ownerCell(r.owner);
  if (u.ownerMask == null) return '<span class="not-listed">Not listed</span>';
  return `<span class="masked">${u.ownerMask}${u.cr ? ' Cr' : ''}</span>`;
}
function bpmHTML(u) {
  const r = realRow(u);
  if (r) return bpmCell(r.bpm);
  return u.bpmMask ? `<span class="masked">${u.bpmMask}</span>` : '<span class="muted">—</span>';
}

/** Totals: real when revealed; otherwise the masks published for the whole society or a block. */
function totalsFor(rows, blockId) {
  if (state.revealed && full && !full.ownOnly) {
    const t = totals(rows.map((u) => full.units.find((x) => x.id === u.id) || u));
    return { due: fmt(t.due), credit: fmt(t.credit), bpm: fmt(t.bpm), creditN: t.credit };
  }
  const m = state.q ? null : blockId ? masked.masks?.blocks?.[blockId] : masked.masks?.all;
  return m ? { due: m.due, credit: m.credit, bpm: m.bpm, creditN: /x/.test(m.credit) && m.credit !== 'x' ? 1 : 0, masked: true }
    : { due: '—', credit: '—', bpm: '—', creditN: 0, masked: true };
}

function summaryHTML(count, t) {
  const cls = t.masked ? ' masked' : '';
  return `
    <div><dt>Units shown</dt><dd>${count}</dd></div>
    <div><dt>Member outstanding (₹)</dt><dd class="due${cls}">${t.due}</dd></div>
    <div><dt>Credit balances (₹)</dt><dd class="credit${cls}">${t.credit}</dd></div>
    <div><dt>Builder pending maintenance (₹)</dt><dd class="${cls}">${t.bpm}</dd></div>`;
}

function renderDues() {
  const data = masked;
  const q = normalise(state.q.trim());
  const match = (u) => !q || normalise(nameOf(u)).includes(q) || normalise(u.unit).includes(q);
  const withNames = showNames();
  const search = $('#dues-search');
  if (search) { search.dataset.hint ??= search.placeholder; search.placeholder = withNames ? search.dataset.hint : search.dataset.hint.replace(/name or /i, ''); }
  const blocks = data.blocks.filter((b) => state.block === 'all' || b.id === state.block);
  const shown = [];
  let html = '';
  for (const b of blocks) {
    const rows = data.units.filter((u) => u.block === b.id && match(u));
    if (!rows.length) continue;
    shown.push(...rows);
    const t = totalsFor(rows, b.id);
    html += `
      <section class="block-section" aria-labelledby="blk-${b.id}">
        <h2 id="blk-${b.id}">${esc(b.name)} <small>${rows.length} unit${rows.length > 1 ? 's' : ''}</small></h2>
        <div class="table-scroll">
          <table>
            <thead><tr>
              <th scope="col">Unit</th>${withNames ? '<th scope="col">Member / owner</th>' : ''}<th scope="col">Premises</th>
              <th scope="col" class="num">Member outstanding (₹) ${eyeBtn()}</th><th scope="col" class="num">BPM (₹)</th>
            </tr></thead>
            <tbody>
              ${rows.map((u) => `
                <tr>
                  <td class="unit">${esc(u.unit)}</td>
                  ${withNames ? `<td>${nameOf(u) ? esc(nameOf(u)) : '<span class="muted">—</span>'}${u.verify ? '<span class="flag">Under verification</span>' : ''}</td>` : ''}
                  <td class="type">${esc(u.type)}${!withNames && u.verify ? '<span class="flag">Under verification</span>' : ''}</td>
                  <td class="num">${ownerHTML(u)}</td>
                  <td class="num">${bpmHTML(u)}</td>
                </tr>`).join('')}
            </tbody>
            <tfoot><tr>
              <td colspan="${withNames ? 3 : 2}">Total, ${esc(b.name)}</td>
              <td class="num${t.masked ? ' masked' : ''}">${t.due}</td>
              <td class="num${t.masked ? ' masked' : ''}">${t.bpm}</td>
            </tr></tfoot>
          </table>
        </div>
      </section>`;
  }
  $('#dues-tables').innerHTML = html || '<p class="empty">No unit matches that search. Try a flat number like “1101”, “Yucca 1101” or part of a name.</p>';
  $('#dues-summary').innerHTML = summaryHTML(shown.length, totalsFor(shown, state.block === 'all' ? null : state.block));
  $('#amounts-toggle').innerHTML = `${EYE} ${state.revealed ? 'Hide amounts' : 'Show amounts'}`;
  $('#amounts-note').innerHTML = !state.revealed ? 'Amounts are hidden. Members can sign in to see them.'
    : full?.ownOnly ? `Showing the amount of your own unit${full.units.length > 1 ? 's' : ''} (${esc(full.units.map((x) => x.unit).join(', '))}). Other units’ amounts are shown only to members the committee allows${applicationsShown ? ': apply under <a href="#member">Society accounts</a> on your member page' : ''}.`
    : 'Amounts shown because you are signed in and allowed to see all units.';
}

function renderHomeBlocks() {
  $('#block-list').innerHTML = masked.blocks.map((b) => {
    const units = masked.units.filter((u) => u.block === b.id);
    const t = totalsFor(units, b.id);
    return `<li><a href="#dues" data-goto-block="${b.id}">
      <span class="bname">${esc(b.name)}</span>
      <span class="bcount">${units.length} units</span>
      <span class="bdue${t.masked ? ' masked' : ''}">₹ ${t.due}<small>outstanding</small></span>
    </a></li>`;
  }).join('');
}

/** 3.18: a member who may not see other units still sees their own unit's amount (their own unit record). */
async function ownUnitOnly(fb, user) {
  const { F, db } = fb;
  const p = await F.getDoc(F.doc(db, 'users', user.uid)).catch(() => null);
  const prof = p?.exists() ? p.data() : null;
  if (!prof || prof.status !== 'approved' || prof.removed || (prof.access || 'full') !== 'full') return null;
  // 4.10.0: one Gmail may hold several units (moreUnits)
  const ids = [...new Set([prof.unit, ...(prof.moreUnits || [])].filter(Boolean))];
  const rows = (await Promise.all(ids.map((id) => F.getDoc(F.doc(db, 'units', id)).catch(() => null)))).map((u, i) => {
    if (!u?.exists()) return null;
    const d = u.data(), row = masked?.units.find((x) => x.id === ids[i]);
    return { id: ids[i], unit: d.unit || row?.unit || ids[i], name: d.name || '', owner: d.balance ?? null, bpm: d.bpm ?? null };
  }).filter(Boolean);
  return rows.length ? { ownOnly: true, units: rows } : null;
}

let watching = false;
/** After the eye sends someone to log in, show the amounts as soon as an approved member is signed in. */
function watchForLogin() {
  if (watching) return;
  watching = true;
  initFirebase().then((fb) => fb && fb.A.onAuthStateChanged(fb.auth, (u) => {
    if (!u || !sessionStorage.getItem('revealAfterLogin')) return;
    fb.F.getDoc(fb.F.doc(fb.db, 'private', 'dues')).then((snap) => (snap.exists() ? snap.data() : null))
      .catch(() => ownUnitOnly(fb, u))
      .then(async (data) => {
        if (!data) return;   // not approved yet: stay on the member page, which explains the status
        sessionStorage.removeItem('revealAfterLogin');
        full = data; state.revealed = true;
        await loadNames(fb, data);
        if (masked) { renderDues(); renderHomeBlocks(); }
        if (location.hash === '#member') location.hash = '#dues';
      }).catch(() => {});
  }));
}

/** Shows real amounts to signed-in approved members; anyone else is sent to the login page. */
async function toggleAmounts() {
  if (state.revealed) { state.revealed = false; renderDues(); renderHomeBlocks(); return; }
  const fb = await initFirebase();
  const toLogin = (msg) => {
    sessionStorage.setItem('revealAfterLogin', '1');
    const note = $('#member-note');
    if (note) { note.textContent = msg; note.hidden = false; }
    watchForLogin();
    location.hash = '#member';
  };
  if (!fb) return toLogin('Member login isn’t switched on yet.');
  const user = await currentUser(fb);
  if (!user) return toLogin('Sign in or register to see the maintenance amounts.');
  try {
    const snap = await fb.F.getDoc(fb.F.doc(fb.db, 'private', 'dues')).catch(() => null);
    full = snap?.exists() ? snap.data() : await ownUnitOnly(fb, user);
    if (!full) throw new Error('not ready');
    await loadNames(fb, full);
    state.revealed = true;
    sessionStorage.removeItem('revealAfterLogin');
    renderDues(); renderHomeBlocks();
  } catch {
    toLogin('Amounts are shown to approved members whose access includes the unit account, once their email is confirmed.');
  }
}
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-reveal], #amounts-toggle')) { e.preventDefault(); toggleAmounts(); }
});

/** Public (masked) balances from the database; falls back to data/dues.json (which has no amounts). */
async function loadLiveDues() {
  const fallback = await getDues();
  try {
    const fb = await initFirebase();
    if (!fb) return { data: fallback, live: false };
    const snap = await fb.F.getDoc(fb.F.doc(fb.db, 'public', 'dues'));
    if (!snap.exists() || !snap.data().units?.length) return { data: fallback, live: false };
    const d = snap.data();
    return { data: { ...d, blocks: d.blocks?.length ? d.blocks : fallback.blocks }, live: true };
  } catch (err) {
    console.warn('Live dues unavailable, showing saved statement', err);
    return { data: fallback, live: false };
  }
}

async function loadSiteContent() {
  try {
    const fb = await initFirebase();
    if (fb) {
      const snap = await fb.F.getDoc(fb.F.doc(fb.db, 'public', 'site'));
      if (snap.exists()) return { ...DEFAULT_SITE, ...snap.data() };
    }
  } catch (err) { console.warn('Site content unavailable', err); }
  return { ...DEFAULT_SITE, notices: await getNotices().catch(() => []) };
}

loadLiveDues().then(({ data, live }) => {
  masked = toMasked(data);
  $('#dues-lede').textContent = live
    ? `Balances as on ${fmtDate(data.asOn)}, updated whenever the Society records a bill or a payment. No interest has been added unless shown on your bill.`
    : 'Balances from the Society’s accounts. No interest has been added.';
  renderFilter(masked);
  renderDues();
  renderHomeBlocks();

  $('#block-filter').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-block]');
    if (!btn) return;
    state.block = btn.dataset.block;
    $$('#block-filter button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    renderDues();
  });
  $('#dues-search').addEventListener('input', (e) => { state.q = e.target.value; renderDues(); });
  $('#block-list').addEventListener('click', (e) => {
    const a = e.target.closest('[data-goto-block]');
    if (!a) return;
    state.block = a.dataset.gotoBlock;
    renderFilter(masked);
    renderDues();
  });

  // Came back from login after pressing the eye: show the amounts once signed in.
  if (sessionStorage.getItem('revealAfterLogin')) watchForLogin();
}).catch((err) => {
  console.error(err);
  $('#dues-lede').textContent = 'The dues statement could not be loaded. Refresh the page to try again.';
});

/* ---------- Notices, committee, contact ---------- */

/* A paragraph of a notice as typed in Accounts → Website: lines starting with •, - or * become a bulleted list,
   lines starting with 1. 2. … a numbered list, other lines keep their line breaks (e.g. bank details). */
const BULLET = /^\s*[•\-*–]\s+/, NUMBERED = /^\s*(\d+)[.)]\s+/;
function noticeBlock(par) {
  const lines = String(par).split('\n').map((l) => l.trim()).filter(Boolean);
  let html = '', kind = null, items = [], start = 1;
  const flush = () => {
    if (!items.length) return;
    if (kind === 'ul') html += `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
    else if (kind === 'ol') html += `<ol${start !== 1 ? ` start="${start}"` : ''}>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`;
    else html += `<p>${items.map(esc).join('<br>')}</p>`;
    items = [];
  };
  lines.forEach((l) => {
    const k = BULLET.test(l) ? 'ul' : NUMBERED.test(l) ? 'ol' : 'p';
    if (k !== kind) { flush(); kind = k; if (k === 'ol') start = Number(NUMBERED.exec(l)[1]) || 1; }
    items.push(k === 'ul' ? l.replace(BULLET, '') : k === 'ol' ? l.replace(NUMBERED, '') : l);
  });
  flush();
  return html;
}

/* Calendar beside the notices: days with a notice are highlighted; choosing one scrolls to it. */
const CAL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function initNoticeCalendar(list) {
  const byDate = {};
  list.forEach((n) => (byDate[n.date] ??= []).push(n));
  const now = new Date(Date.now() + 5.5 * 3600000).toISOString();   // India time
  const today = now.slice(0, 10), thisMonth = now.slice(0, 7);
  let month = thisMonth;
  const shift = (ym, d) => { const [y, m] = ym.split('-').map(Number), t = y * 12 + (m - 1) + d; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };

  const render = () => {
    const [y, m] = month.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    $('#cal-title').textContent = `${CAL_MONTHS[m - 1]} ${y}`;
    let cells = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => `<span class="cal-dow" aria-hidden="true">${d}</span>`).join('');
    cells += '<span class="cal-day other" aria-hidden="true"></span>'.repeat(first);
    for (let d = 1; d <= days; d++) {
      const iso = `${month}-${String(d).padStart(2, '0')}`, ns = byDate[iso] || [], cls = `cal-day${iso === today ? ' today' : ''}`;
      cells += ns.length
        ? `<button type="button" class="${cls} has" data-date="${iso}"${ns.length > 1 ? ` data-count="${ns.length}"` : ''}
            aria-label="${d} ${CAL_MONTHS[m - 1]} ${y}: ${ns.length} notice${ns.length > 1 ? 's' : ''}, ${esc(ns.map((n) => n.title).join('; '))}" title="${esc(ns.map((n) => n.title).join('\n'))}">${d}</button>`
        : `<span class="${cls}"${iso === today ? ' aria-label="Today"' : ''}>${d}</span>`;
    }
    $('#cal-grid').innerHTML = cells;
    const inMonth = list.filter((n) => n.date.startsWith(month)).sort((a, b) => a.date.localeCompare(b.date));
    $('#cal-sub').textContent = inMonth.length ? `Notices in ${CAL_MONTHS[m - 1]} ${y}` : `No notices in ${CAL_MONTHS[m - 1]} ${y}`;
    $('#cal-list').innerHTML = inMonth.map((n) => `<li><time datetime="${esc(n.date)}">${fmtDate(n.date)}</time><a href="#notices" data-notice="${esc(n.id)}">${esc(n.title)}</a></li>`).join('');
    // Nothing this month: point to the nearest month that has notices.
    if (!inMonth.length && list.length) {
      const earlier = list.find((n) => n.date < `${month}-01`), later = [...list].reverse().find((n) => n.date > `${month}-31`);
      const go = later || earlier;
      if (go) $('#cal-list').innerHTML = `<li><a href="#notices" data-goto-month="${go.date.slice(0, 7)}">${later ? 'Next' : 'Latest'} notice: ${esc(CAL_MONTHS[Number(go.date.slice(5, 7)) - 1])} ${go.date.slice(0, 4)}</a></li>`;
    }
    $('#cal-today').hidden = month === thisMonth;
  };

  const show = (id) => {
    const el = document.getElementById(`notice-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    el.focus({ preventScroll: true });
  };

  $('#cal-prev').addEventListener('click', () => { month = shift(month, -1); render(); });
  $('#cal-next').addEventListener('click', () => { month = shift(month, 1); render(); });
  $('#cal-today').addEventListener('click', () => { month = thisMonth; render(); });
  $('#cal-grid').addEventListener('click', (e) => { const b = e.target.closest('[data-date]'); if (b) show(byDate[b.dataset.date][0].id); });
  $('#cal-list').addEventListener('click', (e) => {
    const a = e.target.closest('[data-notice], [data-goto-month]');
    if (!a) return;
    e.preventDefault();
    if (a.dataset.gotoMonth) { month = a.dataset.gotoMonth; render(); } else show(a.dataset.notice);
  });
  render();
}
loadSiteContent().then((site) => {
  checkSitePause(site.society);   // 3.28: the website paused by the committee
  applySiteLook(site, 'public');   // 4.0: site colour and message banner
  // 4.0.1: a banner for signed-in people only appears (and goes) with the sign-in
  if (site.banner?.on && site.banner.audience === 'signedIn') {
    initFirebase().then((fb) => fb && fb.A.onAuthStateChanged(fb.auth, (u) => applyBanner(site.banner, 'public', Boolean(u)))).catch(() => {});
  }
  committeeShown = site.show?.committee === true;
  applicationsShown = site.show?.applications === true;   // 4.2.2
  $('#nav-committee').hidden = !committeeShown;
  if (committeeShown && location.hash === '#committee') showTab();
  const list = [...(site.notices || [])].sort((a, b) => b.date.localeCompare(a.date));
  $('#notice-list').innerHTML = list.map((n) => `
    <article class="notice" id="notice-${esc(n.id)}" tabindex="-1">
      <time datetime="${esc(n.date)}">${fmtDate(n.date)}</time>
      <h2>${esc(n.title)}</h2>
      ${(n.body || []).map(noticeBlock).join('')}
      ${n.attachments?.length ? `<ul class="notice-files">${n.attachments.map((a) => `<li><button class="btn btn-small" type="button" data-notice-file="${esc(n.id)}|${esc(a.id)}">📎 ${esc(a.name)} <span class="muted">(${a.mime === 'application/pdf' ? 'PDF' : 'image'}, ${attSize(a.bytes)})</span></button></li>`).join('')}</ul>` : ''}
    </article>`).join('') || '<p class="empty">No notices yet.</p>';
  // 4.0: open an attachment (anyone may: notices are public).
  $('#notice-list').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-notice-file]');
    if (!b) return;
    const [nid, aid] = b.dataset.noticeFile.split('|');
    const att = list.find((x) => x.id === nid)?.attachments?.find((x) => x.id === aid);
    if (!att) return;
    const win = window.open('', '_blank');   // opened now, while the click counts, so it isn't blocked
    const label = b.innerHTML;
    b.disabled = true; b.textContent = 'Opening…';
    try {
      const fb = await initFirebase();
      if (!fb) throw new Error('The attachment can’t be opened right now.');
      const url = URL.createObjectURL(await noticeFileBlob(fb, att));
      if (win) win.location.href = url;
      else { const a = document.createElement('a'); a.href = url; a.download = att.name; a.click(); }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) { if (win) win.close(); alert(err?.message || String(err)); }
    finally { b.disabled = false; b.innerHTML = label; }
  });
  initNoticeCalendar(list);

  const n = list[0];
  $('#latest-notice').innerHTML = n ? `
    <time datetime="${esc(n.date)}">${fmtDate(n.date)}</time>
    <h3>${esc(n.title)}</h3>
    <p>${esc(n.summary)}</p>
    <a href="#notices">Read the notice</a>` : '<p class="muted">No notices yet.</p>';

  $('#committee-list').innerHTML = (site.committee || []).map((c) => `<li><span class="role">${esc(c.role)}</span>
    <span class="who">${c.name ? esc(c.name) : '<span class="muted">To be added</span>'}${c.unit && !String(c.name || '').includes(`(${c.unit})`) ? ` <span class="muted">(${esc(c.unit)})</span>` : ''}${c.phone ? ` <a href="tel:${esc(c.phone.replace(/\s/g, ''))}">${esc(c.phone)}</a>` : ''}</span></li>`).join('');

  const s = site.society || DEFAULT_SITE.society, b = site.bank || DEFAULT_SITE.bank;
  $('#contact-facts').innerHTML = `
    <div><dt>Society office</dt><dd>${esc(s.address)}</dd></div>
    <div><dt>Email</dt><dd><a href="mailto:${esc(s.email)}">${esc(s.email)}</a></dd></div>
    ${s.contactNo ? `<div><dt>Phone</dt><dd><a href="tel:${esc(s.contactNo.replace(/\s/g, ''))}">${esc(s.contactNo)}</a></dd></div>` : ''}
    ${site.contact?.hours ? `<div><dt>Office hours</dt><dd>${esc(site.contact.hours)}</dd></div>` : ''}
    <div><dt>Pay by NEFT</dt><dd>${esc(b.accountName)}<br>A/c ${esc(b.accountNo)}, IFSC ${esc(b.ifsc)}<br>${esc(b.name)}</dd></div>`;
}).catch(() => {
  $('#latest-notice').innerHTML = '<p class="muted">Notices could not be loaded.</p>';
});
