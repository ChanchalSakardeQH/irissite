// 4.5.0: Defaulters under the MCS Act, 1960 (Chapter XIII-B, housing societies), and who may sit on the committee.
//
// Section 154B-1(11): a "defaulter" is a member, flat owner or occupier who fails to pay the dues of the society within
// three months from the date of service of the bill or notice, or the due date of payment, whichever is later.
// Section 154B-1(12): "dues" are amounts payable to the society and demanded by it in writing (bill or notice), based
// on the Act, the rules or the bye-laws. Section 154B-23(1)(i): no person is eligible to be appointed, nominated,
// elected or co-opted to the committee, or to continue on it, if he is a defaulter of any society; under 154B-23(2) a
// committee member who becomes one ceases to be a member of the committee. Bombay High Court (Sameer Lalit Kanodia v.
// State of Maharashtra, 25 November 2026): the default occurs by itself once dues demanded in writing stay unpaid for three
// months; disputing them or pending recovery does not avoid it; eligibility is judged on the date that matters (the last
// date for nominations), and paying afterwards does not cure it.
// References: MCS Act 1960, Chapter XIII-B inserted by Mah. Act No. XXIII of 2019 (Gazette 23 July 2019, in force from
// 9 March 2019); Sameer Lalit Kanodia v. State of Maharashtra & Ors., WP 15657 of 2026 with WP 15658 of 2026, Bombay
// High Court, Sandeep V. Marne, J., 25 November 2026, 2026:BHC-AS:46387 (paras 6–8, 16, 18–19).
//
// Written demands counted: the bills made on this website (bill date, or the due date when later), the demand notices
// prepared here and marked as sent (registered post number or outward number; due = letter date + the days given), and
// demands served before this website, recorded by the committee (demandsServed/{id}).
// Unpaid part of a demand on a date = the smaller of (the amount demanded − what was received after it) and (the
// balance then − what was charged after it); money received pays the oldest dues first.
import { esc } from './data.js';
import { addDays, todayIST } from './billing-core.js';
import { loadAllLedgers } from './accounts.js';
import { auditNow } from './audit.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const rs = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const amt = (n) => `₹ ${rs.format(Math.round(n || 0))}`;
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
const secs = (t) => t?.seconds ?? (t?.toDate ? t.toDate().getTime() / 1000 : 0);
/** The same day three months later (31 Jan → 30 Apr). */
export function plusMonths(iso, n = 3) {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  const t = new Date(Date.UTC(y, m - 1 + n, Math.min(d, last)));
  return t.toISOString().slice(0, 10);
}
const later = (a, b) => (a && b ? (a > b ? a : b) : a || b);

/** Every written demand of each unit: { unitId: [{ kind, label, date, due, amount, at }] }. */
export function demandsByUnit({ bills = [], runs = [], served = [], demandBills = [] }) {
  const out = {};
  const add = (unitId, d) => { if (unitId && d.amount > 0 && d.date) (out[unitId] ??= []).push(d); };
  for (const b of bills) {
    // The amount as first demanded (a charge later taken off the bill comes back as a credit in the ledger).
    const removed = (b.revisions || []).reduce((s, r) => s + (Number(r.amount) || 0), 0);
    add(b.unitId, { kind: 'bill', label: `Bill ${b.billNo || ''}`.trim(), date: b.billDate, due: later(b.billDate, b.dueDate), amount: r2((Number(b.total) || 0) - removed), at: secs(b.createdAt) });
  }
  for (const r of runs) {
    for (const u of r.units || []) {
      const ref = u.regPost || (r.recorded || {})[u.unitId];
      if (!ref) continue;   // prepared but not marked as sent
      add(u.unitId, { kind: 'notice', label: `${r.title || 'Demand notice'} (${u.regPost ? `Regd. post ${u.regPost}` : `outward ${ref}`})`, date: r.letterDate, due: addDays(r.letterDate, Number(r.days) || 0), amount: r2(u.amount) });
    }
  }
  // 4.12.0: demand bills (the dues demanded; the interest warning is not a demand)
  for (const d of demandBills) add(d.unitId, { kind: 'demand', label: `Demand bill ${d.billNo || ''}`.trim(), date: d.billDate, due: later(d.billDate, d.payBy), amount: r2(d.dues) });
  for (const s of served) {
    if (s.withdrawn) continue;
    for (const [unitId, v] of Object.entries(s.units || {})) {
      add(unitId, { kind: 'served', label: `${s.label || 'Demand'}${s.mode ? ` (${s.mode}${v.ref ? ` ${v.ref}` : ''})` : v.ref ? ` (${v.ref})` : ''}`, date: s.date, due: later(s.date, s.payBy), amount: r2(v.amount) });
    }
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => a.date.localeCompare(b.date));
  return out;
}

/** A unit's ledger balance on a date (all entries up to and including it). */
export function balanceOn(ledger, date) {
  return r2((ledger || []).filter((e) => e.date <= date).reduce((s, e) => s + (Number(e.debit) || 0) - (Number(e.credit) || 0), 0));
}

/** What is still unpaid of one demand on a date. */
export function unpaidOf(d, ledger, asOn) {
  const after = (e) => e.date <= asOn && (e.date > d.date || (d.kind === 'bill' && e.date === d.date && e.kind !== 'bill' && secs(e.createdAt) > (d.at || Infinity)));
  let received = 0, charged = 0;
  for (const e of ledger || []) {
    if (!after(e)) continue;
    if (e.kind === 'reversal') received -= Number(e.debit) || 0;          // a receipt cancelled
    else if (e.kind !== 'opening') charged += Number(e.debit) || 0;        // charged after the demand (the opening balance is not new)
    if (e.kind !== 'opening') received += Number(e.credit) || 0;
  }
  const byDemand = d.amount - received, byBalance = balanceOn(ledger, asOn) - charged;
  return r2(Math.max(0, Math.min(byDemand, byBalance)));
}

/**
 * The unit's position on a date: defaulter (a demand whose three months have passed, still unpaid), the worst such
 * demand, and the next demand that will make it a defaulter if not paid.
 */
export function statusOf(demands, ledger, asOn, min = 1) {
  const list = (demands || []).filter((d) => d.date <= asOn).map((d) => ({ ...d, from: addDays(plusMonths(d.due, 3), 1), unpaid: unpaidOf(d, ledger, asOn) }));
  const over = list.filter((d) => d.from <= asOn && d.unpaid >= min).sort((a, b) => b.unpaid - a.unpaid || a.from.localeCompare(b.from));
  const soon = list.filter((d) => d.from > asOn && d.unpaid >= min).sort((a, b) => a.from.localeCompare(b.from))[0] || null;
  const first = over.length ? over.reduce((m, d) => (d.from < m.from ? d : m)) : null;
  // A demand older than the unit's ledger: payments made between it and the opening balance are not in the ledger.
  const start = (ledger || [])[0]?.date || '';
  // Flagged when the unit is a defaulter only through such demands.
  const check = over.length && start && over.every((d) => d.date < start) ? start : '';
  return { defaulter: over.length > 0, worst: over[0] || null, since: first?.from || '', soon, balance: balanceOn(ledger, asOn), demands: list.length, check };
}

export function allStatus({ units, ledgers, demands, asOn, min = 1 }) {
  return units.filter((u) => u.active !== false).map((u) => ({ u, ...statusOf(demands[u.id], ledgers[u.id], asOn, min) }));
}

/* ---------------- the page ---------------- */

let ctx = null, data = null, proposed = [], eligCache = [], admins = [];
export function initDefaulters(c) {
  ctx = c;
  $('#df-date').value = todayIST();
  $('#df-date').addEventListener('change', render);
  $('#df-print').addEventListener('click', () => { document.body.classList.add('printing-df'); window.print(); setTimeout(() => document.body.classList.remove('printing-df'), 500); });
  $('#df-csv').addEventListener('click', downloadCsv);
  $('#df-add').addEventListener('click', addProposed);
  $('#df-elig').addEventListener('click', (e) => { const b = e.target.closest('[data-df-del]'); if (b) { proposed.splice(+b.dataset.dfDel, 1); renderElig(); } });
  $('#ds-form').addEventListener('submit', saveServed);
  $('#ds-list').addEventListener('click', (e) => { const b = e.target.closest('[data-ds-withdraw]'); if (b) withdrawServed(b.dataset.dsWithdraw, b); });
  $('#ds-list-units').addEventListener('click', listServedUnits);
}

async function load() {
  const { F, db } = ctx.fb;
  const units = ctx.units();
  const [ledgers, billSnap, runSnap, srvSnap, admSnap, dbSnap] = await Promise.all([
    loadAllLedgers(ctx.fb, units),
    F.getDocs(F.collection(db, 'bills')),
    F.getDocs(F.collection(db, 'noticeRuns')).catch(() => ({ docs: [] })),
    F.getDocs(F.collection(db, 'demandsServed')).catch(() => ({ docs: [] })),
    F.getDocs(F.collection(db, 'admins')).catch(() => ({ docs: [] })),
    F.getDocs(F.collection(db, 'demandBills')).catch(() => ({ docs: [] }))
  ]);
  admins = admSnap.docs.map((d) => ({ uid: d.id, ...d.data() }));
  const served = srvSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  data = { units, ledgers, served, demands: demandsByUnit({ bills: billSnap.docs.map((d) => d.data()), runs: runSnap.docs.map((d) => ({ id: d.id, ...d.data() })), served, demandBills: dbSnap.docs.map((d) => d.data()) }) };
  return data;
}

/** 4.13.0: the units that are defaulters on a date (for the voter roll of a general body meeting). */
export async function defaulterUnits(fb, units, asOn) {
  const { F, db } = fb;
  const [ledgers, billSnap, runSnap, srvSnap, dbSnap] = await Promise.all([
    loadAllLedgers(fb, units),
    F.getDocs(F.collection(db, 'bills')),
    F.getDocs(F.collection(db, 'noticeRuns')).catch(() => ({ docs: [] })),
    F.getDocs(F.collection(db, 'demandsServed')).catch(() => ({ docs: [] })),
    F.getDocs(F.collection(db, 'demandBills')).catch(() => ({ docs: [] }))
  ]);
  const demands = demandsByUnit({ bills: billSnap.docs.map((d) => d.data()), runs: runSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    served: srvSnap.docs.map((d) => ({ id: d.id, ...d.data() })), demandBills: dbSnap.docs.map((d) => d.data()) });
  return new Set(allStatus({ units, ledgers, demands, asOn }).filter((r) => r.defaulter).map((r) => r.u.id));
}

export async function loadDefaulters() {
  $('#df-list').innerHTML = '<p class="muted">Reading the bills, notices and every unit’s ledger…</p>';
  await load();
  render();
}

const unitName = (u) => esc(u.name || '');
function render() {
  if (!data) return;
  const asOn = $('#df-date').value || todayIST();
  const rows = allStatus({ ...data, asOn });
  const def = rows.filter((r) => r.defaulter).sort((a, b) => b.worst.unpaid - a.worst.unpaid);
  const soon = rows.filter((r) => !r.defaulter && r.soon).sort((a, b) => a.soon.from.localeCompare(b.soon.from));
  const noDemand = rows.filter((r) => !r.demands && r.balance >= 1);
  $('#df-sum').innerHTML = `As on <strong>${dmy(asOn)}</strong>: <strong>${def.length}</strong> defaulter${def.length === 1 ? '' : 's'} of ${rows.length} units, owing ${amt(def.reduce((s, r) => s + r.worst.unpaid, 0))} demanded over three months ago;
    ${soon.length} more will be defaulters if they do not pay in time${noDemand.length ? `; ${noDemand.length} unit${noDemand.length === 1 ? ' has' : 's have'} dues but no written demand recorded (not defaulters until one is served)` : ''}.`;
  $('#df-print-head').textContent = `Defaulters under Section 154B-1(11) and 154B-23(1)(i) of the MCS Act, 1960 · as on ${dmy(asOn)} · printed ${new Date().toLocaleDateString('en-IN')}`;
  $('#df-list').innerHTML = def.length ? `<div class="table-scroll"><table class="df-table"><thead><tr><th>Unit</th><th>Member (as in the Society’s records)</th><th>Defaulter since</th><th>Written demand</th><th class="num">Demanded</th><th class="num">Still unpaid of it</th><th class="num">Balance now</th></tr></thead><tbody>
    ${def.map((r) => `<tr><td><a href="#unitfile/${esc(r.u.id)}">${esc(r.u.unit)}</a><span class="sub">${esc(r.u.type || '')}</span></td><td>${unitName(r.u)}</td><td>${dmy(r.since)}</td>
      <td>${esc(r.worst.label)}<span class="sub">served ${dmy(r.worst.date)}${r.worst.due !== r.worst.date ? `, due ${dmy(r.worst.due)}` : ''}; three months ended ${dmy(addDays(r.worst.from, -1))}</span></td>
      <td class="num">${amt(r.worst.amount)}</td><td class="num"><strong>${amt(r.worst.unpaid)}</strong>${r.check ? `<span class="sub df-warn">check payments ${dmy(r.worst.date)}–${dmy(r.check)}</span>` : ''}</td><td class="num">${amt(r.balance)}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="muted">No defaulters on this date.</p>';
  $('#df-soon').innerHTML = soon.length ? `<div class="table-scroll"><table class="df-table"><thead><tr><th>Unit</th><th>Member</th><th>Defaulter from</th><th>Written demand</th><th class="num">To pay before then</th></tr></thead><tbody>
    ${soon.map((r) => `<tr><td>${esc(r.u.unit)}</td><td>${unitName(r.u)}</td><td>${dmy(r.soon.from)}</td><td>${esc(r.soon.label)}<span class="sub">served ${dmy(r.soon.date)}</span></td><td class="num">${amt(r.soon.unpaid)}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="muted">None.</p>';
  $('#df-nodemand').innerHTML = noDemand.length ? `<p class="small-note">${noDemand.map((r) => `${esc(r.u.unit)} (${amt(r.balance)})`).join(', ')}</p>` : '<p class="muted small-note">None.</p>';
  renderElig();
  renderServed();
}

/* --- eligibility for the committee --- */
const byUnit = (id) => (data?.units || []).find((u) => u.id === id);
function committeeNow() {
  return (admins.length ? admins : ctx.committee() || []).filter((x) => x.active !== false && x.kind !== 'staff' && x.kind !== 'webadmin')
    .map((x) => ({ name: x.name || x.email || '', unitId: x.unit || '', role: x.role || 'Committee member', present: true }));
}
function renderElig() {
  if (!data) return;
  const asOn = $('#df-date').value || todayIST();
  const people = [...committeeNow(), ...proposed];
  eligCache = people.map((p) => {
    const u = byUnit(p.unitId);
    const st = u ? statusOf(data.demands[u.id], data.ledgers[u.id], asOn) : null;
    return { ...p, u, st };
  });
  $('#df-elig').innerHTML = people.length ? `<div class="table-scroll"><table class="df-table"><thead><tr><th>Name</th><th>For</th><th>Unit</th><th>Member of the unit in the Society’s records</th><th>Section 154B-23(1)(i)</th><th></th></tr></thead><tbody>
    ${eligCache.map((p, i) => {
      const verdict = !p.u ? `<span class="df-warn">${p.unitId ? 'Unit not found: check that the person is a member' : 'No unit recorded for this person: check their unit'}</span>`
        : p.st.defaulter ? `<span class="df-bad">Not eligible: defaulter since ${dmy(p.st.since)}</span><span class="sub">${amt(p.st.worst.unpaid)} unpaid of ${esc(p.st.worst.label)} (served ${dmy(p.st.worst.date)})${p.present ? '; ceases to be a committee member, 154B-23(2)' : ''}${p.st.check ? `; check the payments made between ${dmy(p.st.worst.date)} and ${dmy(p.st.check)}, which are not in the unit ledger` : ''}</span>`
        : `<span class="df-ok">Not a defaulter of this Society</span>${p.st.soon ? `<span class="sub">becomes one on ${dmy(p.st.soon.from)} unless ${amt(p.st.soon.unpaid)} is paid</span>` : ''}${p.st.balance >= 1 ? `<span class="sub">balance ${amt(p.st.balance)}</span>` : ''}`;
      return `<tr><td>${esc(p.name)}</td><td>${p.present ? esc(p.role) : 'Proposed'}</td><td>${p.u ? esc(p.u.unit) : esc(p.unitId || '—')}</td><td>${p.u ? unitName(p.u) : ''}</td><td>${verdict}</td>
        <td>${p.present ? '' : `<button class="btn btn-small" type="button" data-df-del="${i - committeeNow().length}">Remove</button>`}</td></tr>`;
    }).join('')}</tbody></table></div>` : '<p class="muted">No committee members recorded. Add the people proposed below.</p>';
  $('#df-units').innerHTML = (data.units || []).map((u) => `<option value="${esc(u.unit)}">${esc(u.name || '')}</option>`).join('');
}
function addProposed() {
  const f = $('#df-add-row'), label = f.querySelector('[name=unit]').value.trim(), name = f.querySelector('[name=name]').value.trim();
  const norm = (s) => String(s).toUpperCase().replace(/[\s\-_.]+/g, '');
  const u = (data?.units || []).find((x) => norm(x.unit) === norm(label) || norm(x.id) === norm(label));
  if (!label && !name) return;
  proposed.push({ name: name || u?.name || '', unitId: u ? u.id : label, present: false });
  f.querySelector('[name=unit]').value = ''; f.querySelector('[name=name]').value = '';
  renderElig();
}

function downloadCsv() {
  if (!data) return;
  const asOn = $('#df-date').value || todayIST();
  const rows = allStatus({ ...data, asOn });
  const head = ['Unit', 'Type', 'Member', 'Defaulter', 'Defaulter since', 'Written demand', 'Served on', 'Due', 'Demanded', 'Still unpaid of it', 'Balance', 'Becomes a defaulter on', 'To pay before then'];
  const lines = rows.map((r) => [r.u.unit, r.u.type || '', r.u.name || '', r.defaulter ? 'Yes' : 'No', r.since, r.worst?.label || '', r.worst?.date || '', r.worst?.due || '', r.worst?.amount ?? '', r.worst?.unpaid ?? '', r.balance, r.soon?.from || '', r.soon?.unpaid ?? '']);
  const elig = eligCache.map((p) => [p.u?.unit || p.unitId, '', p.name, p.st?.defaulter ? 'Yes' : p.u ? 'No' : 'Unit not found', p.st?.since || '', `${p.present ? p.role : 'Proposed'} (committee eligibility)`, '', '', '', p.st?.worst?.unpaid ?? '', p.st?.balance ?? '', p.st?.soon?.from || '', p.st?.soon?.unpaid ?? '']);
  const csv = [head, ...lines, [], ['Committee eligibility check'], ...elig].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  ctx.saveBlob(new Blob(['﻿' + csv], { type: 'text/csv' }), `defaulters-${asOn}.csv`).catch((err) => alert(ctx.errorText(err)));
}

/* --- demands served before this website --- */
function renderServed() {
  const list = (data.served || []).filter((s) => !s.withdrawn).sort((a, b) => b.date.localeCompare(a.date));
  $('#ds-list').innerHTML = list.length ? `<ul class="ds-list">${list.map((s) => `<li><strong>${esc(s.label)}</strong>, ${dmy(s.date)}${s.payBy ? ` (pay by ${dmy(s.payBy)})` : ''}${s.mode ? `, ${esc(s.mode)}` : ''}: ${Object.keys(s.units || {}).length} units, ${amt(Object.values(s.units || {}).reduce((t, v) => t + (Number(v.amount) || 0), 0))}<span class="sub">Recorded by ${esc(s.createdByName || '')}${s.reason ? `: ${esc(s.reason)}` : ''}</span>${ctx.can('committee') ? ` <button class="btn btn-small" type="button" data-ds-withdraw="${esc(s.id)}">Withdraw</button>` : ''}</li>`).join('')}</ul>`
    : '<p class="muted small-note">None recorded yet.</p>';
  $('#ds-form').hidden = !ctx.can('committee');
}
function listServedUnits() {
  const f = $('#ds-form'), date = f.date.value;
  if (!date) return ctx.setMsg(f, 'Enter the date the demand was served.');
  const rows = (data.units || []).filter((u) => u.active !== false).map((u) => {
    const led = data.ledgers[u.id] || [], start = led[0]?.date || '9999';
    return { u, amount: date >= start ? balanceOn(led, date) : null };
  });
  $('#ds-units').innerHTML = `<div class="table-scroll"><table class="df-table"><thead><tr><th><input type="checkbox" id="ds-all" aria-label="All" checked></th><th>Unit</th><th>Member</th><th class="num">Amount demanded (₹)</th><th>Regd. post / ref. no.</th></tr></thead><tbody>
    ${rows.map(({ u, amount }) => `<tr data-u="${esc(u.id)}"><td><input type="checkbox" name="pick" ${amount >= 1 ? 'checked' : ''} aria-label="${esc(u.unit)}"></td><td>${esc(u.unit)}</td><td>${unitName(u)}</td>
      <td class="num"><input type="text" name="amount" inputmode="decimal" size="10" value="${amount !== null && amount >= 1 ? Math.round(amount) : ''}" placeholder="${amount === null ? 'from the notice' : ''}"></td><td><input type="text" name="ref" size="14" maxlength="40"></td></tr>`).join('')}</tbody></table></div>
    <p class="small-note muted">The amounts are the balances in the unit ledgers on that date where the ledgers go back that far; for an earlier date, type the amount written on the notice or bill served.</p>`;
  $('#ds-all').addEventListener('change', (e) => $$('#ds-units [name=pick]').forEach((x) => { x.checked = e.target.checked; }));
  $('#ds-pick').hidden = false;
}
async function saveServed(ev) {
  ev.preventDefault();
  const f = ev.currentTarget;
  const units = {};
  for (const tr of $$('#ds-units tr[data-u]')) {
    if (!tr.querySelector('[name=pick]').checked) continue;
    const a = Number(String(tr.querySelector('[name=amount]').value).replace(/[,₹\s]/g, ''));
    if (!(a > 0)) return ctx.setMsg(f, `Enter the amount demanded from ${esc(byUnit(tr.dataset.u)?.unit || tr.dataset.u)}, or untick it.`);
    units[tr.dataset.u] = { amount: r2(a), ref: tr.querySelector('[name=ref]').value.trim().slice(0, 40) };
  }
  const rec = { date: f.date.value, label: f.label.value.trim().slice(0, 80), payBy: f.payBy.value || '', mode: f.mode.value, units };
  if (!rec.date || !rec.label) return ctx.setMsg(f, 'Enter the date and what was served.');
  if (rec.date > todayIST()) return ctx.setMsg(f, 'The date cannot be in the future.');
  if (!Object.keys(units).length) return ctx.setMsg(f, 'Tick the units it was served on.');
  const why = await ctx.askApproval({ title: 'Record a written demand', facts: [['What', rec.label], ['Served on', dmy(rec.date)], ['Units', String(Object.keys(units).length)], ['Total', amt(Object.values(units).reduce((s, v) => s + v.amount, 0))]],
    action: 'Record it', note: 'Units whose demand stays unpaid for three months become defaulters under Section 154B-1(11). Record only demands actually served in writing; keep the copies and postal receipts.' });
  if (!why) return;
  await ctx.busy(ev.submitter || $('button[type=submit]', f), async () => {
    try {
      const { F, db } = ctx.fb;
      await F.addDoc(F.collection(db, 'demandsServed'), { ...rec, reason: why, createdBy: ctx.uid(), createdByName: ctx.me()?.name || '', createdAt: F.serverTimestamp() });
      await auditNow(ctx.fb, { action: 'demand.served', detail: `${rec.label} of ${dmy(rec.date)} recorded for ${Object.keys(units).length} units (${why})`.slice(0, 500) }).catch(() => {});
      ctx.setMsg(f, 'Recorded.', true);
      f.reset(); $('#ds-pick').hidden = true;
      await loadDefaulters();
    } catch (err) { ctx.setMsg(f, esc(ctx.errorText(err))); }
  });
}

async function withdrawServed(id, btn) {
  const s = (data.served || []).find((x) => x.id === id);
  if (!s) return;
  const why = await ctx.askApproval({ title: 'Withdraw a recorded demand', facts: [['What', s.label], ['Served on', dmy(s.date)], ['Units', String(Object.keys(s.units || {}).length)]],
    action: 'Withdraw it', note: 'It stops counting for defaulters. It stays on record with your reason; record it again if a detail was wrong.' });
  if (!why) return;
  await ctx.busy(btn, async () => {
    try {
      const { F, db } = ctx.fb;
      await F.updateDoc(F.doc(db, 'demandsServed', id), { withdrawn: true, withdrawnReason: why, withdrawnBy: ctx.uid(), withdrawnAt: F.serverTimestamp() });
      await auditNow(ctx.fb, { action: 'demand.served', detail: `${s.label} of ${dmy(s.date)} withdrawn (${why})`.slice(0, 500) }).catch(() => {});
      await loadDefaulters();
    } catch (err) { alert(ctx.errorText(err)); }
  });
}

/** One unit's status today (for the committee page): loads only that unit. */
export async function unitStatusNow(fb, unitId) {
  const { F, db } = fb;
  const [led, bills, runs, srv, dbs] = await Promise.all([
    F.getDocs(F.collection(db, 'units', unitId, 'ledger')),
    F.getDocs(F.query(F.collection(db, 'bills'), F.where('unitId', '==', unitId))),
    F.getDocs(F.collection(db, 'noticeRuns')).catch(() => ({ docs: [] })),
    F.getDocs(F.collection(db, 'demandsServed')).catch(() => ({ docs: [] })),
    F.getDocs(F.query(F.collection(db, 'demandBills'), F.where('unitId', '==', unitId))).catch(() => ({ docs: [] }))
  ]);
  const ledger = led.docs.map((d) => d.data()).sort((a, b) => a.date.localeCompare(b.date) || secs(a.createdAt) - secs(b.createdAt));
  const demands = demandsByUnit({ bills: bills.docs.map((d) => d.data()), runs: runs.docs.map((d) => d.data()), served: srv.docs.map((d) => d.data()), demandBills: dbs.docs.map((d) => d.data()) });
  return statusOf(demands[unitId], ledger, todayIST());
}
