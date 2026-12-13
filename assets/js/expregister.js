// 4.1.0: the Society's expenses register: every expense from 2011-12 to date, year → month → day, with the way it
// was paid and whether its voucher is with the Society. Shared by the accounts page (Expenses → Year / month / day)
// and the member page (members given the Society's accounts). Pure rendering: the pages load the rows and open files.
import { esc } from './data.js';

export const MODES = {
  cash: 'Cash', cheque: 'Cheque', bank: 'Bank transfer / NEFT', upi: 'UPI', card: 'Card',
  adjusted: 'In lieu: adjusted against dues', behalf: 'In lieu: paid on the Society’s behalf',
  contraToBank: 'Contra: cash deposited in the bank', contraToCash: 'Contra: cash withdrawn from the bank'
};
/** Columns of the register: cash, cheque / bank (cheque, transfer, UPI, card), in lieu (adjusted, paid on behalf). */
export const GROUPS = { cash: 'Cash', bank: 'Cheque / bank', inlieu: 'In lieu', contra: 'Contra' };
export const modeGroup = (m) => (/^contra/.test(m || '') ? 'contra' : m === 'cash' ? 'cash' : ['adjusted', 'behalf'].includes(m) ? 'inlieu' : 'bank');
export const isContra = (e) => /^contra/.test(e.payMode || '');

export const VOUCHERS = { scanned: 'Scanned', physical: 'With the Society, not scanned', missing: 'Missing: to collect', none: 'No voucher' };
/** Whether the voucher is kept: as recorded, else scanned when files are attached. */
export const voucherState = (e) => e.voucherState || ((e.files || []).length ? 'scanned' : 'physical');

const rs = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const money = (n) => `₹ ${rs.format(Math.round((Number(n) || 0) * 100) / 100)}`;
const amt = (n) => (n ? rs.format(Math.round(n * 100) / 100) : '');
export const fyOf = (date) => { const y = +date.slice(0, 4), m = +date.slice(5, 7), s = m >= 4 ? y : y - 1; return `${s}-${String((s + 1) % 100).padStart(2, '0')}`; };
const dd = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
const monthName = (ym) => new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const dayName = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
const fyMonths = (fy) => { const s = +fy.slice(0, 4); return [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3].map((m) => `${m >= 4 ? s : s + 1}-${String(m).padStart(2, '0')}`); };

/** Totals of a set of rows: expenses (contra apart) by way of payment, contra both ways, vouchers missing. */
export function totals(rows) {
  const t = { n: 0, total: 0, cash: 0, bank: 0, inlieu: 0, toBank: 0, toCash: 0, missing: 0, missingAmt: 0 };
  for (const e of rows) {
    const a = Number(e.amount) || 0;
    if (e.payMode === 'contraToBank') t.toBank += a;
    else if (e.payMode === 'contraToCash') t.toCash += a;
    else { t.n++; t.total += a; t[modeGroup(e.payMode)] += a; }
    if (voucherState(e) === 'missing') { t.missing++; t.missingAmt += a; }
  }
  return t;
}

/** The rows the register counts: approved expenses (and contra), filtered. */
export function filterRows(rows, f = {}) {
  const q = (f.q || '').trim().toLowerCase();
  return rows.filter((e) => e.status === 'approved'
    && (!f.head || e.category === f.head)
    && (!f.mode || modeGroup(e.payMode) === f.mode)
    && (!f.voucher || voucherState(e) === f.voucher)
    && (!f.source || (f.source === 'cashbook' ? e.source === 'cashbook' : e.source !== 'cashbook'))
    && (!q || [e.payee, e.category, e.description, e.voucherNo, e.payRef, e.cashBookRef, e.voucherWith, e.behalfName, String(e.amount)].some((v) => String(v || '').toLowerCase().includes(q))));
}

const head = (cols) => `<thead><tr>${cols.map(([t, c]) => `<th${c ? ` class="${c}"` : ''}>${t}</th>`).join('')}</tr></thead>`;
const SUMCOLS = [['Expenses', 'num'], ['Cash', 'num'], ['Cheque / bank', 'num'], ['In lieu', 'num'], ['Total (₹)', 'num'], ['Cash → bank', 'num'], ['Bank → cash', 'num'], ['Vouchers missing', 'num']];
const sumCells = (t) => `<td class="num">${t.n || ''}</td><td class="num">${amt(t.cash)}</td><td class="num">${amt(t.bank)}</td><td class="num">${amt(t.inlieu)}</td>
  <td class="num"><strong>${amt(t.total)}</strong></td><td class="num">${amt(t.toBank)}</td><td class="num">${amt(t.toCash)}</td>
  <td class="num">${t.missing ? `<span class="warn">${t.missing}</span>` : ''}</td>`;
const sumTable = (first, rows, all) => `<div class="table-scroll"><table class="reg-table">${head([[first], ...SUMCOLS])}<tbody>${rows.join('') || `<tr><td colspan="9" class="empty">No expenses for this choice.</td></tr>`}</tbody>
  ${rows.length ? `<tfoot><tr><th>Total</th>${sumCells(all)}</tr></tfoot>` : ''}</table></div>`;

/** Every financial year from the first one with an expense (or `from`) to the current one. */
export function fyRange(rows, from = '2011-12', today = new Date().toISOString().slice(0, 10)) {
  const first = rows.reduce((m, e) => (e.date && e.date < m ? e.date : m), today);
  const start = Math.min(+from.slice(0, 4), +fyOf(first).slice(0, 4)), end = +fyOf(today).slice(0, 4);
  const out = [];
  for (let y = end; y >= start; y--) out.push(`${y}-${String((y + 1) % 100).padStart(2, '0')}`);
  return out;
}

/** One expense line. canOpen: show a button to open its voucher files. */
export function entryRow(e, canOpen = true) {
  const v = voucherState(e), files = (e.files || []).length;
  const how = `${esc(MODES[e.payMode] || e.payMode || '')}${e.payRef ? ` · ${esc(e.payRef)}` : ''}${e.behalfName ? ` · ${esc(e.behalfName)}` : ''}${e.adjustedUnit ? ` · ${esc(e.adjustedUnit)}` : ''}`;
  return `<tr${isContra(e) ? ' class="reg-contra"' : ''}><td>${dd(e.date)}</td><td>${esc(e.voucherNo || '')}${e.source === 'cashbook' ? '<span class="sub">cash book</span>' : ''}</td>
    <td>${esc(e.category || '')}</td><td>${esc(e.payee || '')}${e.description ? `<span class="sub">${esc(e.description)}</span>` : ''}</td>
    <td>${how}</td><td class="num">${amt(e.amount)}</td>
    <td><span class="reg-v reg-v-${v}">${esc(VOUCHERS[v])}</span>${v === 'missing' && e.voucherWith ? `<span class="sub">with ${esc(e.voucherWith)}</span>` : ''}${e.cashBookRef ? `<span class="sub">${esc(e.cashBookRef)}</span>` : ''}</td>
    <td>${canOpen && (files || canOpen !== 'files') ? `<button class="btn btn-small" type="button" data-reg-open="${esc(e.id)}">${files ? `Voucher (${files})` : 'Open'}</button>` : ''}</td></tr>`;
}
export const ENTRY_HEAD = head([['Date'], ['Voucher'], ['Head'], ['Paid to / what for'], ['How paid'], ['Amount (₹)', 'num'], ['Voucher'], ['']]);

/**
 * The register at one level. state: { fy, month, day } (each narrows the one before). Returns HTML with
 * [data-reg-go] buttons to move between levels ("all", "fy:2015-16", "month:2015-07", "day:2015-07-14").
 */
export function registerHTML(all, state = {}, opts = {}) {
  const rows = all;
  const crumbs = [`<button class="link-btn" type="button" data-reg-go="all">All years</button>`];
  let body = '';
  if (!state.fy) {
    const years = fyRange(rows, opts.from, opts.today).map((fy) => {
      const t = totals(rows.filter((e) => e.date && fyOf(e.date) === fy));
      return `<tr><td><button class="link-btn" type="button" data-reg-go="fy:${fy}">FY ${fy}</button></td>${sumCells(t)}</tr>`;
    });
    body = `<h3>Year by year</h3>${sumTable('Financial year', years, totals(rows))}`;
  } else {
    const inFy = rows.filter((e) => e.date && fyOf(e.date) === state.fy);
    crumbs.push(`<button class="link-btn" type="button" data-reg-go="fy:${state.fy}">FY ${state.fy}</button>`);
    if (!state.month) {
      const months = fyMonths(state.fy).map((m) => {
        const t = totals(inFy.filter((e) => e.date.slice(0, 7) === m));
        return `<tr><td>${t.n || t.toBank || t.toCash ? `<button class="link-btn" type="button" data-reg-go="month:${m}">${esc(monthName(m))}</button>` : esc(monthName(m))}</td>${sumCells(t)}</tr>`;
      });
      body = `<h3>FY ${state.fy} month by month</h3>${sumTable('Month', months, totals(inFy))}${headsHTML(inFy)}`;
    } else {
      const inMonth = inFy.filter((e) => e.date.slice(0, 7) === state.month);
      crumbs.push(`<button class="link-btn" type="button" data-reg-go="month:${state.month}">${esc(monthName(state.month))}</button>`);
      if (!state.day) {
        const days = [...new Set(inMonth.map((e) => e.date))].sort().map((d) => {
          const t = totals(inMonth.filter((e) => e.date === d));
          return `<tr><td><button class="link-btn" type="button" data-reg-go="day:${d}">${esc(dayName(d))}</button></td>${sumCells(t)}</tr>`;
        });
        body = `<h3>${esc(monthName(state.month))} day by day</h3>${sumTable('Day', days, totals(inMonth))}${headsHTML(inMonth)}
          <h3>Every entry in ${esc(monthName(state.month))}</h3>${entriesHTML(inMonth, opts)}`;
      } else {
        const inDay = inMonth.filter((e) => e.date === state.day);
        crumbs.push(`<strong>${esc(dayName(state.day))}</strong>`);
        const t = totals(inDay);
        body = `<h3>${esc(dayName(state.day))}: ${money(t.total)}${t.toBank || t.toCash ? ` (contra apart)` : ''}</h3>${entriesHTML(inDay, opts)}`;
      }
    }
  }
  return `<nav class="reg-crumbs" aria-label="Register level">${crumbs.join(' › ')}</nav>${body}`;
}

function headsHTML(rows) {
  const by = {};
  rows.filter((e) => !isContra(e)).forEach((e) => { by[e.category || 'Other'] = (by[e.category || 'Other'] || 0) + (Number(e.amount) || 0); });
  const list = Object.entries(by).sort((a, b) => b[1] - a[1]);
  if (!list.length) return '';
  const total = list.reduce((s, [, v]) => s + v, 0);
  return `<details class="glossary mt-sm"><summary>By head</summary><div class="table-scroll"><table><thead><tr><th>Head</th><th class="num">Amount (₹)</th><th class="num">Share</th></tr></thead><tbody>
    ${list.map(([h, v]) => `<tr><td>${esc(h)}</td><td class="num">${amt(v)}</td><td class="num">${Math.round((v / total) * 1000) / 10}%</td></tr>`).join('')}</tbody></table></div></details>`;
}

function entriesHTML(rows, opts) {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date) || String(a.voucherNo || '').localeCompare(String(b.voucherNo || ''), 'en', { numeric: true }));
  return `<div class="table-scroll"><table class="reg-entries">${ENTRY_HEAD}<tbody>${sorted.map((e) => entryRow(e, opts.canOpen !== false)).join('') || '<tr><td colspan="8" class="empty">None.</td></tr>'}</tbody></table></div>`;
}

/** The register as CSV rows (every entry of the rows given). */
export function registerCsv(rows) {
  const out = [['Date', 'Financial year', 'Voucher no.', 'Head', 'Paid to', 'What for', 'How paid', 'Cheque / reference', 'In lieu: person / unit', 'Amount', 'Voucher', 'Voucher with', 'Cash book', 'Source', 'Voucher files', 'Checked by', 'Checked on']];
  [...rows].sort((a, b) => a.date.localeCompare(b.date)).forEach((e) => out.push([e.date, fyOf(e.date), e.voucherNo || '', e.category || '', e.payee || '', e.description || '',
    MODES[e.payMode] || e.payMode || '', e.payRef || '', e.behalfName || e.adjustedUnit || '', e.amount, VOUCHERS[voucherState(e)], e.voucherWith || '', e.cashBookRef || '',
    e.source === 'cashbook' ? 'Cash book' : 'Website', (e.files || []).length, e.voucherCheckedByName || '', e.voucherCheckedAt ? tsDay(e.voucherCheckedAt) : '']));
  return out.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

/* ---------- 4.2.1: every voucher, year by year, as a checklist ---------- */

const tsDay = (v) => { const d = v?.toDate ? v.toDate() : v instanceof Date ? v : v ? new Date(v) : null; return d && !isNaN(d) ? d.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''; };
function yearCounts(es) {
  const c = { n: es.length, amount: 0, scanned: 0, physical: 0, missing: 0, none: 0, checked: 0 };
  es.forEach((e) => { c.amount += isContra(e) ? 0 : Number(e.amount) || 0; c[voucherState(e)]++; if (e.voucherCheckedAt) c.checked++; });
  return c;
}
/**
 * Every approved expense's voucher, by financial year (oldest first), each line with a box ticked once checked against
 * the paper. years: the financial years to show (every one from 2011-12, so a year with nothing recorded shows too).
 * canCheck: buttons to mark checked. Totals per year: scanned, with the Society, missing, not needed, checked.
 */
export function checklistHTML(rows, years, { canCheck = false } = {}) {
  const list = rows.filter((e) => e.status === 'approved');
  const byFy = {};
  list.forEach((e) => (byFy[fyOf(e.date)] ??= []).push(e));
  const ordered = [...years].sort();
  const all = yearCounts(list.filter((e) => ordered.includes(fyOf(e.date))));
  const cell = (n, cls = '') => `<td class="num${cls}">${n || ''}</td>`;
  const summary = ordered.length > 1 ? `<div class="table-scroll"><table class="reg-table"><thead><tr><th>Financial year</th><th class="num">Expenses</th><th class="num">Amount (₹)</th>
    <th class="num">Scanned</th><th class="num">With the Society</th><th class="num">Missing</th><th class="num">Not needed</th><th class="num">Checked</th></tr></thead><tbody>
    ${ordered.map((fy) => { const c = yearCounts(byFy[fy] || []); return `<tr><td><a href="#vc-fy-${fy}">FY ${fy}</a></td>${c.n ? `${cell(c.n)}<td class="num">${amt(c.amount)}</td>${cell(c.scanned)}${cell(c.physical)}${cell(c.missing, c.missing ? ' warn' : '')}${cell(c.none)}<td class="num">${c.checked} / ${c.n}</td>` : '<td colspan="7" class="muted">Nothing recorded yet</td>'}</tr>`; }).join('')}</tbody>
    <tfoot><tr><th>Total</th>${cell(all.n)}<td class="num">${amt(all.amount)}</td>${cell(all.scanned)}${cell(all.physical)}${cell(all.missing)}${cell(all.none)}<td class="num">${all.checked} / ${all.n}</td></tr></tfoot></table></div>` : '';
  const years$ = ordered.map((fy) => {
    const es = (byFy[fy] || []).sort((a, b) => a.date.localeCompare(b.date) || String(a.voucherNo || '').localeCompare(String(b.voucherNo || ''), 'en', { numeric: true }));
    const c = yearCounts(es);
    const head = `<h3 id="vc-fy-${fy}">FY ${fy}${c.n ? `: ${c.n} voucher${c.n === 1 ? '' : 's'}, ${money(c.amount)}` : ''}</h3>`;
    if (!es.length) return `<section class="vc-year">${head}<p class="muted">No expenses recorded for this year yet: type them in from the cash book, import them, or use <em>Prefill</em> on the Cash book tab.</p></section>`;
    return `<section class="vc-year">${head}<p class="muted small-note">Scanned ${c.scanned} · with the Society ${c.physical} · missing ${c.missing} · not needed ${c.none} · checked ${c.checked} of ${c.n}</p>
      <div class="table-scroll"><table class="reg-entries"><thead><tr><th class="vc-box" title="Checked against the paper">✓</th><th>Date</th><th>Voucher</th><th>Head</th><th>Paid to / what for</th><th class="num">Amount (₹)</th><th>Voucher</th><th>Checked</th><th></th></tr></thead><tbody>
      ${es.map((e) => { const v = voucherState(e), ok = Boolean(e.voucherCheckedAt); return `<tr${isContra(e) ? ' class="reg-contra"' : ''}><td class="vc-box">${ok ? '☑' : '☐'}</td><td>${dd(e.date)}</td>
        <td>${esc(e.voucherNo || '')}${e.source === 'cashbook' ? '<span class="sub">cash book</span>' : ''}</td><td>${esc(e.category || '')}</td>
        <td>${esc(e.payee || '')}${e.description ? `<span class="sub">${esc(e.description)}</span>` : ''}</td><td class="num">${amt(e.amount)}</td>
        <td><span class="reg-v reg-v-${v}">${esc(VOUCHERS[v])}</span>${v === 'missing' && e.voucherWith ? `<span class="sub">with ${esc(e.voucherWith)}</span>` : ''}</td>
        <td>${ok ? `${esc(e.voucherCheckedByName || '')}<span class="sub">${tsDay(e.voucherCheckedAt)}</span>` : ''}</td>
        <td><div class="row-actions">${canCheck ? `<button class="btn btn-small" type="button" data-vc-check="${esc(e.id)}">${ok ? 'Undo check' : 'Mark checked'}</button>` : ''}<button class="btn btn-small" type="button" data-reg-open="${esc(e.id)}">Open</button></div></td></tr>`; }).join('')}
      </tbody></table></div></section>`;
  }).join('');
  return summary + years$;
}

/** Missing vouchers (or ones not scanned yet), grouped by who holds them. */
export function vouchersHTML(rows, state = 'missing') {
  const list = rows.filter((e) => e.status === 'approved' && voucherState(e) === state).sort((a, b) => a.date.localeCompare(b.date));
  if (!list.length) return `<p class="ut-ok">${state === 'missing' ? 'No missing vouchers recorded.' : 'Every voucher with the Society is scanned.'}</p>`;
  const by = {};
  list.forEach((e) => { const k = (state === 'missing' && e.voucherWith) || (state === 'missing' ? 'Not known' : 'With the Society'); (by[k] = by[k] || []).push(e); });
  return Object.entries(by).map(([who, es]) => {
    const t = es.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const years = [...new Set(es.map((e) => fyOf(e.date)))];
    return `<section class="reg-vgroup"><h3>${esc(who)}: ${es.length} voucher${es.length === 1 ? '' : 's'}, ${money(t)}</h3>
      <p class="muted small-note">Financial year${years.length === 1 ? '' : 's'} ${years.join(', ')}</p>
      <div class="table-scroll"><table class="reg-entries">${ENTRY_HEAD}<tbody>${es.map((e) => entryRow(e)).join('')}</tbody></table></div></section>`;
  }).join('');
}
