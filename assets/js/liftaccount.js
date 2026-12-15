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
  const text = `${e.payee || ''} ${e.category || ''} ${e.description || ''}`.toLowerCase();
  for (const [g, w] of Object.entries(words)) if (wordsList(w).some((x) => text.includes(x))) return g;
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
      <tfoot><tr><th>Total recorded here</th>${cells(tot)}</tr></tfoot></table></div>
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

/* ---------------- the Expenses page tab ---------------- */

let ctx = null, data = null, words = defaultWords(), tagging = null;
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
    renderWords();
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
