// 4.3.0: "Maintenance vs expenses": what the Society billed and collected as maintenance against what it paid for its
// main running costs (electricity, genset AMC, lift AMC, security, housekeeping…), year by year and month by month,
// with the cost per unit per month, for revising the maintenance charge at a general body meeting.
// The groups of expenses are the committee's own (settings/costGroups): a name, the words that pick its expenses
// out of the register (paid to, head or what for), and the units that share it (all, or one wing).
import { esc } from './data.js';
import { fyOf, fyRange, isContra } from './expregister.js';
import { auditNow } from './audit.js';
import { METERS, meterOf, addSavedMeters } from './liftaccount.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const rs = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const amt = (n) => (n ? rs.format(Math.round(n)) : '');

/** The committee's groups when none are saved yet (the Society's main running costs). */
export const DEFAULT_GROUPS = [
  { name: 'Society electricity (MSEDCL)', words: 'MSEDCL, MSEB, electricity bill, light bill', share: 'all' },
  { name: 'Genset AMC (Auto Power Gen)', words: 'AUTO POWER, genset AMC, generator-set, generator set, DG set', share: 'all' },
  { name: 'C wing lift (AMC, MSEB bills, repairs)', words: 'ANUSAYA, elevator, lift maintenance, lift AMC', share: 'C' },
  { name: 'Security (KT Security Services)', words: 'KT SECURITY, security', share: 'all' },
  { name: 'Housekeeping and cleaning', words: 'housekeeping, house keeping, cleaning, sweeper', share: 'all' }
];

const wordsOf = (g) => String(g.words || '').split(/[,;\n]+/).map((w) => w.trim().toLowerCase()).filter(Boolean);
/** Which group an expense belongs to (the first whose words appear in its paid to, head or what for), or -1. */
export function groupOf(e, groups) {
  // 4.8.0: an expense tagged for a lift counts in the cost shared by that lift's wing (e.g. the C wing lift's MSEB bill)
  // 4.8.2: or a bill naming the consumer no. of a lift's MSEDCL meter
  const lift = e.liftTag?.lift || METERS[meterOf(e)]?.lift;
  if (lift && lift !== 'none') { const k = groups.findIndex((g) => g.share && g.share !== 'all' && String(g.share).toUpperCase() === String(lift).toUpperCase()); if (k >= 0) return k; }
  const text = `${e.payee || ''} ${e.category || ''} ${e.description || ''}`.toLowerCase();
  return groups.findIndex((g) => wordsOf(g).some((w) => text.includes(w)));
}
const fyMonths = (fy) => { const s = +fy.slice(0, 4); return [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3].map((m) => `${m >= 4 ? s : s + 1}-${String(m).padStart(2, '0')}`); };
const monthName = (ym) => new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });

/**
 * Totals per period (a month key, or a financial year when byYear): maintenance billed (the maintenance / service
 * charge lines), other charges billed (not interest), collected (receipts not cancelled), each group, other expenses.
 */
export function tally({ expenses, bills, payments, groups, byYear }) {
  const key = (d) => (byYear ? fyOf(d.length === 7 ? `${d}-01` : d) : d.slice(0, 7));
  const out = {};
  const row = (k) => (out[k] ??= { billedMaint: 0, billedOther: 0, collected: 0, groups: groups.map(() => 0), other: 0, bills: 0, receipts: 0 });
  for (const b of bills) {
    const r = row(key(b.month));
    r.bills++;
    for (const l of b.lines || []) {
      if (l.code === 'interest') continue;
      if (l.code === 'maintenance') r.billedMaint += Number(l.amount) || 0; else r.billedOther += Number(l.amount) || 0;
    }
  }
  for (const p of payments) {
    if (p.status === 'cancelled' || !p.date) continue;
    const r = row(key(p.date));
    r.collected += Number(p.amount) || 0; r.receipts++;
  }
  for (const e of expenses) {
    if (e.status !== 'approved' || !e.date || isContra(e)) continue;
    const r = row(key(e.date)), g = groupOf(e, groups);
    if (g >= 0) r.groups[g] += Number(e.amount) || 0; else r.other += Number(e.amount) || 0;
  }
  for (const r of Object.values(out)) {
    r.groupTotal = r.groups.reduce((s, v) => s + v, 0);
    r.allExpenses = r.groupTotal + r.other;
  }
  return out;
}

/**
 * The same figures as the audited accounts give them (auditYears/{fy}): maintenance income (its "maintenance" lines),
 * other income, each group from the expenditure lines whose names carry its words, and the rest of the expenditure.
 */
export function auditedRow(a, groups) {
  const ie = a?.incomeExpenditure;
  if (!ie) return null;
  const items = (side) => (ie[side] || []).flatMap((g) => g.items || []);
  const inc = items('income'), exp = items('expenditure');
  const billedMaint = inc.filter((i) => /maint/i.test(i.name)).reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const income = Number(a.income) || inc.reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const expenditure = Number(a.expenditure) || exp.reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const g = groups.map(() => 0);
  for (const i of exp) { const k = groupOf({ payee: i.name }, groups); if (k >= 0) g[k] += Number(i.amount) || 0; }
  const groupTotal = g.reduce((s, v) => s + v, 0);
  return { audited: true, billedMaint, billedOther: income - billedMaint, collected: 0, groups: g, groupTotal, other: expenditure - groupTotal, allExpenses: expenditure, income, bills: 0, receipts: 0 };
}

const sumRows = (rows, groups) => rows.reduce((t, r) => {
  if (!r) return t;
  t.billedMaint += r.billedMaint; t.billedOther += r.billedOther; t.collected += r.collected; t.other += r.other; t.bills += r.bills; t.receipts += r.receipts;
  r.groups.forEach((v, i) => { t.groups[i] += v; });
  t.groupTotal += r.groupTotal; t.allExpenses += r.allExpenses;
  return t;
}, { billedMaint: 0, billedOther: 0, collected: 0, groups: groups.map(() => 0), other: 0, bills: 0, receipts: 0, groupTotal: 0, allExpenses: 0 });

function head(groups, first) {
  return `<thead><tr><th>${first}</th><th class="num">Maintenance billed</th><th class="num">Other charges billed</th><th class="num">Collected</th>
    ${groups.map((g) => `<th class="num">${esc(g.name)}</th>`).join('')}<th class="num">These ${groups.length} together</th><th class="num">Other expenses</th>
    <th class="num">Collected − all expenses</th></tr></thead>`;
}
function cells(r, groups) {
  if (!r) return `<td colspan="${groups.length + 6}" class="muted">Nothing recorded here</td>`;
  const net = (r.audited ? r.income : r.collected) - r.allExpenses;
  return `<td class="num">${amt(r.billedMaint)}</td><td class="num">${amt(r.billedOther)}</td><td class="num">${r.audited ? '<span class="sub">income ' + amt(r.income) + '</span>' : amt(r.collected)}</td>
    ${r.groups.map((v) => `<td class="num">${amt(v)}</td>`).join('')}<td class="num"><strong>${amt(r.groupTotal)}</strong></td><td class="num">${amt(r.other)}</td>
    <td class="num ${net < 0 ? 'cr-neg' : ''}">${r.collected || r.allExpenses || r.income ? `${net < 0 ? '−' : ''}${amt(Math.abs(net)) || '0'}` : ''}${r.audited ? '<span class="sub">income − expenditure</span>' : ''}</td>`;
}

/**
 * The report. fy: one financial year (month by month, with the cost per unit per month) or '' (year by year).
 * units: [{ id, block }] to divide each group's cost among the units that share it.
 */
export function reportHTML({ expenses, bills, payments, groups, fy, units, audits = {}, today }) {
  if (!fy) {
    const years = fyRange(expenses, '2011-12', today);   // newest first
    const t = tally({ expenses, bills, payments, groups, byYear: true });
    const total = sumRows(years.map((y) => t[y]), groups);
    return `<div class="table-scroll"><table class="reg-table cost-table">${head(groups, 'Financial year')}<tbody>
      ${years.map((y) => { const a = auditedRow(audits[y], groups); return `${t[y] || !a ? `<tr><td><button class="link-btn" type="button" data-cost-fy="${y}">FY ${y}</button><span class="sub">recorded here</span></td>${cells(t[y], groups)}</tr>` : ''}${a ? `<tr class="cost-audited"><td><button class="link-btn" type="button" data-cost-fy="${y}">FY ${y}</button><span class="sub">as audited</span></td>${cells(a, groups)}</tr>` : ''}`; }).join('')}</tbody>
      <tfoot><tr><th>Total recorded here</th>${cells(total, groups)}</tr></tfoot></table></div>
      ${trendHTML(years.slice().reverse(), t, groups, audits, fyOf(today))}`;
  }
  const months = fyMonths(fy);
  const t = tally({ expenses, bills, payments, groups, byYear: false });
  const total = sumRows(months.map((m) => t[m]), groups);
  const withData = months.filter((m) => t[m] && (t[m].allExpenses || t[m].collected || t[m].bills)).length || 12;
  const live = units.filter((u) => u.active !== false);
  const allUnits = live.length || 1;
  const a = auditedRow(audits[fy], groups);
  const shareOf = (g) => (g.share && g.share !== 'all' ? live.filter((u) => String(u.block || '').toUpperCase() === String(g.share).toUpperCase()).length : allUnits) || allUnits;
  // Per unit per month from what is recorded here, or from the audited accounts when nothing of the year's costs is.
  const src = total.groupTotal || !a ? total : a, months12 = src === a ? 12 : withData;
  const perUnit = (v, n) => (v && n ? Math.round(v / n / months12) : 0);
  const unitsBilled = total.bills && src === total ? total.bills / withData : allUnits;
  return `<div class="table-scroll"><table class="reg-table cost-table">${head(groups, 'Month')}<tbody>
    ${months.map((m) => `<tr><td>${esc(monthName(m))}</td>${cells(t[m], groups)}</tr>`).join('')}</tbody>
    <tfoot><tr><th>FY ${fy}<span class="sub">recorded here</span></th>${cells(total, groups)}</tr>
    ${a ? `<tr class="cost-audited"><th>FY ${fy}<span class="sub">as audited</span></th>${cells(a, groups)}</tr>` : ''}
    <tr><th>Per unit per month<span class="sub">${src === a ? 'from the audited accounts, over 12 months' : `over ${withData} month${withData === 1 ? '' : 's'}`}</span></th>
      <td class="num">${amt(perUnit(src.billedMaint, unitsBilled))}</td><td class="num">${amt(perUnit(src.billedOther, unitsBilled))}</td><td class="num">${src === a ? '' : amt(perUnit(src.collected, allUnits))}</td>
      ${groups.map((g, i) => `<td class="num">${amt(perUnit(src.groups[i], shareOf(g)))}<span class="sub">${shareOf(g)} units${g.share && g.share !== 'all' ? `, ${esc(g.share)} wing` : ''}</span></td>`).join('')}
      <td class="num">${amt(groups.reduce((s, g, i) => s + perUnit(src.groups[i], shareOf(g)), 0))}<span class="sub">for a unit sharing all</span></td>
      <td class="num">${amt(perUnit(src.other, allUnits))}</td><td></td></tr></tfoot></table></div>
    <p class="muted small-note">Per unit per month = the year’s amount ÷ the units that share it (${allUnits} units in all) ÷ the months with figures (${months12}). Maintenance billed per unit uses the number of bills made. The audited expenditure also holds depreciation, which is not a payment. Compare a unit’s monthly maintenance charge with “these ${groups.length} together” and the other expenses when revising it.</p>`;
}

/** Year-on-year change of each group (the last five years with figures). */
function trendHTML(years, t0, groups, audits = {}, curFy = '') {
  // Each year from what is recorded here, or as audited when nothing of that year's costs is recorded here.
  const t = Object.fromEntries(years.map((y) => [y, t0[y]?.groupTotal ? t0[y] : auditedRow(audits[y], groups)]));
  const ys = years.filter((y) => t[y] && t[y].groupTotal).slice(-8);
  if (ys.length < 2) return '';
  const pct = (a, b) => (a ? `${b >= a ? '+' : '−'}${Math.abs(Math.round(((b - a) / a) * 100))}%` : '');
  return `<h3 class="mt">How each cost has changed</h3><div class="table-scroll"><table class="reg-table"><thead><tr><th>Cost</th>${ys.map((y) => `<th class="num">FY ${y}${t[y].audited ? '*' : ''}${y === curFy ? '<span class="sub">so far</span>' : ''}</th>`).join('')}<th class="num">Change over the period</th></tr></thead><tbody>
    ${groups.map((g, i) => { const v = ys.map((y) => t[y].groups[i]); const nz = ys.filter((y) => y !== curFy).map((y) => t[y].groups[i]).filter((x) => x); const first = nz[0] || 0, last = nz[nz.length - 1] || 0; return `<tr><td>${esc(g.name)}</td>${v.map((x) => `<td class="num">${amt(x)}</td>`).join('')}<td class="num">${nz.length > 1 ? pct(first, last) : ''}</td></tr>`; }).join('')}
    </tbody></table></div><p class="muted small-note">Years marked * are from the audited accounts (nothing of their costs is recorded here). The change compares the first and the last full year with an amount (the current year is left out of it).</p>`;
}

export function reportCsv({ expenses, bills, payments, groups, fy, today, audits = {} }) {
  const byYear = !fy;
  const t = tally({ expenses, bills, payments, groups, byYear });
  const keys = byYear ? fyRange(expenses, '2011-12', today).slice().reverse() : fyMonths(fy);
  const head = [byYear ? 'Financial year' : 'Month', 'Maintenance billed', 'Other charges billed', 'Collected', ...groups.map((g) => g.name), 'These together', 'Other expenses', 'Collected - all expenses'];
  const line = (k, r) => (r ? [k, r.billedMaint, r.billedOther, r.audited ? '' : r.collected, ...r.groups, r.groupTotal, r.other, (r.audited ? r.income : r.collected) - r.allExpenses] : [k]);
  const rows = keys.map((k) => line(k, t[k]));
  if (byYear) keys.forEach((k) => { const a = auditedRow(audits[k], groups); if (a) rows.push(line(`${k} as audited`, a)); });
  else { const a = auditedRow(audits[fy], groups); if (a) rows.push(line(`FY ${fy} as audited`, a)); }
  return [head, ...rows].map((r) => r.map((v) => `"${String(typeof v === 'number' ? Math.round(v * 100) / 100 : v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

/* ---------------- the Expenses page tab ---------------- */

let ctx = null, groups = DEFAULT_GROUPS, data = null;
export function initCostReport(c) {
  ctx = c;
  $('#cost-fy').addEventListener('change', render);
  $('#cost-body').addEventListener('click', (e) => { const b = e.target.closest('[data-cost-fy]'); if (b) { $('#cost-fy').value = b.dataset.costFy; render(); } });
  $('#cost-print').addEventListener('click', () => ctx.printPane('costs'));
  $('#cost-csv').addEventListener('click', async () => {
    await load();
    const fy = $('#cost-fy').value;
    ctx.saveBlob(new Blob(['﻿' + reportCsv({ ...data, groups, fy, today: today() })], { type: 'text/csv' }), `maintenance-vs-expenses-${fy ? `FY${fy}` : 'all-years'}.csv`).catch((err) => alert(ctx.errorText(err)));
  });
  $('#cost-groups-form').addEventListener('submit', saveGroups);
  $('#cost-add').addEventListener('click', () => { readGroups(); groups.push({ name: '', words: '', share: 'all' }); renderGroups(); });
  $('#cost-groups').addEventListener('click', (e) => { const b = e.target.closest('[data-cost-del]'); if (b) { readGroups(); groups.splice(+b.dataset.costDel, 1); renderGroups(); } });
}
const today = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);

async function load(force = false) {
  if (data && !force) return data;
  const { F, db } = ctx.fb;
  const [expenses, billSnap, paySnap, unitSnap, gSnap, audSnap, laSnap] = await Promise.all([
    ctx.loadRegister(force),
    F.getDocs(F.collection(db, 'bills')),
    F.getDocs(F.collection(db, 'payments')),
    F.getDocs(F.collection(db, 'units')),
    F.getDoc(F.doc(db, 'settings', 'costGroups')).catch(() => null),
    F.getDocs(F.collection(db, 'auditYears')).catch(() => ({ docs: [] })),
    F.getDoc(F.doc(db, 'settings', 'liftAccount')).catch(() => null)
  ]);
  if (laSnap?.exists()) addSavedMeters(laSnap.data().consumers);   // 4.16.0: a lift meter saved by the committee
  if (gSnap?.exists() && Array.isArray(gSnap.data().groups) && gSnap.data().groups.length) groups = gSnap.data().groups;
  const audits = Object.fromEntries(audSnap.docs.map((d) => [d.id, d.data()]).filter(([, v]) => v.incomeExpenditure));
  data = { expenses, bills: billSnap.docs.map((d) => d.data()), payments: paySnap.docs.map((d) => d.data()), units: unitSnap.docs.map((d) => ({ id: d.id, ...d.data() })), audits };
  return data;
}

export async function renderCostReport(force = false) {
  const box = $('#cost-body');
  if (!data || force) box.innerHTML = '<p class="muted">Adding up the bills, receipts and expenses…</p>';
  try {
    await load(force);
    const sel = $('#cost-fy'), cur = sel.value, years = fyRange(data.expenses, '2011-12', today());
    if (sel.options.length !== years.length + 1) sel.innerHTML = `<option value="">All years</option>${years.map((y) => `<option value="${y}"${y === cur ? ' selected' : ''}>FY ${y}</option>`).join('')}`;
    renderGroups();
    render();
  } catch (err) { box.textContent = ctx.errorText(err); }
}
function render() {
  if (!data) return;
  const fy = $('#cost-fy').value;
  $('#cost-body').innerHTML = reportHTML({ ...data, groups, fy, today: today() });
  $('#cost-print-head').textContent = `Maintenance vs expenses · ${fy ? `FY ${fy}, month by month` : 'year by year'} · printed ${new Date().toLocaleDateString('en-IN')}`;
}

function renderGroups() {
  const canEdit = ctx.can('committee');
  const wings = [...new Set((data?.units || []).map((u) => String(u.block || '').toUpperCase()).filter(Boolean))].sort();
  $('#cost-groups').innerHTML = groups.map((g, i) => `<div class="cost-group" data-i="${i}">
    <label>Name<input type="text" name="g_name" maxlength="60" value="${esc(g.name)}" ${canEdit ? '' : 'disabled'}></label>
    <label>Words that pick its expenses <span class="muted">(paid to, head or what for; commas between)</span><input type="text" name="g_words" maxlength="300" value="${esc(g.words)}" ${canEdit ? '' : 'disabled'}></label>
    <label>Shared by<select name="g_share" ${canEdit ? '' : 'disabled'}><option value="all">All units</option>${wings.map((w) => `<option value="${esc(w)}"${g.share === w ? ' selected' : ''}>${esc(w)} wing only</option>`).join('')}</select></label>
    ${canEdit ? `<button class="btn btn-small" type="button" data-cost-del="${i}" aria-label="Remove ${esc(g.name)}">Remove</button>` : ''}</div>`).join('');
  $$('#cost-groups [name=g_share]').forEach((s, i) => { s.value = groups[i].share || 'all'; });
  $('#cost-add').hidden = !canEdit;
  $('#cost-groups-form button[type=submit]').hidden = !canEdit;
}
function readGroups() {
  groups = $$('#cost-groups .cost-group').map((d) => ({ name: $('[name=g_name]', d).value.trim(), words: $('[name=g_words]', d).value.trim(), share: $('[name=g_share]', d).value }));
}
async function saveGroups(ev) {
  ev.preventDefault();
  const f = ev.currentTarget;
  readGroups();
  groups = groups.filter((g) => g.name || g.words);
  if (!groups.length) groups = DEFAULT_GROUPS.slice();
  if (groups.some((g) => !g.name || !g.words)) return ctx.setMsg(f, 'Each cost needs a name and the words that pick its expenses.');
  await ctx.busy(ev.submitter || $('button[type=submit]', f), async () => {
    try {
      const { F, db } = ctx.fb;
      await F.setDoc(F.doc(db, 'settings', 'costGroups'), { groups, updatedBy: ctx.uid(), updatedByName: ctx.me()?.name || '', updatedAt: F.serverTimestamp() });
      await auditNow(ctx.fb, { action: 'settings.costGroups', detail: `Costs compared with maintenance: ${groups.map((g) => g.name).join('; ')}`.slice(0, 500) }).catch(() => {});
      ctx.setMsg(f, 'Saved.', true);
      renderGroups(); render();
    } catch (err) { ctx.setMsg(f, esc(ctx.errorText(err))); }
  });
}
