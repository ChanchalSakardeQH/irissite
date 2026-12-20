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
import { initLiftPower, renderLiftPower } from './liftpower.js';
import { billApproversNow, loadBillRuns, openBillRun } from './billruns.js';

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
export const METERS = { ...(PROFILE.electricityMeters || {}) };
/**
 * 4.16.0: lift meters the committee saved (settings/liftAccount.consumers: lift → consumer no.), e.g. a new lift's
 * meter, count like the ones in the profile. A number already in the profile keeps its own meaning.
 */
export function addSavedMeters(consumers = {}) {
  for (const [g, no] of Object.entries(consumers || {})) {
    const d = digits(no);
    if (d.length >= 8 && LIFT_GROUPS[g] && !METERS[d]) METERS[d] = { name: liftLabel(g), lift: g, saved: true };
  }
}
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
    const late = Number(e.liftTag?.late) || 0;
    out.push({ date: e.date, amount: r2(e.amount * f), kind: e.liftTag?.kind || kindOf(`${e.category} ${e.description} ${e.payee}`),
      what: [e.payee, e.description || e.category].filter(Boolean).join(' · '), source: e.voucherNo ? `Voucher ${e.voucherNo}` : 'Expense',
      how: e.liftTag?.lift ? 'tagged' : 'words', expenseId: e.id, shared: f < 1, billMonth: e.liftTag?.month || '',
      // 4.15.0: an MSEB bill paid after its due date: the bill amount and what was paid more (late) or less (discount)
      ...(late && e.liftTag?.bill != null ? { bill: r2(Number(e.liftTag.bill) * f), late: r2(late * f) } : {}) });
  }
  for (const x of liftExp) {
    if (x.expenseId || !x.date || x.power) continue;   // recorded in the expenses too: counted there (4.17.0: or an electricity recovery)
    const f = share(x.lift);
    if (!f) continue;
    out.push({ date: x.date, amount: r2(Number(x.amount) * f), kind: KINDS.includes(x.kind) ? x.kind : 'Other',
      what: [x.vendor, x.description].filter(Boolean).join(' · '), source: `Lift register${x.invoiceNo ? `, invoice ${x.invoiceNo}` : ''}`, how: 'register', shared: f < 1 });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** What lift g's units were billed for it: [{ date, month, code, amount }] (lift charge, lift repairs / AMC shared). */
export function billedFor(g, { bills = [], units = [], liftBills = [] }) {
  const lift = new Map(units.map((u) => [u.id, liftGroupFor(u)]));
  const out = [];
  for (const b of bills) {
    if (lift.get(b.unitId) !== g) continue;
    for (const l of b.lines || []) if (['lift', 'liftRepairs', 'liftPower'].includes(l.code) && Number(l.amount)) out.push({ date: b.billDate || `${b.month}-01`, month: b.month, code: l.code, amount: r2(l.amount) });
  }
  // 4.17.0: separate lift electricity bills
  for (const b of liftBills) if (b.lift === g && Number(b.amount)) out.push({ date: b.billDate, month: b.billDate.slice(0, 7), code: 'liftPower', amount: r2(b.amount) });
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
  const row = (k) => (out[k] ??= { charge: 0, recovered: 0, kinds: Object.fromEntries(KINDS.map((k2) => [k2, 0])), spent: 0, late: 0, lateN: 0 });
  for (const b of billed) { const r = row(key(b.date)); if (b.code === 'lift') r.charge += b.amount; else r.recovered += b.amount; }
  for (const s of spent) {
    const r = row(key(s.date)); r.kinds[s.kind] = (r.kinds[s.kind] || 0) + s.amount; r.spent += s.amount;
    if (s.late > 0) { r.late += s.late; r.lateN++; }
  }
  return out;
}
const sum = (rows) => rows.filter(Boolean).reduce((t, r) => {
  t.charge += r.charge; t.recovered += r.recovered; t.spent += r.spent; t.late += r.late || 0; t.lateN += r.lateN || 0;
  for (const k of KINDS) t.kinds[k] += r.kinds[k] || 0;
  return t;
}, { charge: 0, recovered: 0, spent: 0, late: 0, lateN: 0, kinds: Object.fromEntries(KINDS.map((k) => [k, 0])) });

function head(first) {
  return `<thead><tr><th>${first}</th><th class="num">Lift charge billed</th><th class="num">Repairs / AMC shared in bills</th>
    ${KINDS.map((k) => `<th class="num">${esc(k === 'Electricity' ? 'Electricity (MSEB)' : k)}</th>`).join('')}<th class="num">Total spent</th><th class="num">Billed − spent</th></tr></thead>`;
}
function cells(r) {
  if (!r) return `<td colspan="${KINDS.length + 4}" class="muted">Nothing recorded</td>`;
  const net = r.charge + r.recovered - r.spent;
  return `<td class="num">${amt(r.charge)}</td><td class="num">${amt(r.recovered)}</td>${KINDS.map((k) => `<td class="num">${amt(r.kinds[k])}${k === 'Electricity' && r.late > 0 ? `<span class="sub la-late">incl. ₹ ${rs.format(Math.round(r.late))} late</span>` : ''}</td>`).join('')}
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
      ${lateNote(tot, 'all years')}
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
      ${KINDS.map((k) => `<td class="num">${perUnit(tot.kinds[k])}</td>`).join('')}<td class="num"><strong>${perUnit(tot.spent)}</strong></td><td class="num">${perUnit(tot.charge + tot.recovered - tot.spent)}</td></tr></tfoot></table></div>
    ${lateNote(tot, `FY ${fy}`)}`;
}
/** 4.15.0: what was paid to MSEDCL more than the bills, for paying after the due date (already in Electricity). */
function lateNote(t, when) {
  return t.late > 0 ? `<p class="la-late-note"><strong>Paid more for late payment of the MSEB bills, ${esc(when)}: ₹ ${rs.format(Math.round(t.late))}</strong> in ${t.lateN} bill${t.lateN === 1 ? '' : 's'} (included in Electricity above). Paying by the due date saves this.</p>` : '';
}

export function entriesHTML(spent, { canTag }) {
  if (!spent.length) return '<p class="muted">No lift spending recorded in this period.</p>';
  return `<div class="table-scroll"><table class="reg-table"><thead><tr><th>Date</th><th>Type</th><th>What</th><th>From</th><th class="num">Amount (₹)</th><th></th></tr></thead><tbody>
    ${spent.map((s) => `<tr><td>${dmy(s.date)}</td><td>${esc(s.kind)}</td><td>${esc(s.what)}${s.shared ? '<span class="sub">share of an expense for all lifts</span>' : ''}</td>
      <td>${esc(s.source)}<span class="sub">${s.how === 'tagged' ? 'tagged for this lift' : s.how === 'words' ? 'picked out by its words' : 'recovered from the members’ bills'}</span></td>
      <td class="num">${rs.format(Math.round(s.amount))}${s.late ? `<span class="sub${s.late > 0 ? ' la-late' : ''}">bill ${rs.format(Math.round(s.bill))} ${s.late > 0 ? '+' : '−'} ${rs.format(Math.abs(Math.round(s.late)))} ${s.late > 0 ? 'late' : 'discount'}</span>` : ''}</td><td>${canTag && s.expenseId ? `<button class="btn btn-small" type="button" data-la-tag="${esc(s.expenseId)}">Tag</button>` : ''}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th colspan="4">Total</th><th class="num">${rs.format(Math.round(spent.reduce((t, s) => t + s.amount, 0)))}</th><th></th></tr></tfoot></table></div>`;
}

export function reportCsv(g, { billed, spent, fy, today, audits = {} }) {
  const byYear = !fy;
  const t = tally(billed, spent, byYear);
  const keys = byYear ? fyRange([...billed, ...spent], '2011-12', today).slice().reverse() : fyMonths(fy);
  const head1 = [byYear ? 'Financial year' : 'Month', 'Lift charge billed', 'Repairs / AMC shared in bills', ...KINDS, 'Total spent', 'Billed - spent', 'MSEB late payment (in Electricity)'];
  const line = (k, r) => (r ? [k, r.charge, r.recovered, ...KINDS.map((x) => r.kinds[x]), r.spent, r.charge + r.recovered - r.spent, r.late || ''] : [k]);
  const rows = keys.map((k) => line(k, t[k]));
  if (byYear) keys.forEach((k) => { const a = auditedLift(audits[k]); if (a) rows.push([`${k} as audited (all lifts)`, a.income, '', ...KINDS.map(() => ''), a.expenditure, a.income - a.expenditure]); });
  const ent = spent.filter((s) => !fy || fyOf(s.date) === fy).map((s) => [s.date, s.kind, s.what, s.source, s.amount, s.late ? s.bill : '', s.late || '']);
  const all = [[`${liftLabel(g)}: lift account`], head1, ...rows, [], ['Entries: date', 'Type', 'What', 'From', 'Amount paid', 'Bill amount', 'Paid more (late) / less'], ...ent];
  return all.map((r) => r.map((v) => `"${String(typeof v === 'number' ? Math.round(v * 100) / 100 : v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

/* ---------- 4.16.0: lift electricity per unit, for the General Body ---------- */

/**
 * Each lift's MSEB bills in a period (bill months from … to), shared equally among the units it serves:
 * [{ g, label, units, unitLabels, months, billed: [months with a bill], missing, first, bill, paid, late, lateN,
 *    perUnitBill, perUnitPaid (a month, over the months with a bill), byMonth: { month: { bill, paid } } }].
 */
export function electricityFigures({ register = [], liftExp = [], units = [], words, from, to }) {
  const months = monthsBetween(from, to);
  return Object.keys(LIFT_GROUPS).map((g) => {
    const served = units.filter((u) => u.active !== false && liftGroupFor(u) === g);
    const byMonth = {};
    for (const s of spendingFor(g, { register, liftExp, units, words })) {
      if (s.kind !== 'Electricity') continue;
      const m = s.billMonth || s.date.slice(0, 7);
      if (m < from || m > to) continue;
      const x = (byMonth[m] ??= { bill: 0, paid: 0 });
      x.paid += s.amount; x.bill += s.late ? s.bill : s.amount;
    }
    const billed = months.filter((m) => byMonth[m]);
    const all = Object.keys(byMonth).sort();
    const bill = r2(billed.reduce((t, m) => t + byMonth[m].bill, 0)), paid = r2(billed.reduce((t, m) => t + byMonth[m].paid, 0));
    const lateN = billed.filter((m) => byMonth[m].paid - byMonth[m].bill > 0.5).length;
    const n = served.length, k = billed.length;
    // months missing: from the first bill of the lift in the period (a new lift has no bills before it was installed)
    const missing = all.length ? months.filter((m) => m >= all[0] && !byMonth[m]) : [];
    return { g, label: liftLabel(g), units: n, unitLabels: served.map((u) => u.unit || u.id).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })),
      months: months.length, billed, missing, first: all[0] || '', bill, paid, late: r2(paid - bill), lateN,
      perUnitBill: n && k ? r2(bill / k / n) : 0, perUnitPaid: n && k ? r2(paid / k / n) : 0, byMonth };
  });
}

export function electricityHTML(figs, { from, to }) {
  const mn = (m) => monthName(m);
  const sum = figs.map((f) => `<tr><td><strong>${esc(f.label)}</strong><span class="sub">${f.first ? `first bill ${esc(mn(f.first))}` : 'no bills recorded'}</span></td>
    <td class="num">${f.units}</td><td class="num">${f.billed.length}${f.missing.length ? `<span class="sub la-late">${f.missing.length} missing</span>` : ''}</td>
    <td class="num">${amt(f.bill)}</td><td class="num">${f.late > 0 ? `<span class="la-late">${amt(f.late)}</span><span class="sub">${f.lateN} bill${f.lateN === 1 ? '' : 's'}</span>` : amt(f.late)}</td><td class="num">${amt(f.paid)}</td>
    <td class="num"><strong>${f.perUnitBill ? rs2(f.perUnitBill) : ''}</strong></td><td class="num">${f.perUnitPaid ? rs2(f.perUnitPaid) : ''}</td></tr>`).join('');
  const months = monthsBetween(from, to).filter((m) => figs.some((f) => f.byMonth[m] || (f.first && m >= f.first)));
  const detail = months.length ? `<div class="table-scroll"><table class="reg-table cost-table"><thead><tr><th>Bill month</th>${figs.map((f) => `<th class="num">${esc(f.label)}: bill</th><th class="num">paid</th>`).join('')}</tr></thead><tbody>
    ${months.map((m) => `<tr><td>${esc(mn(m))}</td>${figs.map((f) => { const x = f.byMonth[m]; return x ? `<td class="num">${amt(x.bill)}</td><td class="num${x.paid - x.bill > 0.5 ? ' la-late' : ''}">${amt(x.paid)}</td>` : `<td class="num muted" colspan="2">${f.first && m >= f.first ? 'not recorded' : ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>` : '';
  const miss = figs.filter((f) => f.missing.length);
  return `<p class="print-only"><strong>Lift electricity (MSEB) per unit: bill months ${esc(mn(from))} to ${esc(mn(to))}</strong></p>
    <div class="table-scroll"><table class="reg-table cost-table"><thead><tr><th>Lift</th><th class="num">Units served</th><th class="num">Months with a bill</th><th class="num">Bills (₹)</th><th class="num">Late payment (₹)</th><th class="num">Paid (₹)</th>
      <th class="num">Per unit a month, on the bills (₹)</th><th class="num">Per unit a month, as paid (₹)</th></tr></thead><tbody>${sum}</tbody></table></div>
    ${miss.length ? `<p class="small-note la-late">Months with no bill recorded: ${miss.map((f) => `${esc(f.label)}: ${f.missing.map((m) => esc(mn(m))).join(', ')}`).join('; ')}. Enter them below (<em>Enter the lift’s MSEB bills, month by month</em>) so the figures are complete.</p>` : ''}
    <p class="small-note">Per unit a month = the lift’s bills in the period ÷ the months with a bill ÷ the units it serves (equal shares, as for the lift’s other expenses). <em>On the bills</em> leaves out what was paid more for late payment; <em>as paid</em> includes it. Which of the two is recovered, and from when, is for the General Body to decide; nothing is added to the members’ bills from here. A bill entered in the grid below counts in its bill month; any other MSEB payment of the lift’s meter counts in the month it was paid. Units served: ${figs.map((f) => `${esc(f.label)} ${f.units}`).join(', ')} (a unit’s lift can be changed on its unit page).</p>
    ${detail ? `<details class="mt"><summary>Month by month</summary>${detail}</details>` : ''}`;
}
const rs2 = (n) => new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

export function electricityCsv(figs, { from, to }) {
  const rows = [[`Lift electricity (MSEB) per unit, bill months ${from} to ${to}`], ['Lift', 'Units served', 'Months with a bill', 'Months missing', 'Bills', 'Late payment', 'Paid', 'Per unit a month (bills)', 'Per unit a month (as paid)'],
    ...figs.map((f) => [f.label, f.units, f.billed.length, f.missing.join(' '), f.bill, f.late, f.paid, f.perUnitBill, f.perUnitPaid]), [],
    ['Bill month', ...figs.flatMap((f) => [`${f.label} bill`, `${f.label} paid`])],
    ...monthsBetween(from, to).map((m) => [m, ...figs.flatMap((f) => (f.byMonth[m] ? [r2(f.byMonth[m].bill), r2(f.byMonth[m].paid)] : ['', '']))]), [],
    ['Units served'], ...figs.map((f) => [f.label, f.unitLabels.join(' ')])];
  return rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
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
/** Pasted Excel lines (tab or comma separated): month, bill amount, paid on, reference, units, amount paid (4.15.0). */
export function parsePaste(text) {
  // copied from Excel: tab separated; else CSV (a number with commas comes in quotes)
  const cells = (l) => (l.includes('\t') ? l.split('\t') : (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"')));
  return String(text || '').split(/\r?\n/).map((l) => cells(l).map((c) => c.trim())).filter((c) => c.length >= 2)
    .map((c) => ({ month: monthKeyOf(c[0]), amount: Number(String(c[1]).replace(/[₹,\s]/g, '')) || 0, paidOn: dateOf(c[2]), ref: c[3] || '', units: Number(String(c[4] || '').replace(/[,\s]/g, '')) || 0,
      paid: Number(String(c[5] || '').replace(/[₹,\s]/g, '')) || 0 }))
    .filter((r) => r.month && r.amount > 0);
}
export function monthsBetween(from, to) {
  const out = [];
  let [y, m] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) { out.push(`${y}-${String(m).padStart(2, '0')}`); if (++m > 12) { m = 1; y++; } if (out.length > 400) break; }
  return out;
}
/** 4.15.0: the words added to a bill's description for what was paid more (late) or less (discount) than the bill. */
export function lateWords(bill, paid) {
  const d = Math.round((paid - bill) * 100) / 100;
  if (!d) return '';
  const f = (n) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n);
  return `; bill ₹${f(bill)}, paid ₹${f(paid)} (₹${f(Math.abs(d))} ${d > 0 ? 'more, late payment' : 'less, discount'})`;
}
export const stripLate = (t) => String(t || '').replace(/; bill ₹[\d,.]+, paid ₹[\d,.]+ \(₹[\d,.]+ (more, late payment|less, discount)\)/, '');
/** The lift tag of an MSEB bill, with the bill amount and the difference when the amount paid is not the bill. */
export function msebTag(g, month, bill, paid) {
  const late = Math.round((paid - bill) * 100) / 100;
  return late ? { lift: g, kind: 'Electricity', month, bill: Math.round(bill * 100) / 100, late } : { lift: g, kind: 'Electricity', month };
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

let ctx = null, data = null, words = defaultWords(), tagging = null, consumers = {}, pending = [];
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
  for (const id of ['#le-from', '#le-to']) $(id).addEventListener('change', renderElectricity);
  $('#le-print').addEventListener('click', () => ctx.printPane('liftsgm'));
  $('#le-csv').addEventListener('click', () => {
    if (!data) return;
    const from = $('#le-from').value, to = $('#le-to').value;
    ctx.saveBlob(new Blob(['\ufeff' + electricityCsv(electricityFigures({ ...data, words, from, to }), { from, to })], { type: 'text/csv' }), `lift-electricity-${from}-to-${to}.csv`).catch((err) => alert(ctx.errorText(err)));
  });
  $('#lm-list').addEventListener('click', listMonths);
  $('#lm-paste-go').addEventListener('click', pasteMonths);
  $('#lm-form').addEventListener('submit', saveBills);
  $('#lm-rows').addEventListener('input', lmTotal);
  $('#la-lift').addEventListener('change', () => { $('#lm-grid-wrap').hidden = true; fillConsumer(); });
  $('#la-tag-form').addEventListener('submit', saveTag);
  // 4.17.0: lift electricity recovered from the lift's units, once the General Body decides
  initLiftPower({ ...c, askApproval, auditNow, reload: () => renderLiftAccount(true), billApprovers: billApproversNow,
    openRun: async (id) => { location.hash = '#bills'; await new Promise((r) => setTimeout(r, 900)); await loadBillRuns(); await openBillRun(id); } });
  $('#la-tag-cancel').addEventListener('click', () => $('#la-tag-dialog').close());
  $('#la-tag-form [name=lift]').innerHTML = `${Object.entries(LIFT_GROUPS).map(([g, n]) => `<option value="${esc(g)}">${esc(n)}</option>`).join('')}
    ${Object.keys(LIFT_GROUPS).length > 1 ? `<option value="${esc(LIFT_ALL)}">${esc(liftLabel(LIFT_ALL))} (shared)</option>` : ''}<option value="none">Not a lift expense</option>`;
  $('#la-tag-form [name=kind]').innerHTML = KINDS.map((k) => `<option>${esc(k)}</option>`).join('');
}

/** 4.17.0: a lift's point of contact without access to all the accounts: sees and enters only that lift. */
const limited = () => !ctx.can('view') && ctx.can('liftContact');
export async function renderLiftAccount(force = false) {
  $('#la-body').innerHTML = '<p class="muted">Reading the bills, the expenses and the lift register…</p>';
  if (limited()) return renderLimited();
  try {
    const { F, db } = ctx.fb;
    const pendSnap = await F.getDocs(F.query(F.collection(db, 'expenses'), F.where('status', '==', 'submitted'))).catch(() => ({ docs: [] }));
    pending = pendSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const [register, billSnap, liftSnap, unitSnap, wSnap, audSnap, lbSnap, bsSnap] = await Promise.all([
      ctx.loadRegister(force),
      F.getDocs(F.collection(db, 'bills')),
      F.getDocs(F.collection(db, 'liftExpenses')).catch(() => ({ docs: [] })),
      F.getDocs(F.collection(db, 'units')),
      F.getDoc(F.doc(db, 'settings', 'liftAccount')).catch(() => null),
      F.getDocs(F.collection(db, 'auditYears')).catch(() => ({ docs: [] })),
      F.getDocs(F.collection(db, 'liftBills')).catch(() => ({ docs: [] })),
      F.getDoc(F.doc(db, 'settings', 'billing')).catch(() => null)
    ]);
    if (wSnap?.exists() && wSnap.data().words) words = { ...defaultWords(), ...wSnap.data().words };
    data = { register, bills: billSnap.docs.map((d) => d.data()), liftExp: liftSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      units: unitSnap.docs.map((d) => ({ id: d.id, ...d.data() })), audits: Object.fromEntries(audSnap.docs.map((d) => [d.id, d.data()])),
      liftBills: lbSnap.docs.map((d) => ({ id: d.id, ...d.data() })) };
    const bs = bsSnap?.exists() ? bsSnap.data() : {};
    data.lastBilled = bs.lastBilledMonth || bs.lastRun?.month || '';
    const sel = $('#la-fy'), cur = sel.value;
    const years = fyRange([...data.register.filter((e) => e.date), ...data.bills.map((b) => ({ date: b.billDate || `${b.month}-01` }))], '2011-12', today());
    sel.innerHTML = `<option value="">All years</option>${years.map((y) => `<option value="${y}"${y === cur ? ' selected' : ''}>FY ${y}</option>`).join('')}`;
    consumers = wSnap?.exists() ? wSnap.data().consumers || {} : {};
    addSavedMeters(consumers);
    if (!$('#le-to').value) {
      // the last 12 bill months before this one
      const now = today().slice(0, 7), to = monthsBetween('2000-01', now).slice(-2)[0];
      $('#le-to').value = to; $('#le-from').value = monthsBetween('2000-01', to).slice(-12)[0];
    }
    renderWords();
    $('#lm-box').hidden = !ctx.can('committee');
    const lf = $('#lm-form');
    if (!lf.from.value) { lf.from.value = '2018-04'; lf.to.value = new Date(Date.now() + 5.5 * 3600000 - 28 * 864e5).toISOString().slice(0, 7); }
    fillConsumer();
    render();
    $('#lp-box').hidden = false;
    await renderContacts();
    await renderLiftPower(data, words, data.lastBilled).catch((err) => { $('#lp-body').textContent = ctx.errorText(err); });
  } catch (err) { $('#la-body').textContent = ctx.errorText(err); }
}

/** The lift's own expenses (tagged for it) and one's own entries: what its point of contact may read. */
async function renderLimited() {
  const { F, db } = ctx.fb, g = ctx.me()?.lift || '';
  for (const id of ['#lp-box', '#la-unknown-wrap']) $(id).hidden = true;
  if (!g || !LIFT_GROUPS[g]) {
    $('#la-body').innerHTML = '<p class="muted">The committee has not yet set which lift you are the point of contact for (Expenses → Lift account → Points of contact).</p>';
    for (const id of ['#lm-box', '#le-box', '#la-words-box']) $(id).hidden = true;
    return;
  }
  try {
    const col = F.collection(db, 'expenses');
    const [tagged, mine, wSnap] = await Promise.all([F.getDocs(F.query(col, F.where('liftTag.lift', '==', g))), F.getDocs(F.query(col, F.where('submittedBy', '==', ctx.uid()))),
      F.getDoc(F.doc(db, 'settings', 'liftAccount')).catch(() => null)]);
    const all = new Map([...tagged.docs, ...mine.docs].map((d) => [d.id, { id: d.id, ...d.data() }]));
    const list = [...all.values()];
    pending = list.filter((e) => e.status === 'submitted');
    if (wSnap?.exists() && wSnap.data().words) words = { ...defaultWords(), ...wSnap.data().words };
    consumers = wSnap?.exists() ? wSnap.data().consumers || {} : {};
    addSavedMeters(consumers);
    data = { register: list.filter((e) => e.status === 'approved'), bills: [], liftExp: [], units: [], audits: {}, liftBills: [], lastBilled: '' };
    $('#la-lift').innerHTML = `<option value="${esc(g)}">${esc(liftLabel(g))}</option>`;
    const sel = $('#la-fy'), cur = sel.value;
    sel.innerHTML = `<option value="">All years</option>${fyRange(data.register.filter((e) => e.date), '2011-12', today()).map((y) => `<option value="${y}"${y === cur ? ' selected' : ''}>FY ${y}</option>`).join('')}`;
    if (!$('#le-to').value) { const to = monthsBetween('2000-01', today().slice(0, 7)).slice(-2)[0]; $('#le-to').value = to; $('#le-from').value = monthsBetween('2000-01', to).slice(-12)[0]; }
    renderWords();
    $('#lm-box').hidden = false;
    const lf = $('#lm-form');
    if (!lf.from.value) { lf.from.value = monthsBetween('2000-01', today().slice(0, 7)).slice(-7)[0]; lf.to.value = monthsBetween('2000-01', today().slice(0, 7)).slice(-2)[0]; }
    fillConsumer();
    render();
    $('#la-contact-note').hidden = false;
    $('#la-contact-note').innerHTML = `You are the point of contact for the <strong>${esc(liftLabel(g))}</strong>. Enter its MSEB bills below (month by month) and its AMC and repair bills in <em>Add expense</em>; the committee approves them. ${pending.length ? `${pending.length} of your entries are waiting for approval.` : ''}`;
  } catch (err) { $('#la-body').textContent = ctx.errorText(err); }
}

/* ---------- 4.17.0: points of contact (one per lift) ---------- */
let contacts = {}, admins = [];
async function renderContacts() {
  const { F, db } = ctx.fb;
  const s = await F.getDoc(F.doc(db, 'settings', 'liftAccount')).catch(() => null);
  contacts = s?.exists() ? s.data().contacts || {} : {};
  const box = $('#la-contacts');
  const names = Object.entries(LIFT_GROUPS).map(([g, n]) => `${esc(n)}: <strong>${esc(contacts[g]?.name || 'not set')}</strong>`).join(' · ');
  if (!ctx.can('committee')) { box.innerHTML = `<p class="small-note">Points of contact: ${names}</p>`; return; }
  try { admins = (await F.getDocs(F.collection(db, 'admins'))).docs.map((d) => ({ uid: d.id, ...d.data() })).filter((a) => a.active !== false); } catch { admins = []; }
  box.innerHTML = `<details class="callout"><summary>Points of contact: ${names}</summary>
    <form class="form form-grid" id="la-contacts-form" onsubmit="return false">
      <p class="muted small-note" style="grid-column:1/-1">One person per lift who enters its MSEB, AMC and repair bills regularly; the committee approves them. Pick a committee member, or a member of the lift’s wing added under Staff with the role <em>Lift point of contact</em> (they then see only that lift). Changed any time.</p>
      ${Object.entries(LIFT_GROUPS).map(([g, n]) => `<label>${esc(n)}<select name="c_${esc(g)}"><option value="">Nobody</option>${admins.map((a) => `<option value="${esc(a.uid)}"${contacts[g]?.uid === a.uid ? ' selected' : ''}>${esc(a.name || a.email)} (${esc(a.role || a.kind)})</option>`).join('')}</select></label>`).join('')}
      <p class="form-msg" role="alert" style="grid-column:1/-1"></p>
      <div class="form-actions" style="grid-column:1/-1"><button class="btn btn-small" type="button" id="la-contacts-save">Save the points of contact</button></div></form></details>`;
  $('#la-contacts-save').addEventListener('click', saveContacts);
}
async function saveContacts() {
  const f = $('#la-contacts-form'), { F, db } = ctx.fb;
  const next = {};
  for (const g of Object.keys(LIFT_GROUPS)) { const uid = f[`c_${g}`].value, a = admins.find((x) => x.uid === uid); if (a) next[g] = { uid, name: a.name || a.email, role: a.role || '' }; }
  const lifts = Object.values(next).map((c) => c.uid);
  if (new Set(lifts).size !== lifts.length) return ctx.setMsg(f, 'One person can be the point of contact for one lift only.');
  await ctx.busy($('#la-contacts-save'), async () => {
    try {
      // a staff member chosen gets the lift (and the access); one no longer chosen loses it
      for (const a of admins.filter((x) => x.kind === 'staff')) {
        const g = Object.keys(next).find((k) => next[k].uid === a.uid) || '';
        if ((a.lift || '') === g && Boolean(a.perms?.liftContact) === Boolean(g)) continue;
        await F.updateDoc(F.doc(db, 'admins', a.uid), { lift: g, perms: { ...(a.perms || {}), liftContact: Boolean(g), ...(g ? { submitExpenses: true } : {}) } });
      }
      await F.setDoc(F.doc(db, 'settings', 'liftAccount'), { contacts: next, updatedBy: ctx.uid(), updatedAt: F.serverTimestamp() }, { merge: true });
      await auditNow(ctx.fb, { action: 'settings.liftAccount', detail: `Lift points of contact: ${Object.keys(LIFT_GROUPS).map((g) => `${liftLabel(g)}: ${next[g]?.name || 'nobody'}`).join('; ')}` }).catch(() => {});
      await renderContacts();
    } catch (err) { ctx.setMsg(f, esc(ctx.errorText(err))); }
  });
}
function view(g) {
  return { billed: billedFor(g, data), spent: spendingFor(g, { ...data, words }), units: data.units };
}
function render() {
  if (!data) return;
  const g = $('#la-lift').value, fy = $('#la-fy').value, v = view(g);
  $('#la-body').innerHTML = limited()
    // 4.17.0: the point of contact sees what is spent on the lift, not what the members are billed
    ? `<p class="muted">What is spent on the ${esc(liftLabel(g))} (approved), as listed below. What the members are billed for it is seen by the committee.</p>`
    : reportHTML(g, { ...v, audits: data.audits, fy, today: today() });
  const shown = v.spent.filter((s) => !fy || fyOf(s.date) === fy);
  $('#la-entries').innerHTML = entriesHTML(shown, { canTag: canTag() });
  const unknown = data.register.filter((e) => e.status === 'approved' && !isContra(e) && liftOf(e, words) === '?');
  $('#la-unknown-wrap').hidden = !unknown.length;
  $('#la-unknown-count').textContent = unknown.length ? `${unknown.length}, ₹ ${rs.format(Math.round(unknown.reduce((t, e) => t + (Number(e.amount) || 0), 0)))}` : '';
  $('#la-unknown').innerHTML = unknown.length ? `<div class="table-scroll"><table class="reg-table"><tbody>${unknown.map((e) => `<tr><td>${dmy(e.date)}</td><td>${esc([e.payee, e.description || e.category].filter(Boolean).join(' · '))}</td><td>${esc(e.voucherNo || '')}</td><td class="num">${rs.format(Math.round(e.amount))}</td><td>${canTag() ? `<button class="btn btn-small" type="button" data-la-tag="${esc(e.id)}">Tag</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '';
  renderElectricity();
  $('#la-print-head').textContent = `${liftLabel(g)}: lift account · ${fy ? `FY ${fy}, month by month` : 'year by year'} · printed ${new Date().toLocaleDateString('en-IN')}`;
}
function renderElectricity() {
  if (!data) return;
  const from = $('#le-from').value, to = $('#le-to').value;
  if (!from || !to || from > to) { $('#le-body').innerHTML = '<p class="muted">Choose the first and the last bill month.</p>'; return; }
  const figs = electricityFigures({ ...data, words, from, to }).filter((x) => !limited() || x.g === ctx.me()?.lift);
  $('#le-body').innerHTML = electricityHTML(figs, { from, to });
}
const canTag = () => ctx.can('committee') || ctx.can('approveExpenses') || ctx.can('liftExpenses');

function renderWords() {
  const ok = ctx.can('committee');
  $('#la-words').innerHTML = Object.entries(LIFT_GROUPS).map(([g, n]) => `<label>${esc(n)}<input type="text" name="w_${esc(g)}" maxlength="300" value="${esc(words[g] || '')}" ${ok ? '' : 'disabled'}></label>`).join('');
  $('#la-words-form button[type=submit]').hidden = !ok;
  const fixed = (g) => Object.keys(PROFILE.electricityMeters || {}).find((no) => PROFILE.electricityMeters[no].lift === g);
  $('#la-consumers').innerHTML = Object.entries(LIFT_GROUPS).filter(([g]) => !fixed(g)).map(([g, n]) => `<label>MSEDCL consumer no. of the ${esc(n)} meter<input type="text" name="c_${esc(g)}" maxlength="20" inputmode="numeric" value="${esc(consumers[g] || '')}" ${ok ? '' : 'disabled'}></label>`).join('');
  $('#la-meters').innerHTML = Object.keys(METERS).length ? `The Society’s MSEDCL meters: ${Object.entries(METERS).map(([no, m]) => `<strong>${esc(no.replace(/(\d{4})(?=\d)/g, '$1 '))}</strong> ${esc(m.name)}${m.lift ? ` (${esc(liftLabel(m.lift))})` : ''}`).join('; ')}. An expense naming a meter’s consumer number counts for that meter’s lift, or for no lift.` : '';
}
async function saveWords(ev) {
  ev.preventDefault();
  const f = ev.currentTarget;
  const w = Object.fromEntries(Object.keys(LIFT_GROUPS).map((g) => [g, String(f[`w_${g}`].value).trim().slice(0, 300)]));
  // 4.16.0: the consumer no. of a lift's meter not in the profile (e.g. a new lift)
  const c = { ...consumers };
  for (const g of Object.keys(LIFT_GROUPS)) {
    const box = f[`c_${g}`];
    if (!box) continue;
    const v = String(box.value).replace(/\D+/g, '');
    if (v && (v.length < 8 || v.length > 15)) return ctx.setMsg(f, `The consumer no. of the ${liftLabel(g)} looks wrong (MSEDCL numbers have 12 digits).`);
    const other = v && Object.entries(PROFILE.electricityMeters || {}).find(([no]) => no === v);
    if (other) return ctx.setMsg(f, `${v} is already the meter of ${other[1].name}.`);
    if (v) c[g] = v; else delete c[g];
  }
  await ctx.busy($('button[type=submit]', f), async () => {
    try {
      const { F, db } = ctx.fb;
      await F.setDoc(F.doc(db, 'settings', 'liftAccount'), { words: w, consumers: c, updatedBy: ctx.uid(), updatedAt: F.serverTimestamp() }, { merge: true });
      const meters = Object.entries(c).filter(([g, v]) => v !== consumers[g]).map(([g, v]) => `${liftLabel(g)} meter ${v}`);
      await auditNow(ctx.fb, { action: 'settings.liftAccount', detail: `Words for the lift account: ${Object.entries(w).map(([g, x]) => `${liftLabel(g)}: ${x}`).join('; ')}${meters.length ? `. ${meters.join('; ')}` : ''}`.slice(0, 500) }).catch(() => {});
      words = { ...defaultWords(), ...w };
      for (const [no, m] of Object.entries(METERS)) if (m.saved) delete METERS[no];
      consumers = c; addSavedMeters(c); renderWords(); fillConsumer();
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
  const lim = limited();
  $('#lm-rows').innerHTML = months.map((m) => {
    const rec = recordedFor(g, m, data.register);
    // 4.17.0: entered and waiting for the committee's approval (e.g. by the lift's point of contact)
    const wait = !rec && pending.find((e) => e.liftTag?.lift === g && e.liftTag?.kind === 'Electricity' && e.liftTag?.month === m);
    if (wait || (rec && lim)) {
      return `<tr data-m="${m}" class="lm-done lm-wait"><td>${esc(new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }))}</td>
        <td colspan="8">${wait ? `entered ₹${rs.format(wait.amount)} by ${esc(wait.submittedByName || '')}: <strong>waiting for approval</strong>` : `recorded ₹${rs.format(rec.amount)}`}</td></tr>`;
    }
    // 4.15.0: a bill already recorded keeps its month, date and mode; its bill amount (and, for a line entered here or
    // from the cash book, the amount paid and the cheque no.) can still be corrected, e.g. to add the late payment.
    const cb = rec?.source === 'cashbook', bill = rec ? (rec.liftTag?.bill != null ? Number(rec.liftTag.bill) : Number(rec.amount)) : '';
    const keep = (v) => (rec ? ` value="${esc(v)}" data-was="${esc(v)}"` : '');
    return `<tr data-m="${m}"${rec ? ` class="lm-done" data-id="${esc(rec.id)}" data-cb="${cb ? 1 : 0}"` : ''}><td>${esc(new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }))}</td>
      <td>${rec ? `recorded ₹${rs.format(rec.amount)}${rec.voucherNo ? ` (${esc(rec.voucherNo)})` : ''}${cb ? '' : '<span class="sub">paid amount from the expenses</span>'}` : ''}</td>
      <td class="num"><input type="text" name="amount" inputmode="decimal" size="8"${keep(bill)}></td>
      <td class="num"><input type="text" name="paid" inputmode="decimal" size="8" placeholder="same"${keep(rec ? Number(rec.amount) : '')} ${rec && !cb ? 'disabled' : ''}></td>
      <td class="num lm-late"></td>
      <td class="num"><input type="text" name="units" inputmode="numeric" size="6" ${rec ? 'disabled' : ''}></td>
      <td><input type="date" name="paidOn" ${rec ? 'disabled' : ''}></td>
      <td><select name="mode" ${rec ? 'disabled' : ''}><option value="bank">Bank / NEFT</option><option value="cheque">Cheque</option><option value="cash">Cash</option><option value="upi">UPI</option></select></td>
      <td><input type="text" name="ref" size="10" maxlength="60"${rec ? (cb ? keep(rec.payRef || '') : ' disabled') : ''}></td></tr>`;
  }).join('');
  const late = data.register.filter((e) => e.status === 'approved' && e.liftTag?.lift === g && e.liftTag?.kind === 'Electricity' && Number(e.liftTag?.late) > 0);
  $('#lm-late-sum').innerHTML = late.length ? `<strong>Paid more for late payment so far (${esc(liftLabel(g))}): ₹ ${rs.format(Math.round(late.reduce((t, e) => t + Number(e.liftTag.late), 0)))}</strong> in ${late.length} bill${late.length === 1 ? '' : 's'}.` : '';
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
    if (p.paid) tr.querySelector('[name=paid]').value = p.paid;
    if (p.units) tr.querySelector('[name=units]').value = p.units;
    if (p.paidOn) tr.querySelector('[name=paidOn]').value = p.paidOn;
    if (p.ref) tr.querySelector('[name=ref]').value = p.ref;
    n++;
  }
  ctx.setMsg($('#lm-form'), `${n} month${n === 1 ? '' : 's'} filled from the paste${out ? `; ${out} outside the months listed (widen From / To)` : ''}.`, true);
  lmTotal();
}
const num = (v) => Number(String(v || '').replace(/[₹,\s]/g, '')) || 0;
/** New bills: amount = the bill amount, paid = what was paid (the bill amount when left blank). */
function readRows() {
  return $$('#lm-rows tr[data-m]').filter((tr) => !tr.classList.contains('lm-done')).map((tr) => {
    const amount = num(tr.querySelector('[name=amount]').value);
    return { month: tr.dataset.m, amount, paid: num(tr.querySelector('[name=paid]').value) || amount,
      units: Number(String(tr.querySelector('[name=units]').value).replace(/[,\s]/g, '')) || 0, paidOn: tr.querySelector('[name=paidOn]').value,
      mode: tr.querySelector('[name=mode]').value, ref: tr.querySelector('[name=ref]').value.trim() };
  }).filter((r) => r.amount > 0);
}
/** 4.15.0: bills already recorded whose bill amount, amount paid or cheque no. was changed in the grid. */
function readChanges() {
  return $$('#lm-rows tr.lm-done[data-id]:not(.lm-wait)').map((tr) => {
    const v = (n) => tr.querySelector(`[name=${n}]`), cb = tr.dataset.cb === '1';
    const bill = num(v('amount').value), paid = cb ? num(v('paid').value) : num(v('paid').dataset.was), ref = cb ? v('ref').value.trim() : '';
    const changed = bill !== num(v('amount').dataset.was) || (cb && (paid !== num(v('paid').dataset.was) || ref !== (v('ref').dataset.was || '')));
    return changed ? { id: tr.dataset.id, month: tr.dataset.m, cb, amount: bill, paid, ref } : null;
  }).filter(Boolean);
}
function lmTotal() {
  for (const tr of $$('#lm-rows tr[data-m]:not(.lm-wait)')) {
    const bill = num(tr.querySelector('[name=amount]').value), paid = num(tr.querySelector('[name=paid]').value) || bill, d = Math.round(paid - bill);
    tr.querySelector('.lm-late').innerHTML = bill && d ? `<span class="${d > 0 ? 'la-late' : ''}">${d > 0 ? '+' : '−'} ${rs.format(Math.abs(d))}</span>` : '';
  }
  const rows = readRows(), ch = readChanges(), late = [...rows, ...ch].reduce((s, r) => s + Math.max(0, r.paid - r.amount), 0);
  $('#lm-total').textContent = [rows.length ? `${rows.length} bills, ₹ ${rs.format(Math.round(rows.reduce((s, r) => s + r.paid, 0)))} paid` : '',
    ch.length ? `${ch.length} correction${ch.length === 1 ? '' : 's'}` : '', late ? `₹ ${rs.format(Math.round(late))} more for late payment` : ''].filter(Boolean).join(' · ');
}

/** 4.17.0: the lift's point of contact: each bill goes to the committee for approval (no matching, no corrections). */
async function submitBills(f, g, rows, consumer) {
  const why = await askApproval({ title: `Send ${rows.length} MSEB bill${rows.length === 1 ? '' : 's'} of the ${liftLabel(g)} for approval`,
    facts: [['Months', `${rows[0].month} to ${rows[rows.length - 1].month}`], ['Total paid', `₹ ${rs.format(Math.round(rows.reduce((s, r) => s + r.paid, 0)))}`]],
    action: 'Send for approval', note: 'The committee checks each against the bank and approves it.' });
  if (!why) return;
  await ctx.busy($('#lm-save'), async () => {
    try {
      const { F, db } = ctx.fb, me = ctx.me(), uid = ctx.uid(), label = liftLabel(g);
      for (const p of rows) {
        const date = p.paidOn || monthEnd(p.month);
        const mon = new Date(`${p.month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
        const ref = await F.addDoc(F.collection(db, 'expenses'), {
          date, month: date.slice(0, 7), fy: fyOf(date), amount: Math.round(p.paid * 100) / 100, category: 'Lift electricity (MSEB)', payee: 'MSEDCL',
          description: `${label} MSEB bill for ${mon}${consumer ? `, consumer no. ${consumer}` : ''}${p.units ? `, ${p.units} units` : ''}${lateWords(p.amount, p.paid)}`.slice(0, 500),
          billNo: '', paidBy: 'society', payMode: p.mode, payRef: p.mode === 'cash' ? '' : p.ref.slice(0, 60), files: [], liftTag: msebTag(g, p.month, p.amount, p.paid), origin: `liftmseb:${g}:${p.month}`,
          status: 'submitted', submittedBy: uid, submittedByName: me?.name || '', submittedByRole: me?.role || '', submittedAt: F.serverTimestamp() });
        await F.addDoc(F.collection(db, 'expenses', ref.id, 'log'), { action: 'entered by the lift’s point of contact', text: `${label}, ${mon}: ${why}`.slice(0, 300), by: uid, byName: me?.name || '', at: F.serverTimestamp() });
      }
      await auditNow(ctx.fb, { action: 'lift.mseb', count: rows.length, amount: Math.round(rows.reduce((s, p) => s + p.paid, 0)),
        detail: `${label} MSEB bills ${rows[0].month} to ${rows[rows.length - 1].month} sent for approval by the point of contact (${why})`.slice(0, 500) }).catch(() => {});
      ctx.setMsg(f, `${rows.length} bill${rows.length === 1 ? '' : 's'} sent for approval.`, true);
      await renderLiftAccount(true);
      listMonths();
    } catch (err) { ctx.setMsg(f, esc(ctx.errorText(err))); }
  });
}
async function saveBills(ev) {
  ev.preventDefault();
  const f = ev.currentTarget, g = $('#la-lift').value, rows = readRows(), changes = readChanges();
  if (!rows.length && !changes.length) return ctx.setMsg(f, 'Type at least one bill amount.');
  const zero = changes.filter((c) => !(c.amount > 0) || !(c.paid > 0));
  if (zero.length) return ctx.setMsg(f, `Type the bill amount and the amount paid for ${zero.map((c) => c.month).join(', ')}.`);
  const odd = [...rows, ...changes].filter((r) => r.paid > r.amount * 1.5 + 100);
  if (odd.length && !confirm(`The amount paid is much more than the bill for ${odd.map((r) => r.month).join(', ')}. If it includes an earlier month’s unpaid bill, enter that month separately. Save anyway?`)) return;
  const today_ = today();
  const bad = rows.filter((r) => r.paidOn && r.paidOn > today_);
  if (bad.length) return ctx.setMsg(f, `A payment date is in the future: ${bad.map((r) => r.month).join(', ')}.`);
  const consumer = f.consumer.value.trim();
  if (limited()) return submitBills(f, g, rows, consumer);
  const used = new Set();
  // the payment in the bank (or the expenses) is the amount paid, so that is what is matched
  const plan = rows.map((r) => { const m = matchOf({ ...r, amount: r.paid }, data.register, used, g); if (m) used.add(m.id); return { ...r, match: m }; });
  const tagN = plan.filter((p) => p.match).length, newN = plan.length - tagN;
  const late = [...plan, ...changes].reduce((s, r) => s + Math.max(0, r.paid - r.amount), 0);
  const all = [...plan, ...changes].map((r) => r.month).sort();
  const why = await askApproval({ title: plan.length ? `Record ${plan.length} MSEB bill${plan.length === 1 ? '' : 's'} of the ${liftLabel(g)}` : `Correct ${changes.length} MSEB bill${changes.length === 1 ? '' : 's'} of the ${liftLabel(g)}`,
    facts: [['Months', `${all[0]} to ${all[all.length - 1]}`], ...(plan.length ? [['Total paid', `₹ ${rs.format(Math.round(plan.reduce((s, p) => s + p.paid, 0)))}`],
      ['Added as expenses', String(newN)], ['Already in the expenses, tagged', tagN ? `${tagN}: ${plan.filter((p) => p.match).slice(0, 6).map((p) => `${p.month} → ${p.match.voucherNo || p.match.date}`).join(', ')}` : '0']] : []),
      ...(changes.length ? [['Bills already recorded, corrected', `${changes.length}: ${changes.slice(0, 6).map((c) => `${c.month} bill ₹${rs.format(c.amount)}, paid ₹${rs.format(c.paid)}`).join('; ')}`]] : []),
      ...(late ? [['Paid more for late payment', `₹ ${rs.format(Math.round(late))}`]] : [])],
    action: plan.length ? 'Record them' : 'Correct them', note: 'They count in the Lift account as this lift’s electricity, at the amount paid. Check the amounts against the MSEB bills and the cheques first.' });
  if (!why) return;
  await ctx.busy($('#lm-save'), async () => {
    try {
      const { F, db } = ctx.fb, me = ctx.me(), uid = ctx.uid();
      if (consumer && consumer !== consumers[g]) {
        consumers = { ...consumers, [g]: consumer }; addSavedMeters(consumers);
        await F.setDoc(F.doc(db, 'settings', 'liftAccount'), { consumers }, { merge: true }).catch(() => {});
      }
      const label = liftLabel(g);
      for (let i = 0; i < plan.length; i += 150) {
        const b = F.writeBatch(db);
        for (const p of plan.slice(i, i + 150)) {
          if (p.match) {
            // the payment already in the expenses is what was paid; the bill amount goes in the lift tag
            const tag = msebTag(g, p.month, p.amount, Number(p.match.amount));
            b.update(F.doc(db, 'expenses', p.match.id), { liftTag: tag, liftTaggedBy: uid, liftTaggedByName: me?.name || '', liftTaggedAt: F.serverTimestamp() });
            continue;
          }
          const tag = msebTag(g, p.month, p.amount, p.paid);
          const date = p.paidOn || monthEnd(p.month);
          const mon = new Date(`${p.month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
          const ref = F.doc(F.collection(db, 'expenses'));
          b.set(ref, {
            date, month: date.slice(0, 7), fy: fyOf(date), amount: Math.round(p.paid * 100) / 100, category: 'Lift electricity (MSEB)', payee: 'MSEDCL',
            description: `${label} MSEB bill for ${mon}${consumer ? `, consumer no. ${consumer}` : ''}${p.units ? `, ${p.units} units` : ''}${lateWords(p.amount, p.paid)}`.slice(0, 500),
            billNo: '', paidBy: 'society', payMode: p.mode, payRef: p.mode === 'cash' ? '' : p.ref.slice(0, 60), behalfName: '', adjustedUnit: '',
            voucherNo: '', voucherState: f.vouchers.value, voucherWith: '', cashBookRef: `Lift MSEB bills (${why})`.slice(0, 80), origin: `liftmseb:${g}:${p.month}`, files: [],
            liftTag: tag, source: 'cashbook', status: 'approved', submittedBy: uid, submittedByName: me?.name || '', submittedByRole: me?.role || '', submittedAt: F.serverTimestamp()
          });
          b.set(F.doc(F.collection(db, 'expenses', ref.id, 'log')), { action: 'recorded from the lift’s MSEB bills', text: `${label}, ${mon}: ${why}`.slice(0, 300), by: uid, byName: me?.name || '', at: F.serverTimestamp() });
        }
        await b.commit();
      }
      // 4.15.0: corrections of bills already recorded
      for (let i = 0; i < changes.length; i += 150) {
        const b = F.writeBatch(db);
        for (const c of changes.slice(i, i + 150)) {
          const e = data.register.find((x) => x.id === c.id);
          const tag = { ...msebTag(g, c.month, c.amount, c.paid), ...(e.liftTag?.month && e.liftTag.month !== c.month ? { month: e.liftTag.month } : {}) };
          const mon = new Date(`${c.month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
          if (c.cb) {
            b.update(F.doc(db, 'expenses', c.id), { amount: Math.round(c.paid * 100) / 100, payRef: e.payMode === 'cash' ? '' : c.ref.slice(0, 60),
              description: `${stripLate(e.description)}${lateWords(c.amount, c.paid)}`.slice(0, 500), liftTag: tag, updatedAt: F.serverTimestamp() });
          } else {
            b.update(F.doc(db, 'expenses', c.id), { liftTag: tag, liftTaggedBy: uid, liftTaggedByName: me?.name || '', liftTaggedAt: F.serverTimestamp() });
          }
          b.set(F.doc(F.collection(db, 'expenses', c.id, 'log')), { action: 'corrected from the lift’s MSEB bills',
            text: `${label}, ${mon}: bill ₹${rs.format(c.amount)}, paid ₹${rs.format(c.paid)}${c.cb && Number(e.amount) !== c.paid ? ` (was ₹${rs.format(e.amount)})` : ''}. ${why}`.slice(0, 300), by: uid, byName: me?.name || '', at: F.serverTimestamp() });
        }
        await b.commit();
      }
      await auditNow(ctx.fb, { action: 'lift.mseb', count: plan.length + changes.length, amount: Math.round(plan.reduce((s, p) => s + p.paid, 0)),
        detail: `${label} MSEB bills ${all[0]} to ${all[all.length - 1]}: ${newN} recorded, ${tagN} already in the expenses tagged, ${changes.length} corrected${late ? `; ₹${rs.format(Math.round(late))} more paid for late payment` : ''} (${why})`.slice(0, 500) }).catch(() => {});
      ctx.setMsg(f, [plan.length ? `${newN} bill${newN === 1 ? '' : 's'} recorded${tagN ? `, ${tagN} already in the expenses tagged for the lift` : ''}` : '',
        changes.length ? `${changes.length} corrected` : ''].filter(Boolean).join('; ') + '.', true);
      await renderLiftAccount(true);
      listMonths();
    } catch (err) { ctx.setMsg(f, esc(ctx.errorText(err))); }
  });
}
