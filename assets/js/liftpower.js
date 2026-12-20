// 4.17.0: lift electricity (MSEB) recovered from the units each lift serves, once the General Body decides.
//
// A plan per lift (settings/liftPower.plans[g]) is prepared in advance and switched on only with the General Body's
// resolution. It says:
//   how     'line'     a separate line "Lift Electricity (MSEB, shared)" on the monthly maintenance bill (Option 1), or
//           'separate' separate lift electricity bills (LE/<FY>/nnn) for the lift's units (Option 2);
//   method  'actual'   each MSEB bill shared equally, on the bills of the month after it (lag), or
//           'fixed'    a fixed amount a unit each month, settled once a year against the actual bills;
//   basis   'bill'     the bill amount (late payment charges stay with the Society), or 'paid' (what was paid);
//   from    the first MSEB bill month to recover (bills before it are never recovered).
// What is recovered is recorded as lift expenses (liftExpenses, power: 'actual' | 'fixed' | 'settle'), which the
// monthly bills already share out (computeBill puts them under liftPower), or, with separate: true, which the
// separate lift electricity bills collect. Nothing reaches a member until it is on bills approved as usual.
import { esc } from './data.js';
import { LIFT_GROUPS, liftLabel, liftGroupFor, addMonths, monthLabel, round, financialYear, liftExpenseShare, monthDiff } from './billing-core.js';
import { liftOf, kindOf, monthsBetween } from './liftaccount.js';
import { auditIn } from './audit.js';
import { patchPublic } from './accounts.js';

export const HOW = { line: 'A line in the monthly maintenance bill', separate: 'Separate lift electricity bills' };
export const METHOD = { actual: 'Actual: each month’s MSEB bill shared equally', fixed: 'Fixed amount each month, settled once a year' };
export const BASIS = { bill: 'The bill amount (late payment charges borne by the Society)', paid: 'The amount paid (late payment charges included)' };
export const STATUS = { prepared: 'Prepared (not charged)', on: 'On: being recovered', stopped: 'Stopped' };

export function newPlan(g) {
  return { lift: g, status: 'prepared', how: 'line', method: 'actual', basis: 'bill', from: '', lag: 1, fixed: 0, startMonth: '', resolution: null };
}
const fyOfMonth = (m) => financialYear(`${m}-01`);
const fyEndMonth = (fy) => `${Number(fy.slice(0, 4)) + 1}-03`;
const fyStartMonth = (fy) => `${fy.slice(0, 4)}-04`;
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** The units a lift serves (active), as when its lift expenses are shared. */
export const servedBy = (units, g) => units.filter((u) => u.active !== false && liftGroupFor(u) === g);

/** A lift's MSEB bills in the expenses (approved, of its own meter or tagged for it): bill month, bill amount, paid. */
export function msebBills(g, register, words) {
  return register.filter((e) => e.status === 'approved' && liftOf(e, words) === g
    && (e.liftTag?.kind ? e.liftTag.kind === 'Electricity' : kindOf(`${e.category} ${e.description} ${e.payee}`) === 'Electricity'))
    .map((e) => ({ e, billMonth: e.liftTag?.month || String(e.date).slice(0, 7), paid: r2(e.amount),
      bill: e.liftTag?.bill != null && Number(e.liftTag.late) ? r2(e.liftTag.bill) : r2(e.amount) }))
    .sort((a, b) => a.billMonth.localeCompare(b.billMonth));
}
export const amountOn = (b, basis) => (basis === 'paid' ? b.paid : b.bill);

/** Already recovered: linked to a lift expense (from this or the Lift tab). */
const recovered = (e, liftExp) => Boolean(e.liftExpenseId) || liftExp.some((x) => x.expenseId === e.id && x.status !== 'deleted');

/**
 * Actual method: the MSEB bills not yet recovered, from the plan's first bill month, each with the month whose bills
 * carry it (the bill month + lag, and never a month already billed when it goes on the maintenance bill).
 */
export function actualToRecover({ g, plan, register, liftExp = [], words, lastBilled = '' }) {
  if (!plan?.from) return [];
  const floor = plan.how === 'line' && lastBilled ? addMonths(lastBilled, 1) : '';
  return msebBills(g, register, words).filter((b) => b.billMonth >= plan.from && !recovered(b.e, liftExp))
    .map((b) => { const due = addMonths(b.billMonth, Number(plan.lag) || 1); return { ...b, amount: amountOn(b, plan.basis), target: floor && due < floor ? floor : due }; });
}

/** Fixed method: the months of a financial year still to charge (from the plan's start, after the last bill). */
export function fixedMonths({ plan, fy, lastBilled = '', liftExp = [] }) {
  const first = [fyStartMonth(fy), plan.startMonth || plan.from || '', plan.how === 'line' && lastBilled ? addMonths(lastBilled, 1) : ''].filter(Boolean).sort().pop();
  const done = new Set(liftExp.filter((x) => x.power === 'fixed' && x.lift === plan.lift && x.status !== 'deleted')
    .flatMap((x) => monthsBetween(x.startMonth, addMonths(x.startMonth, Math.max(1, Number(x.instalments) || 1) - 1))));
  return monthsBetween(first, fyEndMonth(fy)).filter((m) => !done.has(m));
}

/** Fixed method: a financial year's actual bills (on the plan's basis) against the fixed amounts charged for it. */
export function settlementFor({ g, plan, register, liftExp = [], words, fy }) {
  const months = new Set(monthsBetween(fyStartMonth(fy), fyEndMonth(fy)));
  const bills = msebBills(g, register, words).filter((b) => months.has(b.billMonth) && (!plan.from || b.billMonth >= plan.from));
  const actual = r2(bills.reduce((t, b) => t + amountOn(b, plan.basis), 0));
  const charged = r2(liftExp.filter((x) => x.power === 'fixed' && x.lift === g && x.fy === fy && x.status !== 'deleted').reduce((t, x) => t + Number(x.amount), 0));
  const done = liftExp.find((x) => x.power === 'settle' && x.lift === g && x.fy === fy && x.status !== 'deleted');
  return { fy, bills: bills.length, actual, charged, diff: r2(actual - charged), done: done || null };
}

/** A lift expense recording what is recovered (the shape of liftExpenses, with power and separate). */
export function recoveryEntry({ g, plan, kind, amount, startMonth, instalments = 1, units, description, expenseId = '', voucherNo = '', fy = '', billMonth = '', uid }) {
  return {
    date: new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10), lift: g, kind: 'Electricity', description, vendor: 'MSEDCL',
    invoiceNo: '', paidRef: '', amount: r2(amount), startMonth, instalments: Math.min(24, Math.max(1, instalments)),
    unitIds: units.map((u) => u.id), status: 'active', power: kind, separate: plan.how === 'separate', basis: plan.basis,
    ...(expenseId ? { expenseId, voucherNo } : {}), ...(fy ? { fy } : {}), ...(billMonth ? { billMonth } : {}),
    resolution: resolutionText(plan.resolution), createdBy: uid
  };
}
export const resolutionText = (r) => (r ? [r.text, r.date ? `dated ${r.date.split('-').reverse().join('/')}` : ''].filter(Boolean).join(', ').slice(0, 200) : '');

/* ---------- separate lift electricity bills (Option 2) ---------- */

/** A unit's shares not yet billed, up to a month: [{ id, month, share, text }]. done: Set of "entryId:month". */
export function separateShares(liftExp, unitId, upTo, done = new Set()) {
  const out = [];
  for (const x of liftExp) {
    if (!x.separate || x.status === 'deleted' || !(x.unitIds || []).includes(unitId)) continue;
    const n = Math.max(1, Number(x.instalments) || 1);
    for (let i = 0; i < n; i++) {
      const m = addMonths(x.startMonth, i);
      if (m > upTo || done.has(`${x.id}:${m}`)) continue;
      const share = liftExpenseShare(x, unitId, m);
      if (share) out.push({ id: x.id, month: m, share, text: x.description || '' });
    }
  }
  return out.sort((a, b) => a.month.localeCompare(b.month));
}

/** The draft rows of a lift electricity bill run: one per unit with something to bill. */
export function liftRunRows({ g, units, liftExp, upTo, done = new Set() }) {
  return servedBy(units, g).map((u) => {
    const items = separateShares(liftExp.filter((x) => x.lift === g), u.id, upTo, done);
    const current = round(items.reduce((t, i) => t + i.share, 0));
    const months = [...new Set(items.map((i) => i.month))];
    return { unitId: u.id, unit: u.unit, name: u.name || '', type: u.type || '', block: u.block || '', items,
      arrears: round(u.balance), current, total: round(u.balance) + current,
      lines: current ? [{ code: 'liftPower', label: `${liftLabel(g)} electricity (MSEB, shared)`, amount: current,
        detail: months.length ? `${monthLabel(months[0])}${months.length > 1 ? ` to ${monthLabel(months[months.length - 1])}` : ''}` : '' }] : [] };
  }).filter((r) => r.current !== 0).sort((a, b) => String(a.unit).localeCompare(String(b.unit), 'en', { numeric: true }));
}

/** Publishes an approved lift electricity run: a bill per unit, in its account (ledger and balance), numbered LE/FY/nnn. */
export async function publishLiftRun(fb, run, rows, { onProgress = () => {} } = {}) {
  const { F, db, auth } = fb;
  const made = [], skipped = [], failed = [];
  // shares already on a published lift electricity bill are not billed again
  const pub = await F.getDocs(F.query(F.collection(db, 'liftBills'), F.where('lift', '==', run.lift))).catch(() => ({ docs: [] }));
  const done = new Set(pub.docs.flatMap((d) => (d.data().items || []).map((i) => `${d.data().unitId}|${i.id}:${i.month}`)));
  const live = rows.filter((r) => { const dup = (r.items || []).some((i) => done.has(`${r.unitId}|${i.id}:${i.month}`)); if (dup) skipped.push(r.unit); return !dup && r.current; });
  if (!live.length) return { made, skipped, failed };
  const fy = financialYear(run.billDate);
  const first = await F.runTransaction(db, async (tx) => {
    const cRef = F.doc(db, 'counters', `lift-${fy}`), c = await tx.get(cRef);
    const n = c.exists() ? Number(c.data().next) || 1 : 1;
    tx.set(cRef, { next: n + live.length });
    return n;
  });
  for (const [k, r] of live.entries()) {
    const billNo = `LE/${fy}/${String(first + k).padStart(3, '0')}`;
    try {
      await F.runTransaction(db, async (tx) => {
        const uRef = F.doc(db, 'units', r.unitId), bRef = F.doc(db, 'liftBills', `${run.id}_${r.unitId}`), pRef = F.doc(db, 'private', 'dues');
        const [uSnap, bSnap, pSnap] = await Promise.all([tx.get(uRef), tx.get(bRef), tx.get(pRef)]);
        if (bSnap.exists()) throw new Error('already published');
        const unit = { id: r.unitId, ...uSnap.data() };
        const before = round(unit.balance), after = round(before + r.current);
        const bill = { runId: run.id, version: run.version, lift: run.lift, liftName: liftLabel(run.lift), unitId: r.unitId, unit: r.unit, name: r.name || '', block: r.block || '',
          billNo, billDate: run.billDate, payBy: run.dueDate, upTo: run.upTo, items: r.items, amount: r.current, arrears: before, total: after,
          lines: r.lines, resolution: run.resolution || '', basis: run.basis || '', publishedAt: F.serverTimestamp(), publishedBy: auth.currentUser.uid };
        const auditId = auditIn(tx, fb, { action: 'bill.lift', unitId: r.unitId, unit: r.unit, amount: r.current, debit: r.current, balanceBefore: before, balanceAfter: after,
          refs: { liftBill: bRef.id }, refNo: billNo, detail: `${liftLabel(run.lift)} electricity bill ${billNo}: ₹${r.current} (${r.lines?.[0]?.detail || ''})` });
        tx.set(bRef, bill);
        tx.set(F.doc(F.collection(db, 'units', r.unitId, 'ledger')), { date: run.billDate, particulars: `Lift electricity bill ${billNo} (${r.lines?.[0]?.detail || ''})`.slice(0, 200), receipt: '',
          debit: r.current, credit: 0, kind: 'liftBill', ref: bRef.id, createdAt: F.serverTimestamp(), createdBy: auth.currentUser.uid });
        tx.update(uRef, { balance: after, auditId, updatedAt: F.serverTimestamp() });
        patchPublic(tx, F, pRef, pSnap, { ...unit, balance: after });
      });
      made.push(r.unit);
    } catch (err) { failed.push({ unit: r.unit, error: err.message || String(err) }); }
    onProgress(k + 1, live.length);
  }
  return { made, skipped, failed };
}

/** One lift electricity bill (A4). head: the society's letterhead (print.js head(site)). */
export function liftBillHTML(b, site, head) {
  const s = site.society || {}, bank = site.bank || {}, fmt = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
  const byMonth = {};
  for (const i of b.items || []) byMonth[i.month] = (byMonth[i.month] || 0) + Number(i.share);
  return `<section class="sheet lift-bill">${head}
    <h2 class="lb-title">Lift Electricity Bill</h2>
    <table class="lb-meta"><tr><td><strong>Bill no.</strong> ${esc(b.billNo)}</td><td><strong>Bill date</strong> ${dmy(b.billDate)}</td><td><strong>Pay by</strong> ${dmy(b.payBy)}</td></tr>
      <tr><td><strong>Unit</strong> ${esc(b.unit)}</td><td colspan="2"><strong>Lift</strong> ${esc(b.liftName || b.lift)}</td></tr></table>
    <table class="lb-lines"><thead><tr><th>Month</th><th>MSEB bill, shared equally by the units the lift serves</th><th class="num">Amount (₹)</th></tr></thead><tbody>
      ${Object.entries(byMonth).sort().map(([m, v]) => `<tr><td>${esc(monthLabel(m))}</td><td>${esc((b.items || []).filter((i) => i.month === m).map((i) => i.text).filter(Boolean).join('; '))}</td><td class="num">${fmt(v)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th colspan="2">This bill</th><th class="num">${fmt(b.amount)}</th></tr>
      <tr><td colspan="2">Balance before this bill${b.arrears < 0 ? ' (credit)' : ''}</td><td class="num">${fmt(b.arrears)}</td></tr>
      <tr><th colspan="2">Total due on your account</th><th class="num">${fmt(b.total)}</th></tr></tfoot></table>
    ${b.resolution ? `<p class="lb-note">Recovered as decided by the General Body: ${esc(b.resolution)}.${b.basis === 'paid' ? ' The amounts include what was paid for late payment.' : ''}</p>` : ''}
    <p class="lb-note">This bill is added to your unit’s account with the Society; one payment can clear it together with the maintenance bill. ${bank.name ? `Pay to ${esc(bank.accountName || s.name || '')}, ${esc(String(bank.name).replace(/[.,\s]+$/, ''))}, A/c ${esc(bank.accountNo || '')}, IFSC ${esc(bank.ifsc || '')}.` : ''}</p>
    <p class="lb-sign">For ${esc(s.name || '')}<br><br>Management Committee</p></section>`;
}

/* ---------- the panel (Expenses → Lift account) ---------- */

let ctx = null, plans = {}, meetingItems = null, state = null;
const $ = (s, el = document) => el.querySelector(s);
const rs = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export function initLiftPower(c) {
  ctx = c;
  $('#lp-body').addEventListener('click', (e) => { const b = e.target.closest('[data-lp]'); if (b) act(b).catch((err) => alert(ctx.errorText(err))); });
  $('#lp-body').addEventListener('change', (e) => { if (e.target.closest('[data-lp-form]')) preview(e.target.closest('[data-lp-form]').dataset.lpForm); });
}

/** data: the Lift account's data ({ register, liftExp, units, liftBills }); words; lastBilled: the last month billed. */
export async function renderLiftPower(data, words, lastBilled) {
  const { F, db } = ctx.fb;
  const s = await F.getDoc(F.doc(db, 'settings', 'liftPower')).catch(() => null);
  plans = s?.exists() ? s.data().plans || {} : {};
  state = { data, words, lastBilled };
  if (ed()) await loadResolutions();
  const box = $('#lp-body');
  box.innerHTML = Object.keys(LIFT_GROUPS).map((g) => card(g)).join('');
  for (const g of Object.keys(LIFT_GROUPS)) preview(g);
}

const ed = () => ctx.can('committee');
function card(g) {
  const p = { ...newPlan(g), ...(plans[g] || {}) }, on = p.status === 'on', can = ed() && !on;
  const opt = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('');
  return `<div class="lp-card lp-${esc(p.status)}" data-lp-card="${esc(g)}">
    <h4>${esc(liftLabel(g))} <span class="lp-status">${esc(STATUS[p.status] || p.status)}</span></h4>
    <form class="form form-grid" data-lp-form="${esc(g)}" onsubmit="return false">
      <label>How it is billed<select name="how" ${can ? '' : 'disabled'}>${opt(HOW, p.how)}</select></label>
      <label>How it is worked out<select name="method" ${can ? '' : 'disabled'}>${opt(METHOD, p.method)}</select></label>
      <label>Amount recovered<select name="basis" ${can ? '' : 'disabled'}>${opt(BASIS, p.basis)}</select></label>
      <label>First MSEB bill month to recover<input type="month" name="from" value="${esc(p.from)}" ${can ? '' : 'disabled'}></label>
      <label class="lp-actual">Charged on the bills of<select name="lag" ${can ? '' : 'disabled'}><option value="1"${Number(p.lag) !== 2 ? ' selected' : ''}>the next month</option><option value="2"${Number(p.lag) === 2 ? ' selected' : ''}>two months later</option></select></label>
      <label class="lp-fixed">Fixed amount a unit a month (₹)<input type="number" name="fixed" min="0" step="1" value="${p.fixed || ''}" ${can ? '' : 'disabled'}></label>
      <label class="lp-fixed">First bill month of the fixed amount<input type="month" name="startMonth" value="${esc(p.startMonth)}" ${can ? '' : 'disabled'}></label>
      ${can ? `<label class="lp-res">General Body resolution (to switch on)<select name="resItem"><option value="">Not voted here: type it</option>${(meetingItems || []).map((i, k) => `<option value="${k}">${esc(i.text)}</option>`).join('')}</select></label>
      <label class="lp-res">Resolution (meeting, date, no.)<input type="text" name="resText" maxlength="160" placeholder="SGM of 25/01/2027, resolution 3"></label>
      <label class="lp-res">Date of the meeting<input type="date" name="resDate"></label>` : ''}
    </form>
    <div class="lp-preview" data-lp-preview="${esc(g)}"></div>
    <p class="small-note">${p.resolution ? `<strong>Resolution:</strong> ${esc(resolutionText(p.resolution))}${p.onBy ? `; switched on by ${esc(p.onByName || '')} (${esc(p.onReason || '')})` : ''}` : 'No General Body resolution yet: this is only prepared. Nothing is charged until it is switched on with the resolution.'}</p>
    <div class="form-actions">${ed() ? `${!on ? `<button class="btn btn-small" type="button" data-lp="save" data-g="${esc(g)}">Save as prepared</button>
      <button class="btn btn-small btn-primary" type="button" data-lp="on" data-g="${esc(g)}">Switch on with the resolution…</button>` : `<button class="btn btn-small" type="button" data-lp="stop" data-g="${esc(g)}">Stop</button>`}` : ''}</div>
    <div data-lp-work="${esc(g)}"></div></div>`;
}
function formPlan(g) {
  const f = $(`[data-lp-form="${g}"]`), saved = { ...newPlan(g), ...(plans[g] || {}) };
  if (!f || saved.status === 'on') return saved;
  return { ...saved, how: f.how.value, method: f.method.value, basis: f.basis.value, from: f.from.value, lag: Number(f.lag.value) || 1, fixed: Number(f.fixed.value) || 0, startMonth: f.startMonth.value };
}

/** What the plan would charge: per unit, from the recorded MSEB bills. */
function preview(g) {
  const p = formPlan(g), { data, words, lastBilled } = state;
  const card_ = $(`[data-lp-card="${g}"]`);
  card_.querySelectorAll('.lp-actual').forEach((x) => (x.hidden = p.method !== 'actual'));
  card_.querySelectorAll('.lp-fixed').forEach((x) => (x.hidden = p.method !== 'fixed'));
  const units = servedBy(data.units, g), n = units.length;
  const box = $(`[data-lp-preview="${g}"]`), work = $(`[data-lp-work="${g}"]`);
  if (!n) { box.innerHTML = '<p class="muted">No units are set as served by this lift.</p>'; work.innerHTML = ''; return; }
  if (!p.from) { box.innerHTML = '<p class="muted">Choose the first MSEB bill month to recover (from the General Body’s decision) to see what each unit would pay.</p>'; work.innerHTML = ''; return; }
  const bills = msebBills(g, data.register, words).filter((b) => b.billMonth >= p.from);
  const avg = bills.length ? bills.reduce((t, b) => t + amountOn(b, p.basis), 0) / bills.length / n : 0;
  if (p.method === 'actual') {
    const todo = actualToRecover({ g, plan: p, register: data.register, liftExp: data.liftExp, words, lastBilled });
    box.innerHTML = `<p>${n} units share each bill equally. ${bills.length ? `From ${esc(monthLabel(p.from))}: ${bills.length} MSEB bill${bills.length === 1 ? '' : 's'} recorded, on average <strong>₹ ${rs(round(avg))} a unit a month</strong>.` : 'No MSEB bill recorded from that month yet.'}</p>
      ${todo.length ? `<div class="table-scroll"><table class="reg-table"><thead><tr><th>MSEB bill month</th><th class="num">Amount (₹)</th><th class="num">Each unit (₹)</th><th>${p.how === 'line' ? 'On the maintenance bills of' : 'For the lift electricity bills of'}</th></tr></thead><tbody>
        ${todo.map((t) => `<tr><td>${esc(monthLabel(t.billMonth))}</td><td class="num">${rs(t.amount)}${t.amount !== t.paid ? `<span class="sub">paid ${rs(t.paid)}</span>` : ''}</td><td class="num">${rs(round(t.amount / n))}</td><td>${esc(monthLabel(t.target))}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
    work.innerHTML = p.status === 'on' && ed() && todo.length ? `<button class="btn btn-small btn-primary" type="button" data-lp="add" data-g="${esc(g)}">Recover these ${todo.length} bill${todo.length === 1 ? '' : 's'}</button>` : '';
  } else {
    const fy = fyOfMonth(new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 7));
    const months = p.fixed ? fixedMonths({ plan: p, fy, lastBilled, liftExp: data.liftExp }) : [];
    const prevFy = `${Number(fy.slice(0, 4)) - 1}-${fy.slice(2, 4)}`;
    const st = settlementFor({ g, plan: p, register: data.register, liftExp: data.liftExp, words, fy: prevFy });
    box.innerHTML = `<p>${n} units. ${bills.length ? `The MSEB bills from ${esc(monthLabel(p.from))} come to about <strong>₹ ${rs(round(avg))} a unit a month</strong> (a guide for the fixed amount).` : ''}
      ${p.fixed ? ` Fixed ₹ ${rs(p.fixed)} a unit a month: ₹ ${rs(p.fixed * n)} a month from the ${n} units.` : ' Set the fixed amount.'}</p>
      ${p.fixed && months.length ? `<p class="small-note">FY ${esc(fy)}: ${months.length} month${months.length === 1 ? '' : 's'} still to charge (${esc(monthLabel(months[0]))} to ${esc(monthLabel(months[months.length - 1]))}).</p>` : ''}
      ${st.charged ? `<p class="small-note">FY ${esc(prevFy)}: charged ₹ ${rs(st.charged)}, actual bills ₹ ${rs(st.actual)} (${st.bills}): ${st.done ? 'settled.' : `<strong>${st.diff >= 0 ? `₹ ${rs(st.diff)} more to recover` : `₹ ${rs(-st.diff)} to give back`}</strong>, about ₹ ${rs(round(Math.abs(st.diff) / n))} a unit.`}</p>` : ''}`;
    work.innerHTML = p.status === 'on' && ed() ? [p.fixed && months.length ? `<button class="btn btn-small btn-primary" type="button" data-lp="fixed" data-g="${esc(g)}" data-fy="${esc(fy)}">Charge the fixed amount for FY ${esc(fy)}</button>` : '',
      st.charged && !st.done && st.diff ? `<button class="btn btn-small" type="button" data-lp="settle" data-g="${esc(g)}" data-fy="${esc(prevFy)}">Settle FY ${esc(prevFy)}</button>` : ''].join(' ') : '';
  }
  if (p.status === 'on' && p.how === 'separate' && ed()) {
    const sep = data.liftExp.filter((x) => x.lift === g && x.separate && x.status !== 'deleted');
    if (sep.length) work.innerHTML += ` <button class="btn btn-small" type="button" data-lp="run" data-g="${esc(g)}">Make the lift electricity bills (draft for approval)…</button>`;
  }
}

async function loadResolutions() {
  if (meetingItems) return meetingItems;
  const { F, db } = ctx.fb;
  meetingItems = [];
  try {
    const ms = await F.getDocs(F.collection(db, 'meetings'));
    for (const d of ms.docs) {
      const m = d.data();
      if (m.status !== 'closed' || m.test) continue;
      const its = await F.getDocs(F.collection(db, 'meetings', d.id, 'items'));
      for (const i of its.docs) {
        const it = i.data();
        if (it.result && (it.result.passed || it.result.winner)) meetingItems.push({ meetingId: d.id, itemId: i.id, date: m.date, text: `${m.kind} of ${m.date.split('-').reverse().join('/')}, item ${it.no}${it.round > 1 ? ` (re-vote)` : ''}: ${it.title}${it.result.winner ? ` → ${it.result.winner}` : ''}` });
      }
    }
  } catch { /* the meetings are optional */ }
  return meetingItems;
}

async function savePlans(next, audit) {
  const { F, db } = ctx.fb;
  await F.setDoc(F.doc(db, 'settings', 'liftPower'), { plans: next, updatedBy: ctx.uid(), updatedAt: F.serverTimestamp() }, { merge: true });
  plans = next;
  await ctx.auditNow(ctx.fb, { action: 'lift.power', detail: audit.slice(0, 500) }).catch(() => {});
}
const describe = (p) => `${HOW[p.how]}; ${METHOD[p.method]}${p.method === 'fixed' ? ` (₹${p.fixed} a unit a month from ${p.startMonth || p.from})` : ''}; ${BASIS[p.basis]}; from the ${monthLabel(p.from)} MSEB bill`;

async function act(b) {
  const g = b.dataset.g, kind = b.dataset.lp, me = ctx.me();
  const p = formPlan(g), { data, words, lastBilled } = state, units = servedBy(data.units, g);
  const msg = (t, ok) => { const el = $(`[data-lp-work="${g}"]`); el.insertAdjacentHTML('beforeend', `<p class="form-msg ${ok ? 'ok' : ''}">${esc(t)}</p>`); };
  if (kind === 'save') {
    if (p.method === 'fixed' && !(p.fixed > 0)) return msg('Give the fixed amount a unit a month.');
    await savePlans({ ...plans, [g]: { ...p, status: 'prepared', savedBy: ctx.uid(), savedByName: me?.name || '' } }, `${liftLabel(g)} electricity recovery prepared: ${describe(p)}`);
    return renderLiftPower(data, words, lastBilled);
  }
  if (kind === 'on') {
    if (!p.from) return msg('Choose the first MSEB bill month to recover.');
    if (p.method === 'fixed' && !(p.fixed > 0)) return msg('Give the fixed amount a unit a month.');
    const f = $(`[data-lp-form="${g}"]`), item = f.resItem.value !== '' ? (meetingItems || [])[Number(f.resItem.value)] : null;
    const resolution = item ? { text: item.text, date: item.date, meetingId: item.meetingId, itemId: item.itemId }
      : f.resText.value.trim().length >= 5 && f.resDate.value ? { text: f.resText.value.trim(), date: f.resDate.value } : null;
    if (!resolution) return msg('Choose the resolution voted in Meetings, or type the resolution and the date of the meeting.');
    const pick = await ctx.askApproval({ title: `Switch on: ${liftLabel(g)} electricity recovered from its ${units.length} units`,
      facts: [['How', HOW[p.how]], ['Worked out', METHOD[p.method] + (p.method === 'fixed' ? `: ₹${p.fixed} a unit a month` : '')], ['Amount', BASIS[p.basis]], ['From', `the ${monthLabel(p.from)} MSEB bill`],
        ['Resolution', resolutionText(resolution)]],
      action: 'Switch on', note: 'Nothing reaches a member until it is on bills reviewed and approved as usual.' });
    if (!pick) return;
    await savePlans({ ...plans, [g]: { ...p, status: 'on', resolution, onBy: ctx.uid(), onByName: me?.name || '', onReason: pick, onAt: new Date().toISOString() } },
      `${liftLabel(g)} electricity recovery switched ON: ${describe(p)}. Resolution: ${resolutionText(resolution)} (${pick})`);
    return renderLiftPower(data, words, lastBilled);
  }
  if (kind === 'stop') {
    const why = await ctx.askApproval({ title: `Stop recovering the ${liftLabel(g)} electricity`, facts: [['Now', describe(p)]], action: 'Stop', note: 'What is already on bills stays. Give the reason (e.g. the General Body’s decision).' });
    if (!why) return;
    await savePlans({ ...plans, [g]: { ...p, status: 'stopped', stoppedBy: ctx.uid(), stoppedReason: why } }, `${liftLabel(g)} electricity recovery stopped: ${why}`);
    return renderLiftPower(data, words, lastBilled);
  }
  const { F, db } = ctx.fb;
  if (!units.length) return msg('No units are set as served by this lift.');
  if (kind === 'add') {
    const todo = actualToRecover({ g, plan: p, register: data.register, liftExp: data.liftExp, words, lastBilled });
    if (!todo.length) return;
    const why = await ctx.askApproval({ title: `Recover ${todo.length} MSEB bill${todo.length === 1 ? '' : 's'} of the ${liftLabel(g)}`,
      facts: [['Bills', todo.map((t) => `${monthLabel(t.billMonth)} ₹${rs(t.amount)} → ${monthLabel(t.target)}`).join('; ')], ['Units', String(units.length)],
        ['Total', `₹ ${rs(todo.reduce((s, t) => s + t.amount, 0))}`], ['On', HOW[p.how]], ['Resolution', resolutionText(p.resolution)]],
      action: 'Recover them', note: p.how === 'line' ? 'Each goes on the maintenance bills of the month shown, which are reviewed and approved as usual.' : 'They go on the next lift electricity bills, which are reviewed and approved like the monthly bills.' });
    if (!why) return;
    for (const t of todo) {
      const entry = recoveryEntry({ g, plan: p, kind: 'actual', amount: t.amount, startMonth: t.target, units, uid: ctx.uid(), expenseId: t.e.id, voucherNo: t.e.voucherNo || '', billMonth: t.billMonth,
        description: `MSEB bill for ${monthLabel(t.billMonth)}${t.amount !== t.paid ? ` (bill amount; ₹${rs(t.paid)} paid)` : ''}` });
      const ref = await F.addDoc(F.collection(db, 'liftExpenses'), { ...entry, createdAt: F.serverTimestamp() });
      await F.updateDoc(F.doc(db, 'expenses', t.e.id), { liftExpenseId: ref.id, recovery: { lift: g, liftName: liftLabel(g), units: units.length, perUnit: round(t.amount / units.length), startMonth: t.target, instalments: 1, separate: p.how === 'separate' } });
    }
    await ctx.auditNow(ctx.fb, { action: 'lift.power', amount: round(todo.reduce((s, t) => s + t.amount, 0)), count: todo.length,
      detail: `${liftLabel(g)} electricity: ${todo.length} MSEB bills recovered from ${units.length} units (${HOW[p.how]}): ${why}`.slice(0, 500) }).catch(() => {});
    return ctx.reload();
  }
  if (kind === 'fixed') {
    const fy = b.dataset.fy, months = fixedMonths({ plan: p, fy, lastBilled, liftExp: data.liftExp });
    if (!months.length) return;
    const amount = p.fixed * units.length * months.length;
    const why = await ctx.askApproval({ title: `Charge ₹${rs(p.fixed)} a unit a month for the ${liftLabel(g)} electricity`,
      facts: [['Months', `${monthLabel(months[0])} to ${monthLabel(months[months.length - 1])} (${months.length})`], ['Units', String(units.length)], ['In all', `₹ ${rs(amount)}`], ['Resolution', resolutionText(p.resolution)]],
      action: 'Charge it', note: 'Settled once a year against the actual MSEB bills.' });
    if (!why) return;
    await F.addDoc(F.collection(db, 'liftExpenses'), { ...recoveryEntry({ g, plan: p, kind: 'fixed', amount, startMonth: months[0], instalments: months.length, units, uid: ctx.uid(), fy,
      description: `Fixed ₹${p.fixed} a unit a month, FY ${fy}` }), createdAt: F.serverTimestamp() });
    await ctx.auditNow(ctx.fb, { action: 'lift.power', amount, detail: `${liftLabel(g)} electricity: fixed ₹${p.fixed} a unit a month, ${months[0]} to ${months[months.length - 1]}, ${units.length} units: ${why}`.slice(0, 500) }).catch(() => {});
    return ctx.reload();
  }
  if (kind === 'settle') {
    const fy = b.dataset.fy, st = settlementFor({ g, plan: p, register: data.register, liftExp: data.liftExp, words, fy });
    if (st.done || !st.diff) return;
    const start = p.how === 'line' && lastBilled ? addMonths(lastBilled, 1) : new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 7);
    const why = await ctx.askApproval({ title: `Settle FY ${fy}: ${liftLabel(g)} electricity`,
      facts: [['Actual MSEB bills', `₹ ${rs(st.actual)} (${st.bills} bills)`], ['Charged (fixed)', `₹ ${rs(st.charged)}`], [st.diff > 0 ? 'To recover' : 'To give back', `₹ ${rs(Math.abs(st.diff))}, about ₹ ${rs(round(Math.abs(st.diff) / units.length))} a unit, on the ${monthLabel(start)} bills`]],
      action: 'Settle', note: 'A difference to give back is shown as a credit (a minus amount) on the bills.' });
    if (!why) return;
    await F.addDoc(F.collection(db, 'liftExpenses'), { ...recoveryEntry({ g, plan: p, kind: 'settle', amount: st.diff, startMonth: start, units, uid: ctx.uid(), fy,
      description: `FY ${fy} settlement: actual ₹${rs(st.actual)} less fixed ₹${rs(st.charged)}` }), createdAt: F.serverTimestamp() });
    await ctx.auditNow(ctx.fb, { action: 'lift.power', amount: st.diff, detail: `${liftLabel(g)} electricity FY ${fy} settled: ₹${st.diff} on the ${start} bills: ${why}`.slice(0, 500) }).catch(() => {});
    return ctx.reload();
  }
  if (kind === 'run') return makeLiftRun(g, p);
}

/** Option 2: a draft of lift electricity bills, in Bills for review (billRuns kind 'lift'), approved like the monthly bills. */
async function makeLiftRun(g, p) {
  const { F, db } = ctx.fb, me = ctx.me(), today = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
  const upTo = prompt('Bill the lift electricity up to which month? (YYYY-MM)', addMonths(today.slice(0, 7), 0));
  if (!upTo || !/^\d{4}-\d{2}$/.test(upTo)) return;
  const pub = await F.getDocs(F.query(F.collection(db, 'liftBills'), F.where('lift', '==', g))).catch(() => ({ docs: [] }));
  const done = new Set(pub.docs.flatMap((d) => (d.data().items || []).map((i) => `${i.id}:${i.month}`)));
  // done is per unit in publishLiftRun; here a share billed for one unit is billed for all of that entry's units
  const rows = liftRunRows({ g, units: state.data.units, liftExp: state.data.liftExp, upTo, done });
  if (!rows.length) return alert('Nothing to bill up to that month.');
  const payBy = prompt('Pay by (YYYY-MM-DD)', new Date(Date.now() + (5.5 * 3600 + 15 * 86400) * 1000).toISOString().slice(0, 10));
  if (!payBy || !/^\d{4}-\d{2}-\d{2}$/.test(payBy)) return;
  const month = today.slice(0, 7);
  const prev = await F.getDocs(F.query(F.collection(db, 'billRuns'), F.where('month', '==', month)));
  const version = prev.docs.filter((d) => d.data().kind === 'lift' && d.data().lift === g).reduce((m, d) => Math.max(m, Number(d.data().version) || 0), 0) + 1;
  const required = await ctx.billApprovers();
  const totals = { units: rows.length, arrears: round(rows.reduce((t, r) => t + r.arrears, 0)), current: round(rows.reduce((t, r) => t + r.current, 0)), total: round(rows.reduce((t, r) => t + r.total, 0)),
    byCode: { liftPower: round(rows.reduce((t, r) => t + r.current, 0)) } };
  const runRef = F.doc(F.collection(db, 'billRuns'));
  await F.setDoc(runRef, { kind: 'lift', lift: g, month, version, status: 'draft', approvals: {}, required, billDate: today, dueDate: payBy, upTo, totals,
    resolution: resolutionText(p.resolution), basis: p.basis, method: p.method, createdBy: ctx.uid(), createdByName: me?.name || '', createdAt: F.serverTimestamp() });
  for (let i = 0; i < rows.length; i += 400) {
    const batch = F.writeBatch(db);
    for (const r of rows.slice(i, i + 400)) batch.set(F.doc(db, 'billRuns', runRef.id, 'bills', r.unitId), r);
    await batch.commit();
  }
  await ctx.auditNow(ctx.fb, { action: 'billrun.draft', refNo: month, count: rows.length,
    detail: `${liftLabel(g)} electricity bills up to ${upTo}, version ${version}: ${rows.length} units, ₹${totals.current}` }).catch(() => {});
  await ctx.openRun(runRef.id);
}
