// 4.21.0: checking the receipts already made: possible duplicates, and receipts not found in the bank.
//
// Possible duplicates: receipts with the same UTR / reference (cheque numbers within a unit), or the same unit and
// amount within 5 days (unless both carry different references). Each pair is either marked "both correct" with a
// reason (dupReviews/{pairKey}) or one receipt is cancelled with a reason (the usual cancellation).
// Not found in the bank: receipts (not cash) dated within the period the Bank book covers and more than 15 days old,
// that no bank credit is matched to (directly, or through the member's report it was made for).
import { esc } from './data.js';

const normRef = (r) => String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const dayNo = (d) => new Date(`${d}T00:00:00Z`).getTime() / 864e5;
const isChq = (m) => /cheque|draft/i.test(m || '');
export const pairKey = (a, b) => [a, b].sort().join('_');

/** Pairs of receipts that may be one payment: [{ a, b, why, key }]. reviewed: Set of pair keys marked both correct. */
export function duplicatePairs(payments, reviewed = new Set()) {
  const live = payments.filter((p) => p.status !== 'cancelled');
  const out = new Map();
  const add = (a, b, why) => { const key = pairKey(a.id, b.id); if (!reviewed.has(key) && !out.has(key)) out.set(key, { a: a.date <= b.date ? a : b, b: a.date <= b.date ? b : a, why, key }); };
  const byRef = new Map();
  for (const p of live) {
    const r = normRef(p.reference);
    if (r.length < 6) continue;
    const k = isChq(p.mode) ? `${p.unitId}|${r}` : r;
    (byRef.get(k) || byRef.set(k, []).get(k)).push(p);
  }
  for (const list of byRef.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) add(list[i], list[j], 'Same reference');
  const byUnit = new Map();
  for (const p of live) (byUnit.get(p.unitId) || byUnit.set(p.unitId, []).get(p.unitId)).push(p);
  for (const list of byUnit.values()) {
    list.sort((x, y) => x.date.localeCompare(y.date));
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length && dayNo(list[j].date) - dayNo(list[i].date) <= 5; j++) {
        const a = list[i], b = list[j], ra = normRef(a.reference), rb = normRef(b.reference);
        if (Math.round(a.amount) !== Math.round(b.amount)) continue;
        if (ra.length >= 6 && rb.length >= 6 && ra !== rb) continue;   // two different references: two payments
        add(a, b, 'Same unit and amount within 5 days');
      }
    }
  }
  return [...out.values()].sort((x, y) => y.b.date.localeCompare(x.b.date));
}

/** Receipts not found in the bank: { list, from, to } (the period the Bank book covers, from its first matched entry). */
export function notInBank(payments, bankEntries, claims = [], today, days = 15) {
  const credits = bankEntries.filter((e) => e.type === 'credit');
  if (!credits.length) return { list: [], from: '', to: '' };
  const dates = bankEntries.map((e) => e.date).sort();
  const firstMatched = bankEntries.filter((e) => e.match).map((e) => e.date).sort()[0];
  const from = firstMatched || dates[0], to = dates[dates.length - 1];
  const linked = new Set(), viaClaim = new Set();
  for (const e of bankEntries) {
    if (!e.match) continue;
    for (const id of e.match.ids || [e.match.id]) { if (e.match.kind === 'payment') linked.add(id); if (e.match.kind === 'claim') viaClaim.add(id); }
  }
  const claimPay = new Map(claims.filter((c) => c.paymentId).map((c) => [c.paymentId, c.id]));
  const cutoff = new Date(Date.parse(`${today}T00:00:00Z`) - days * 864e5).toISOString().slice(0, 10);
  const list = payments.filter((p) => p.status !== 'cancelled' && !/^cash$/i.test(p.mode || '') && p.date >= from && p.date <= to && p.date <= cutoff
    && !linked.has(p.id) && !(p.claimId && viaClaim.has(p.claimId)) && !(claimPay.has(p.id) && viaClaim.has(claimPay.get(p.id))))
    .sort((a, b) => b.date.localeCompare(a.date));
  return { list, from, to };
}

/* ---------- the panel (Payments → Check the receipts) ---------- */
let ctx = null, state = { pays: [], pairs: [], nib: { list: [] } };
const $ = (s, el = document) => el.querySelector(s);
const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
const today = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
const recLine = (p) => `<a href="print.html?receipt=${esc(p.id)}" target="_blank" rel="noopener">${esc(p.receiptNo)}</a> · ${esc(p.unit)} · ₹${fmt(p.amount)} · ${dmy(p.date)} · ${esc(p.mode)}${p.reference ? ` ${esc(p.reference)}` : ''}`;

export function initReceiptCheck(c) {
  ctx = c;
  $('#rc-box').addEventListener('toggle', (e) => { if (e.target.open) loadReceiptCheck().catch((err) => { $('#rc-dups').textContent = ctx.errorText(err); }); });
  $('#rc-dups').addEventListener('click', (e) => { const b = e.target.closest('[data-rc]'); if (b) act(b).catch((err) => alert(ctx.errorText(err))); });
}

export async function loadReceiptCheck() {
  const { F, db } = ctx.fb;
  $('#rc-dups').innerHTML = '<p class="muted">Checking every receipt…</p>';
  const [pays, revs, bank, claims] = await Promise.all([
    F.getDocs(F.collection(db, 'payments')).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))),
    F.getDocs(F.collection(db, 'dupReviews')).then((s) => s.docs.map((d) => d.id)).catch(() => []),
    F.getDocs(F.collection(db, 'bankEntries')).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))).catch(() => []),
    F.getDocs(F.collection(db, 'paymentClaims')).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))).catch(() => [])]);
  state = { pays, pairs: duplicatePairs(pays, new Set(revs)), nib: notInBank(pays, bank, claims, today()) };
  render();
}

function render() {
  const { pairs, nib } = state, canCancel = ctx.canDo('cancelReceipts'), canMark = ctx.canDo('recordPayments') || canCancel;
  $('#rc-summary').innerHTML = `<strong>${pairs.length}</strong> possible duplicate${pairs.length === 1 ? '' : 's'} · <strong>${nib.list.length}</strong> receipt${nib.list.length === 1 ? '' : 's'} not found in the bank`;
  $('#rc-dups').innerHTML = pairs.length ? `<div class="table-scroll"><table class="reg-table"><thead><tr><th>Why</th><th>First receipt</th><th>Second receipt</th><th></th></tr></thead><tbody>
    ${pairs.map((x) => `<tr><td>${esc(x.why)}</td><td>${recLine(x.a)}</td><td>${recLine(x.b)}</td><td class="rc-act">
      ${canMark ? `<button class="btn btn-small" type="button" data-rc="both" data-key="${esc(x.key)}">Both are correct…</button>` : ''}
      ${canCancel ? `<button class="btn btn-small" type="button" data-rc="cancel" data-id="${esc(x.b.id)}" data-key="${esc(x.key)}">Cancel ${esc(x.b.receiptNo)}…</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="form-msg ok">No possible duplicates among the receipts.</p>';
  $('#rc-nib').innerHTML = !nib.from ? '<p class="muted">The Bank book is empty: import the bank statements first (Bank book → Import a bank statement).</p>'
    : nib.list.length ? `<p class="small-note">Receipts from ${dmy(nib.from)} to ${dmy(nib.to)} (the period the Bank book covers), more than 15 days old, that no bank credit is matched to. Match them in the Bank book; one that is not in the bank may be a duplicate, a bounced cheque or a wrong date.</p>
      <ul class="rc-list">${nib.list.map((p) => `<li>${recLine(p)}</li>`).join('')}</ul>`
    : `<p class="form-msg ok">Every receipt from ${dmy(nib.from)} to ${dmy(nib.to)} is matched to the bank.</p>`;
}

async function act(b) {
  const { F, db } = ctx.fb, x = state.pairs.find((p) => p.key === b.dataset.key);
  if (!x) return;
  if (b.dataset.rc === 'both') {
    const why = await ctx.askApproval({ title: 'Both receipts are correct', facts: [['First', `${x.a.receiptNo} · ₹${fmt(x.a.amount)} · ${dmy(x.a.date)}`], ['Second', `${x.b.receiptNo} · ₹${fmt(x.b.amount)} · ${dmy(x.b.date)}`], ['Unit', x.a.unit]],
      action: 'Mark as checked', note: 'Say why they are two payments, e.g. “two cheques, for two months”, “both in the bank statement on 05/12”.' });
    if (!why) return;
    await F.setDoc(F.doc(db, 'dupReviews', x.key), { a: x.a.id, b: x.b.id, decision: 'both', reason: why, by: ctx.uid(), byName: ctx.me()?.name || '', at: F.serverTimestamp() });
    await ctx.auditNow(ctx.fb, { action: 'payment.dupCheck', unitId: x.a.unitId, unit: x.a.unit, amount: x.b.amount, refs: { payment: x.b.id }, refNo: `${x.a.receiptNo} / ${x.b.receiptNo}`, reason: why, detail: `${x.why}: both receipts checked and kept` }).catch(() => {});
  } else {
    const why = await ctx.askApproval({ title: `Cancel ${x.b.receiptNo} as a duplicate of ${x.a.receiptNo}`, facts: [['Keep', recLine(x.a).replace(/<[^>]+>/g, '')], ['Cancel', recLine(x.b).replace(/<[^>]+>/g, '')]],
      action: 'Cancel the second receipt', note: 'The unit’s balance goes back up by this amount; the cancellation is in the unit’s ledger and the activity log. To cancel the first one instead, open it in the receipts list.' });
    if (!why) return;
    await ctx.cancelPayment(ctx.fb, x.b.id, `Duplicate of ${x.a.receiptNo}: ${why}`);
  }
  await loadReceiptCheck();
}
