// 4.8.0: Lift account. For each lift (e.g. the C wing lift): what its units were billed for it (the fixed yearly lift
// charge, and the lift repairs / AMC shared out in the bills) against everything spent on it: its electricity (MSEB
// bills), the AMC, repairs, parts, licence. Spent = the approved expenses for that lift (tagged, or picked out by the
// lift's words) plus the lift expenses recorded only in the Lift register (Lift tab). Year by year, or month by month;
// with every entry listed, so members can see it, and with the audited figures of the old years.
import { esc } from './data.js';
import { PROFILE } from './defaults.js';
import { LIFT_GROUPS, LIFT_ALL, LIFT_KINDS, liftsOf, liftLabel, liftGroupFor } from './billing-core.js';
import { fyOf, fyRange, isContra } from './expregister.js';
import { auditNow } from './audit.js';
import { askApproval } from './help.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const rs = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const amt = (n) => (n ? rs.format(Math.round(n)) : '');
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
const fyMonths = (fy) => { const s = +fy.slice(0, 4); return [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3].map((m) => `${m >= 4 ? s : s + 1}-${String(m).padStart(2, '0')}`); };
const monthName = (ym) => new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });

/** The kinds of lift spending, in the order shown (Electricity is the lift's own MSEB meter). */
export const KINDS = ['Electricity', ...LIFT_KINDS.filter((k) => k !== 'Electricity')];

/** Words that pick a lift's expenses out of the register when they are not tagged (the committee can change them). */
export function defaultWords() {
  const own = PROFILE.liftWords || {};
  return Object.fromEntries(Object.entries(LIFT_GROUPS).map(([g, name]) => [g, own[g] || `${name}, ${name.replace(' ', '-')}`]));
}
const wordsList = (s) => String(s || '').split(/[,;\n]+/).map((w) => w.trim().toLowerCase()).filter(Boolean);
const digits = (s) => String(s || '').replace(/\D+/g, '');
/** A word found in a text; a consumer number (8+ digits) is found however it is spaced (1602 5040 5755). */
const has = (text, w) => text.includes(w) || (/^[\d\s-]{8,}$/.test(w) && digits(w).length >= 8 && digits(text).includes(digits(w)));
/** 4.8.2: the Society's MSEDCL meters: consumer no. → { name, lift }. */
export const METERS = PROFILE.electricityMeters || {};
/** The meter an expense names (by its consumer no.), if any. */
export function meterOf(e) {
  const d = digits(`${e.payee || ''} ${e.category || ''} ${e.description || ''} ${e.payRef || ''}`);
  return Object.keys(METERS).find((no) => d.includes(no)) || '';
}

/** What kind of lift spending an expense is, from its words (when not tagged). */
export function kindOf(text) {
  const t = String(text || '').toLowerCase();
  if (/mseb|msedcl|electric|light bill|energy|meter|consumer no/.test(t)) return 'Electricity';
  if (/\bamc\b|annual maint|maintenance contract|service contract/.test(t)) return 'AMC';
  if (/licen[cs]e|inspection|renewal|certificate/.test(t)) return 'Licence / inspection';
  if (/\bparts?\b|wear|rope|battery|motor|replac|pcb|door|bearing|gear/.test(t)) return 'Wear & tear / parts';
  if (/repair|breakdown|fault|servic/.test(t)) return 'Repair';
  return 'Other';
}

/**
 * Which lift an approved expense is for: its tag (liftTag.lift; 'none' = not a lift expense), else the first lift whose
 * words appear in it; '?' when it speaks of a lift but not which; '' when not a lift expense.
 */
export function liftOf(e, words) {
  const tag = e.liftTag?.lift;
  if (tag) return tag === 'none' ? '' : tag;
  // a bill of one of the Society's meters: that meter's lift, or none (common lights, water pump)
  const meter = meterOf(e);
  if (meter) return METERS[meter].lift || '';
  const text = `${e.payee || ''} ${e.category || ''} ${e.description || ''}`.toLowerCase();
  for (const [g, w] of Object.entries(words)) if (wordsList(w).some((x) => has(text, x))) return g;
  return /\blifts?\b|elevator/.test(text) ? '?' : '';
}

/**
 * Every amount spent on lift g: [{ date, amount, kind, what, source, ref, how, expenseId }]. An expense for all lifts
 * is divided among the lifts by the number of units each serves.
 */
export function spendingFor(g, { register = [], liftExp = [], units = [], words }) {
  const served = (l) => units.filter((u) => u.active !== false && liftGroupFor(u) === l).length;
  const share = (l) => {
    if (l === g) return 1;
    if (!liftsOf(l).includes(g) || l === g) return 0;
    const all = liftsOf(l).reduce((s, x) => s + served(x), 0);
    return all ? served(g) / all : 0;
  };
  const out = [];
  for (const e of register) {
    if (e.status !== 'approved' || !e.date || isContra(e)) continue;
    const l = liftOf(e, words);
    if (!l || l === '?') continue;
    const f = share(l);
    if (!f) continue;
    out.push({ date: e.date, amount: r2(e.amount * f), kind: e.liftTag?.kind || kindOf(`${e.category} ${e.description} ${e.payee}`),
      what: [e.payee, e.description || e.category].filter(Boolean).join(' · '), source: e.voucherNo ? `Voucher ${e.voucherNo}` : 'Expense',
      how: e.liftTag?.lift ? 'tagged' : 'words', expenseId: e.id, shared: f < 1 });
  }
  for (const x of liftExp) {
    if (x.expenseId || !x.date) continue;          // recorded in the expenses too: counted there
    const f = share(x.lift);
    if (!f) continue;
    out.push({ date: x.date, amount: r2(Number(x.amount) * f), kind: KINDS.includes(x.kind) ? x.kind : 'Other',
      what: [x.vendor, x.description].filter(Boolean).join(' · '), source: `Lift register${x.invoiceNo ? `, invoice ${x.invoiceNo}` : ''}`, how: 'register', shared: f < 1 });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** What lift g's units were billed for it: [{ date, month, code, amount }] (lift charge, lift repairs / AMC shared). */
export function billedFor(g, { bills = [], units = [] }) {
  const lift = new Map(units.map((u) => [u.id, liftGroupFor(u)]));
  const out = [];
  for (const b of bills) {
    if (lift.get(b.unitId) !== g) continue;
    for (const l of b.lines || []) if (['lift', 'liftRepairs'].includes(l.code) && Number(l.amount)) out.push({ date: b.billDate || `${b.month}-01`, month: b.month, code: l.code, amount: r2(l.amount) });
  }
  return out;
}

/** The lift lines of an audited year (all lifts together): income and expenditure items whose names speak of a lift. */
export function auditedLift(a) {
  const ie = a?.incomeExpenditure;
  if (!ie) return null;
  const items = (side) => (ie[side] || []).flatMap((x) => x.items || []).filter((i) => /\blift|elevator/i.test(i.name));
  const inc = items('income'), exp = items('expenditure');
  if (!inc.length && !exp.length) return null;
  return { income: r2(inc.reduce((s, i) => s + (Number(i.amount) || 0), 0)), expenditure: r2(exp.reduce((s, i) => s + (Number(i.amount) || 0), 0)),
    lines: [...inc.map((i) => `${i.name} ${rs.format(i.amount)}`), ...exp.map((i) => `${i.name} ${rs.format(i.amount)}`)] };
}

function tally(billed, spent, byYear) {
  const key = (d) => (byYear ? fyOf(d.length === 7 ? `${d}-01` : d) : d.slice(0, 7));
  const out = {};
  const row = (k) => (out[k] ??= { charge: 0, recovered: 0, kinds: Object.fromEntries(KINDS.map((k2) => [k2, 0])), spent: 0 });
  for (const b of billed) { const r = row(key(b.date)); if (b.code === 'lift') r.charge += b.amount; else r.recovered += b.amount; }
  for (const s of spent) { const r = row(key(s.date)); r.kinds[s.kind] = (r.kinds[s.kind] || 0) + s.amount; r.spent += s.amount; }
  return out;
}
const sum = (rows) => rows.filter(Boolean).reduce((t, r) => {
  t.charge += r.charge; t.recovered += r.recovered; t.spent += r.spent;
  for (const k of KINDS) t.kinds[k] += r.kinds[k] || 0;
  return t;
}, { charge: 0, recovered: 0, spent: 0, kinds: Object.fromEntries(KINDS.map((k) => [k, 0])) });

function head(first) {
  return `<thead><tr><th>${first}</th><th class="num">Lift charge billed</th><th class="num">Repairs / AMC shared in bills</th>
    ${KINDS.map((k) => `<th class="num">${esc(k === 'Electricity' ? 'Electricity (MSEB)' : k)}</th>`).join('')}<th class="num">Total spent</th><th class="num">Billed − spent</th></tr></thead>`;
}
function cells(r) {
  if (!r) return `<td colspan="${KINDS.length + 4}" class="muted">Nothing recorded</td>`;
  const net = r.charge + r.recovered - r.spent;
  return `<td class="num">${amt(r.charge)}</td><td class="num">${amt(r.recovered)}</td>${KINDS.map((k) => `<td class="num">${amt(r.kinds[k])}</td>`).join('')}
    <td class="num"><strong>${amt(r.spent)}</strong></td><td class="num ${net < 0 ? 'cr-neg' : ''}">${r.charge || r.recovered || r.spent ? `${net < 0 ? '−' : ''}${rs.format(Math.abs(Math.round(net)))}` : ''}</td>`;
}

/** The report for lift g: fy '' = year by year (with the audited years), else that year month by month. */
export function reportHTML(g, { billed, spent, units, audits = {}, fy, today }) {
  const n = units.filter((u) => u.active !== false && liftGroupFor(u) === g).length || 1;
  if (!fy) {
    const years = fyRange([...billed, ...spent], '2011-12', today);
    const t = tally(billed, spent, true);
    const tot = sum(years.map((y) => t[y]));
    return `<div class="table-scroll"><table class="reg-table cost-table">${head('Financial year')}<tbody>
      ${years.map((y) => { const a = auditedLift(audits[y]); return `${t[y] || !a ? `<tr><td><button class="link-btn" type="button" data-la-fy="${y}">FY ${y}</button></td>${cells(t[y])}</tr>` : ''}${a ? `<tr class="cost-audited"><td>FY ${y}<span class="sub">as audited, all lifts</span></td><td class="num" colspan="2">${amt(a.income)}<span class="sub">lift income</span></td><td colspan="${KINDS.length}" class="small-note">${esc(a.lines.join('; '))}</td><td class="num">${amt(a.expenditure)}</td><td class="num ${a.income - a.expenditure < 0 ? 'cr-neg' : ''}">${a.income - a.expenditure < 0 ? '−' : ''}${rs.format(Math.abs(Math.round(a.income - a.expenditure)))}</td></tr>` : ''}`; }).join('')}</tbody>
      <tfoot><tr><th>Total recorded here</th>${cells(tot)}</tr>
      <tr><th>Per unit, all years<span class="sub">${n} units</span></th><td class="num">${amt(tot.charge / n)}</td><td class="num">${amt(tot.recovered / n)}</td>${KINDS.map((k) => `<td class="num">${amt(tot.kinds[k] / n)}</td>`).join('')}<td class="num"><strong>${amt(tot.spent / n)}</strong></td><td class="num ${tot.charge + tot.recovered - tot.spent < 0 ? 'cr-neg' : ''}">${tot.charge + tot.recovered - tot.spent < 0 ? '−' : ''}${amt(Math.abs(tot.charge + tot.recovered - tot.spent) / n)}</td></tr></tfoot></table></div>
      ${tot.spent > tot.charge + tot.recovered ? `<p class="la-short"><strong>Spent more than billed, all years: ₹ ${rs.format(Math.round(tot.spent - tot.charge - tot.recovered))}</strong>, that is ₹ ${rs.format(Math.round((tot.spent - tot.charge - tot.recovered) / n))} for each of the ${n} units of the ${esc(liftLabel(g))}. Recovering it from them needs the General Body’s decision; it can then be shared out in their bills through Lift → Lift expenses.</p>` : ''}
      <p class="muted small-note">${esc(liftLabel(g))}: ${n} unit${n === 1 ? '' : 's'}. The audited lines are the old accounts’ lift items for all lifts together, as audited.</p>`;
  }
  const months = fyMonths(fy);
  const t = tally(billed, spent, false);
  const tot = sum(months.map((m) => t[m]));
  const perUnit = (v) => (v ? rs.format(Math.round(v / n)) : '');
  return `<div class="table-scroll"><table class="reg-table cost-table">${head('Month')}<tbody>
    ${months.map((m) => `<tr><td>${esc(monthName(m))}</td>${cells(t[m])}</tr>`).join('')}</tbody>
    <tfoot><tr><th>FY ${fy}</th>${cells(tot)}</tr>
    <tr><th>Per unit for the year<span class="sub">${n} units</span></th><td class="num">${perUnit(tot.charge)}</td><td class="num">${perUnit(tot.recovered)}</td>
      ${KINDS.map((k) => `<td class="num">${perUnit(tot.kinds[k])}</td>`).join('')}<td class="num"><strong>${perUnit(tot.spent)}</strong></td><td class="num">${perUnit(tot.charge + tot.recovered - tot.spent)}</td></tr></tfoot></table></div>`;
}

export function entriesHTML(spent, { canTag }) {
  if (!spent.length) return '<p class="muted">No lift spending recorded in this period.</p>';
  return `<div class="table-scroll"><table class="reg-table"><thead><tr><th>Date</th><th>Type</th><th>What</th><th>From</th><th class="num">Amount (₹)</th><th></th></tr></thead><tbody>
    ${spent.map((s) => `<tr><td>${dmy(s.date)}</td><td>${esc(s.kind)}</td><td>${esc(s.what)}${s.shared ? '<span class="sub">share of an expense for all lifts</span>' : ''}</td>
      <td>${esc(s.source)}<span class="sub">${s.how === 'tagged' ? 'tagged for this lift' : s.how === 'words' ? 'picked out by its words' : 'recovered from the members’ bills'}</span></td>
      <td class="num">${rs.format(Math.round(s.amount))}</td><td>${canTag && s.expenseId ? `<button class="btn btn-small" type="button" data-la-tag="${esc(s.expenseId)}">Tag</button>` : ''}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th colspan="4">Total</th><th class="num">${rs.format(Math.round(spent.reduce((t, s) => t + s.amount, 0)))}</th><th></th></tr></tfoot></table></div>`;
}

export function reportCsv(g, { billed, spent, fy, today, audits = {} }) {
  const byYear = !fy;
  const t = tally(billed, spent, byYear);
  const keys = byYear ? fyRange([...billed, ...spent], '2011-12', today).slice().reverse() : fyMonths(fy);
  const head1 = [byYear ? 'Financial year' : 'Month', 'Lift charge billed', 'Repairs / AMC shared in bills', ...KINDS, 'Total spent', 'Billed - spent'];
  const line = (k, r) => (r ? [k, r.charge, r.recovered, ...KINDS.map((x) => r.kinds[x]), r.spent, r.charge + r.recovered - r.spent] : [k]);
  const rows = keys.map((k) => line(k, t[k]));
  if (byYear) keys.forEach((k) => { const a = auditedLift(audits[k]); if (a) rows.push([`${k} as audited (all lifts)`, a.income, '', ...KINDS.map(() => ''), a.expenditure, a.income - a.expenditure]); });
  const ent = spent.filter((s) => !fy || fyOf(s.date) === fy).map((s) => [s.date, s.kind, s.what, s.source, s.amount]);
  const all = [[`${liftLabel(g)}: lift account`], head1, ...rows, [], ['Entries: date', 'Type', 'What', 'From', 'Amount'], ...ent];
  return all.map((r) => r.map((v) => `"${String(typeof v === 'number' ? Math.round(v * 100) / 100 : v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

/* ---------- 4.8.1: a lift's MSEB bills, month by month ---------- */

const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** "Apr-2018", "April 2018", "Apr-18", "04/2018", "4-2018", "2018-04" → "2018-04" (or ''). */
export function monthKeyOf(s) {
  const x = String(s || '').trim().toLowerCase();
  let m = x.match(/^(\d{4})[-/.](\d{1,2})$/);
  if (m) return +m[2] >= 1 && +m[2] <= 12 ? `${m[1]}-${m[2].padStart(2, '0')}` : '';
  m = x.match(/^(\d{1,2})[-/.\s](\d{4}|\d{2})$/);
  if (m) { const y = m[2].length === 2 ? `20${m[2]}` : m[2]; return +m[1] >= 1 && +m[1] <= 12 ? `${y}-${m[1].padStart(2, '0')}` : ''; }
  m = x.match(/^([a-z]{3})[a-z]*[-/.\s']*(\d{4}|\d{2})$/);
  if (m && MON.includes(m[1])) return `${m[2].length === 2 ? `20${m[2]}` : m[2]}-${String(MON.indexOf(m[1]) + 1).padStart(2, '0')}`;
  return '';
}
/** "15/05/2018", "15-05-2018", "2018-05-15" → "2018-05-15" (or ''). */
export function dateOf(s) {
  const x = String(s || '').trim();
  let m = x.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return x;
  m = x.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
}
/** Pasted Excel lines (tab or comma separated): month, amount, paid on, reference, units. */
export function parsePaste(text) {
  // copied from Excel: tab separated; else CSV (a number with commas comes in quotes)
  const cells = (l) => (l.includes('\t') ? l.split('\t') : (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"')));
  return String(text || '').split(/\r?\n/).map((l) => cells(l).map((c) => c.trim())).filter((c) => c.length >= 2)
    .map((c) => ({ month: monthKeyOf(c[0]), amount: Number(String(c[1]).replace(/[₹,\s]/g, '')) || 0, paidOn: dateOf(c[2]), ref: c[3] || '', units: Number(String(c[4] || '').replace(/[,\s]/g, '')) || 0 }))
    .filter((r) => r.month && r.amount > 0);
}
export function monthsBetween(from, to) {
  const out = [];
  let [y, m] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) { out.push(`${y}-${String(m).padStart(2, '0')}`); if (++m > 12) { m = 1; y++; } if (out.length > 400) break; }
  return out;
}
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const monthEnd = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).toISOString().slice(0, 10);
/** The lift's MSEB bill already recorded for a month (by this grid, or tagged with the month). */
export function recordedFor(g, month, register) {
  return register.find((e) => e.status === 'approved' && e.liftTag?.lift === g && e.liftTag?.kind === 'Electricity' && (e.liftTag?.month === month || e.origin === `liftmseb:${g}:${month}`)) || null;
}
/** An MSEDCL payment already in the expenses (not tagged), same amount, within 20 days of when it was paid. */
export function matchOf(row, register, used = new Set(), g = '') {
  const when = row.paidOn || monthEnd(row.month);
  const found = register.filter((e) => e.status === 'approved' && !e.liftTag && !isContra(e) && !used.has(e.id) && Math.abs(Number(e.amount) - row.amount) < 1
    && /mseb|msedcl|electric|light bill/i.test(`${e.payee} ${e.category} ${e.description}`)
    && e.date >= addDays(when, -20) && e.date <= addDays(when, 20)
    // 4.8.2: never a bill of another meter (common lights, water pump)
    && (!meterOf(e) || (METERS[meterOf(e)].lift && METERS[meterOf(e)].lift === g)));
  // one that names this lift's meter first
  return found.find((e) => meterOf(e)) || found[0] || null;
}

/* ---------------- the Expenses page tab ---------------- */

let ctx = null, data = null, words = defaultWords(), tagging = null, consumers = {};
const today = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
export function initLiftAccount(c) {
  ctx = c;
  $('#la-lift').innerHTML = Object.entries(LIFT_GROUPS).map(([g, n]) => `<option value="${esc(g)}">${esc(n)}</option>`).join('');
  for (const id of ['#la-lift', '#la-fy']) $(id).addEventListener('change', render);
  $('#la-body').addEventListener('click', (e) => { const b = e.target.closest('[data-la-fy]'); if (b) { $('#la-fy').value = b.dataset.laFy; render(); } });
  for (const box of ['#la-entries', '#la-unknown']) $(box).addEventListener('click', (e) => { const b = e.target.closest('[data-la-tag]'); if (b) openTag(b.dataset.laTag); });
  $('#la-print').addEventListener('click', () => ctx.printPane('liftacct'));
  $('#la-csv').addEventListener('click', () => {
    if (!data) return;
    const g = $('#la-lift').value, fy = $('#la-fy').value;
    ctx.saveBlob(new Blob(['﻿' + reportCsv(g, { ...view(g), fy, today: today(), audits: data.audits })], { type: 'text/csv' }), `lift-account-${g}-${fy ? `FY${fy}` : 'all-years'}.csv`).catch((err) => alert(ctx.errorText(err)));
  });
  $('#la-words-form').addEventListener('submit', saveWords);
  $('#lm-list').addEventListener('click', listMonths);
  $('#lm-paste-go').addEventListener('click', pasteMonths);
  $('#lm-form').addEventListener('submit', saveBills);
  $('#lm-rows').addEventListener('input', lmTotal);
  $('#la-lift').addEventListener('change', () => { $('#lm-grid-wrap').hidden = true; fillConsumer(); });
  $('#la-tag-form').addEventListener('submit', saveTag);
  $('#la-tag-cancel').addEventListener('click', () => $('#la-tag-dialog').close());
  $('#la-tag-form [name=lift]').innerHTML = `${Object.entries(LIFT_GROUPS).map(([g, n]) => `<option value="${esc(g)}">${esc(n)}</option>`).join('')}
    ${Object.keys(LIFT_GROUPS).length > 1 ? `<option value="${esc(LIFT_ALL)}">${esc(liftLabel(LIFT_ALL))} (shared)</option>` : ''}<option value="none">Not a lift expense</option>`;
  $('#la-tag-form [name=kind]').innerHTML = KINDS.map((k) => `<option>${esc(k)}</option>`).join('');
}

export async function renderLiftAccount(force = false) {
  $('#la-body').innerHTML = '<p class="muted">Reading the bills, the expenses and the lift register…</p>';
  try {
    const { F, db } = ctx.fb;
    const [register, billSnap, liftSnap, unitSnap, wSnap, audSnap] = await Promise.all([
      ctx.loadRegister(force),
      F.getDocs(F.collection(db, 'bills')),
      F.getDocs(F.collection(db, 'liftExpenses')).catch(() => ({ docs: [] })),
      F.getDocs(F.collection(db, 'units')),
      F.getDoc(F.doc(db, 'settings', 'liftAccount')).catch(() => null),
      F.getDocs(F.collection(db, 'auditYears')).catch(() => ({ docs: [] }))
    ]);
    if (wSnap?.exists() && wSnap.data().words) words = { ...defaultWords(), ...wSnap.data().words };
    data = { register, bills: billSnap.docs.map((d) => d.data()), liftExp: liftSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      units: unitSnap.docs.map((d) => ({ id: d.id, ...d.data() })), audits: Object.fromEntries(audSnap.docs.map((d) => [d.id, d.data()])) };
    const sel = $('#la-fy'), cur = sel.value;
    const years = fyRange([...data.register.filter((e) => e.date), ...data.bills.map((b) => ({ date: b.billDate || `${b.month}-01` }))], '2011-12', today());
    sel.innerHTML = `<option value="">All years</option>${years.map((y) => `<option value="${y}"${y === cur ? ' selected' : ''}>FY ${y}</option>`).join('')}`;
    consumers = wSnap?.exists() ? wSnap.data().consumers || {} : {};
    renderWords();
    $('#lm-box').hidden = !ctx.can('committee');
    const lf = $('#lm-form');
    if (!lf.from.value) { lf.from.value = '2018-04'; lf.to.value = new Date(Date.now() + 5.5 * 3600000 - 28 * 864e5).toISOString().slice(0, 7); }
    fillConsumer();
    render();
  } catch (err) { $('#la-body').textContent = ctx.errorText(err); }
}
function view(g) {
  return { billed: billedFor(g, data), spent: spendingFor(g, { ...data, words }), units: data.units };
}
function render() {
  if (!data) return;
  const g = $('#la-lift').value, fy = $('#la-fy').value, v = view(g);
  $('#la-body').innerHTML = reportHTML(g, { ...v, audits: data.audits, fy, today: today() });
  const shown = v.spent.filter((s) => !fy || fyOf(s.date) === fy);
  $('#la-entries').innerHTML = entriesHTML(shown, { canTag: canTag() });
  const unknown = data.register.filter((e) => e.status === 'approved' && !isContra(e) && liftOf(e, words) === '?');
  $('#la-unknown-wrap').hidden = !unknown.length;
  $('#la-unknown-count').textContent = unknown.length ? `${unknown.length}, ₹ ${rs.format(Math.round(unknown.reduce((t, e) => t + (Number(e.amount) || 0), 0)))}` : '';
  $('#la-unknown').innerHTML = unknown.length ? `<div class="table-scroll"><table class="reg-table"><tbody>${unknown.map((e) => `<tr><td>${dmy(e.date)}</td><td>${esc([e.payee, e.description || e.category].filter(Boolean).join(' · '))}</td><td>${esc(e.voucherNo || '')}</td><td class="num">${rs.format(Math.round(e.amount))}</td><td>${canTag() ? `<button class="btn btn-small" type="button" data-la-tag="${esc(e.id)}">Tag</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '';
  $('#la-print-head').textContent = `${liftLabel(g)}: lift account · ${fy ? `FY ${fy}, month by month` : 'year by year'} · printed ${new Date().toLocaleDateString('en-IN')}`;
}
const canTag = () => ctx.can('committee') || ctx.can('approveExpenses') || ctx.can('liftExpenses');

function renderWords() {
  const ok = ctx.can('committee');
  $('#la-words').innerHTML = Object.entries(LIFT_GROUPS).map(([g, n]) => `<label>${esc(n)}<input type="text" name="w_${esc(g)}" maxlength="300" value="${esc(words[g] || '')}" ${ok ? '' : 'disabled'}></label>`).join('');
  $('#la-words-form button[type=submit]').hidden = !ok;
  $('#la-meters').innerHTML = Object.keys(METERS).length ? `The Society’s MSEDCL meters: ${Object.entries(METERS).map(([no, m]) => `<strong>${esc(no.replace(/(\d{4})(?=\d)/g, '$1 '))}</strong> ${esc(m.name)}${m.lift ? ` (${esc(liftLabel(m.lift))})` : ''}`).join('; ')}. An expense naming a meter’s consumer number counts for that meter’s lift, or for no lift.` : '';
}
async function saveWords(ev) {
  ev.preventDefault();
  const f = ev.currentTarget;
  const w = Object.fromEntries(Object.keys(LIFT_GROUPS).map((g) => [g, String(f[`w_${g}`].value).trim().slice(0, 300)]));
  await ctx.busy($('button[type=submit]', f), async () => {
    try {
      const { F, db } = ctx.fb;
      await F.setDoc(F.doc(db, 'settings', 'liftAccount'), { words: w, updatedBy: ctx.uid(), updatedAt: F.serverTimestamp() }, { merge: true });
      await auditNow(ctx.fb, { action: 'settings.liftAccount', detail: `Words for the lift account: ${Object.entries(w).map(([g, x]) => `${liftLabel(g)}: ${x}`).join('; ')}`.slice(0, 500) }).catch(() => {});
      words = { ...defaultWords(), ...w };
      ctx.setMsg(f, 'Saved.', true); render();
    } catch (err) { ctx.setMsg(f, esc(ctx.errorText(err))); }
  });
}

function openTag(id) {
  const e = data.register.find((x) => x.id === id);
  if (!e) return;
  tagging = e;
  const f = $('#la-tag-form');
  $('#la-tag-what').textContent = `${dmy(e.date)} · ${[e.payee, e.description || e.category].filter(Boolean).join(' · ')} · ₹${rs.format(e.amount)}${e.voucherNo ? ` · voucher ${e.voucherNo}` : ''}`;
  const l = liftOf(e, words);
  f.lift.value = e.liftTag?.lift || (l && l !== '?' ? l : $('#la-lift').value);
  f.kind.value = e.liftTag?.kind || kindOf(`${e.category} ${e.description} ${e.payee}`);
  ctx.setMsg(f, '');
  $('#la-tag-dialog').showModal();
}
async function saveTag(ev) {
  ev.preventDefault();
  const f = ev.currentTarget, e = tagging;
  if (!e) return;
  const tag = f.lift.value === 'none' ? { lift: 'none' } : { lift: f.lift.value, kind: f.kind.value };
  await ctx.busy($('button[type=submit]', f), async () => {
    try {
      const { F, db } = ctx.fb;
      await F.updateDoc(F.doc(db, 'expenses', e.id), { liftTag: tag, liftTaggedBy: ctx.uid(), liftTaggedByName: ctx.me()?.name || '', liftTaggedAt: F.serverTimestamp() });
      await auditNow(ctx.fb, { action: 'expense.liftTag', refNo: e.voucherNo || '', amount: e.amount,
        detail: `${e.voucherNo || 'Expense'} of ${dmy(e.date)} (₹${e.amount}): ${tag.lift === 'none' ? 'not a lift expense' : `${liftLabel(tag.lift)}, ${tag.kind}`}`.slice(0, 500) }).catch(() => {});
      e.liftTag = tag;
      $('#la-tag-dialog').close();
      render();
    } catch (err) { ctx.setMsg(f, esc(ctx.errorText(err))); }
  });
}

/* --- 4.8.1: the lift's MSEB bills, month by month --- */
function fillConsumer() {
  const g = $('#la-lift').value;
  $('#lm-form').consumer.value = consumers[g] || Object.keys(METERS).find((no) => METERS[no].lift === g) || '';
}
function listMonths() {
  const f = $('#lm-form'), g = $('#la-lift').value;
  if (!f.from.value || !f.to.value || f.from.value > f.to.value) return ctx.setMsg(f, 'Choose the first and the last bill month.');
  const months = monthsBetween(f.from.value, f.to.value);
  $('#lm-rows').innerHTML = months.map((m) => {
    const rec = recordedFor(g, m, data.register);
    return `<tr data-m="${m}"${rec ? ' class="lm-done"' : ''}><td>${esc(new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }))}</td>
      <td>${rec ? `recorded ₹${rs.format(rec.amount)}${rec.voucherNo ? ` (${esc(rec.voucherNo)})` : ''}` : ''}</td>
      <td class="num"><input type="text" name="amount" inputmode="decimal" size="8" ${rec ? 'disabled' : ''}></td><td class="num"><input type="text" name="units" inputmode="numeric" size="6" ${rec ? 'disabled' : ''}></td>
      <td><input type="date" name="paidOn" ${rec ? 'disabled' : ''}></td>
      <td><select name="mode" ${rec ? 'disabled' : ''}><option value="bank">Bank / NEFT</option><option value="cheque">Cheque</option><option value="cash">Cash</option><option value="upi">UPI</option></select></td>
      <td><input type="text" name="ref" size="10" maxlength="60" ${rec ? 'disabled' : ''}></td></tr>`;
  }).join('');
  $('#lm-grid-wrap').hidden = false;
  ctx.setMsg(f, '');
  lmTotal();
}
function pasteMonths() {
  const rows = parsePaste($('#lm-paste').value);
  let n = 0, out = 0;
  for (const p of rows) {
    const tr = $(`#lm-rows tr[data-m="${p.month}"]`);
    if (!tr) { out++; continue; }
    if (tr.classList.contains('lm-done')) continue;
    tr.querySelector('[name=amount]').value = p.amount;
    if (p.units) tr.querySelector('[name=units]').value = p.units;
    if (p.paidOn) tr.querySelector('[name=paidOn]').value = p.paidOn;
    if (p.ref) tr.querySelector('[name=ref]').value = p.ref;
    n++;
  }
  ctx.setMsg($('#lm-form'), `${n} month${n === 1 ? '' : 's'} filled from the paste${out ? `; ${out} outside the months listed (widen From / To)` : ''}.`, true);
  lmTotal();
}
function readRows() {
  return $$('#lm-rows tr[data-m]').filter((tr) => !tr.classList.contains('lm-done')).map((tr) => ({
    month: tr.dataset.m, amount: Number(String(tr.querySelector('[name=amount]').value).replace(/[₹,\s]/g, '')) || 0,
    units: Number(String(tr.querySelector('[name=units]').value).replace(/[,\s]/g, '')) || 0, paidOn: tr.querySelector('[name=paidOn]').value,
    mode: tr.querySelector('[name=mode]').value, ref: tr.querySelector('[name=ref]').value.trim()
  })).filter((r) => r.amount > 0);
}
function lmTotal() { const rows = readRows(); $('#lm-total').textContent = rows.length ? `${rows.length} bills, ₹ ${rs.format(Math.round(rows.reduce((s, r) => s + r.amount, 0)))}` : ''; }

async function saveBills(ev) {
  ev.preventDefault();
  const f = ev.currentTarget, g = $('#la-lift').value, rows = readRows();
  if (!rows.length) return ctx.setMsg(f, 'Type at least one bill amount.');
  const today_ = today();
  const bad = rows.filter((r) => r.paidOn && r.paidOn > today_);
  if (bad.length) return ctx.setMsg(f, `A payment date is in the future: ${bad.map((r) => r.month).join(', ')}.`);
  const consumer = f.consumer.value.trim();
  const used = new Set();
  const plan = rows.map((r) => { const m = matchOf(r, data.register, used, g); if (m) used.add(m.id); return { ...r, match: m }; });
  const tagN = plan.filter((p) => p.match).length, newN = plan.length - tagN;
  const why = await askApproval({ title: `Record ${plan.length} MSEB bill${plan.length === 1 ? '' : 's'} of the ${liftLabel(g)}`,
    facts: [['Months', `${plan[0].month} to ${plan[plan.length - 1].month}`], ['Total', `₹ ${rs.format(Math.round(plan.reduce((s, p) => s + p.amount, 0)))}`],
      ['Added as expenses', String(newN)], ['Already in the expenses, tagged', tagN ? `${tagN}: ${plan.filter((p) => p.match).slice(0, 6).map((p) => `${p.month} → ${p.match.voucherNo || p.match.date}`).join(', ')}` : '0']],
    action: 'Record them', note: 'They count in the Lift account as this lift’s electricity. Check the amounts against the MSEB bills first.' });
  if (!why) return;
  await ctx.busy($('#lm-save'), async () => {
    try {
      const { F, db } = ctx.fb, me = ctx.me(), uid = ctx.uid();
      if (consumer && consumer !== consumers[g]) {
        consumers = { ...consumers, [g]: consumer };
        await F.setDoc(F.doc(db, 'settings', 'liftAccount'), { consumers }, { merge: true }).catch(() => {});
      }
      const label = liftLabel(g);
      for (let i = 0; i < plan.length; i += 150) {
        const b = F.writeBatch(db);
        for (const p of plan.slice(i, i + 150)) {
          const tag = { lift: g, kind: 'Electricity', month: p.month };
          if (p.match) {
            b.update(F.doc(db, 'expenses', p.match.id), { liftTag: tag, liftTaggedBy: uid, liftTaggedByName: me?.name || '', liftTaggedAt: F.serverTimestamp() });
            continue;
          }
          const date = p.paidOn || monthEnd(p.month);
          const mon = new Date(`${p.month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
          const ref = F.doc(F.collection(db, 'expenses'));
          b.set(ref, {
            date, month: date.slice(0, 7), fy: fyOf(date), amount: Math.round(p.amount * 100) / 100, category: 'Lift electricity (MSEB)', payee: 'MSEDCL',
            description: `${label} MSEB bill for ${mon}${consumer ? `, consumer no. ${consumer}` : ''}${p.units ? `, ${p.units} units` : ''}`.slice(0, 500),
            billNo: '', paidBy: 'society', payMode: p.mode, payRef: p.mode === 'cash' ? '' : p.ref.slice(0, 60), behalfName: '', adjustedUnit: '',
            voucherNo: '', voucherState: f.vouchers.value, voucherWith: '', cashBookRef: `Lift MSEB bills (${why})`.slice(0, 80), origin: `liftmseb:${g}:${p.month}`, files: [],
            liftTag: tag, source: 'cashbook', status: 'approved', submittedBy: uid, submittedByName: me?.name || '', submittedByRole: me?.role || '', submittedAt: F.serverTimestamp()
          });
          b.set(F.doc(F.collection(db, 'expenses', ref.id, 'log')), { action: 'recorded from the lift’s MSEB bills', text: `${label}, ${mon}: ${why}`.slice(0, 300), by: uid, byName: me?.name || '', at: F.serverTimestamp() });
        }
        await b.commit();
      }
      await auditNow(ctx.fb, { action: 'lift.mseb', count: plan.length, amount: Math.round(plan.reduce((s, p) => s + p.amount, 0)),
        detail: `${label} MSEB bills ${plan[0].month} to ${plan[plan.length - 1].month}: ${newN} recorded, ${tagN} already in the expenses tagged (${why})`.slice(0, 500) }).catch(() => {});
      ctx.setMsg(f, `${newN} bill${newN === 1 ? '' : 's'} recorded${tagN ? `, ${tagN} already in the expenses tagged for the lift` : ''}.`, true);
      await renderLiftAccount(true);
      listMonths();
    } catch (err) { ctx.setMsg(f, esc(ctx.errorText(err))); }
  });
}
