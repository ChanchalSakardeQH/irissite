// 4.22.0: the Bank book as a book of accounts: month-by-month (and year) summary, which unit a credit is likely from,
// what a debit was likely for, and the expenses paid from the bank whose bill is not attached yet.
import { financialYear } from './billing-core.js';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const fyOf = (d) => financialYear(d);

/**
 * Month by month for a list of bank entries (one account for the balances): [{ month, n, inN, in, outN, out,
 * opening, closing, open, noBill }]. The balances are the bank's own (from the statement or SMS): the opening is the
 * balance before the month's first entry, the closing the balance after its last. ordered: entries in bank order.
 */
export function monthSummary(ordered, { isOpen = (e) => !e.match, noBill = () => false, balances = true } = {}) {
  const out = new Map();
  let prev = null;
  for (const e of ordered) {
    const m = e.date.slice(0, 7);
    let s = out.get(m);
    if (!s) {
      // the opening: the bank's balance before this entry (from it if it has one: balance - credit + debit)
      const open = e.balance != null ? r2(e.balance - (e.type === 'credit' ? e.amount : 0) + (e.type === 'debit' ? e.amount : 0)) : prev;
      s = { month: m, n: 0, inN: 0, in: 0, outN: 0, out: 0, opening: balances ? open : null, closing: null, open: 0, noBill: 0 };
      out.set(m, s);
    }
    s.n++;
    if (e.type === 'credit') { s.inN++; s.in = r2(s.in + e.amount); } else { s.outN++; s.out = r2(s.out + e.amount); }
    if (isOpen(e)) s.open++;
    if (noBill(e)) s.noBill++;
    if (e.balance != null) { prev = e.balance; if (balances) s.closing = e.balance; }
  }
  return [...out.values()];
}

/** Totals of a month summary (opening of the first month, closing of the last). */
export function summaryTotal(rows) {
  return rows.reduce((t, s, i) => ({ n: t.n + s.n, inN: t.inN + s.inN, in: r2(t.in + s.in), outN: t.outN + s.outN, out: r2(t.out + s.out), open: t.open + s.open, noBill: t.noBill + s.noBill,
    opening: i === 0 ? s.opening : t.opening, closing: s.closing ?? t.closing }), { n: 0, inN: 0, in: 0, outN: 0, out: 0, open: 0, noBill: 0, opening: null, closing: null });
}

// words in a bank narration that say nothing about who paid
const NOISE = new Set(('NEFT IMPS UPI RTGS INB IB MB MOB MOBILE NET BANKING BANK LTD LIMITED THE OF AND FOR TO FROM BY CR DR TRF TRANSFER TXN REF NO A C AC ACCOUNT '
  + 'MR MRS MS SHRI SMT DR KUM MISS PAYMENT PAID SENT RECEIVED DEPOSIT CASH CHQ CHEQUE CLG CLEARING INWARD OUTWARD IDBI HDFC ICICI SBI AXIS KOTAK YES PNB BOB UNION CANARA '
  + 'INDIA INDIAN PVT SOCIETY MAINTENANCE MAINT CHS CO OP HSG HOUSING SUNSHREE SUNTEC '
  + 'OKAXIS OKSBI OKHDFCBANK OKICICI YBL IBL AXL PAYTM PTYES PTSBI APL GPAY PHONEPE UPIINTENT COLLECT REQUEST').split(' '));
const words = (t) => String(t || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').split(' ').filter((w) => w.length >= 3 && !NOISE.has(w) && !/^\d+$/.test(w));
/** The name part of a bank entry, to recognise the same payer (or payee) again: sorted words. */
export const partyKey = (e) => [...new Set(words(e.party || e.detail || ''))].sort().join(' ');

/**
 * Which unit a bank credit is likely from: [{ unitId, why, strong }], best first, at most 3.
 *   - the same name paid before and was receipted for a unit (strong);
 *   - the unit's number written in the narration (e.g. "A101", "A-101", "FLAT 101 A");
 *   - the owner's name in the narration.
 * paidBy: Map partyKey → Map unitId → times (from credits already matched to receipts).
 */
export function unitHints(e, { units = [], paidBy = new Map() } = {}) {
  const out = [], seen = new Set();
  const add = (unitId, why, strong = false) => { if (!seen.has(unitId) && units.some((u) => u.id === unitId)) { seen.add(unitId); out.push({ unitId, why, strong }); } };
  const key = partyKey(e);
  if (key) {
    // the same name, however the bank wrote it this time (UPI / NEFT, with or without the handle): all the words of the
    // shorter name, at least two, are in the other
    const mine = key.split(' '), tally = new Map();
    for (const [k, m] of paidBy) {
      const w = k.split(' '), short = w.length <= mine.length ? w : mine, long = new Set(w.length <= mine.length ? mine : w);
      if (k !== key && (short.length < 2 || !short.every((x) => long.has(x)))) continue;
      for (const [u, n] of m) tally.set(u, (tally.get(u) || 0) + n);
    }
    for (const [u, n] of [...tally.entries()].sort((a, b) => b[1] - a[1])) add(u, `paid from this name before (${n} time${n === 1 ? '' : 's'})`, true);
  }
  const text = ` ${String([e.party, e.detail, e.ref].filter(Boolean).join(' ')).toUpperCase().replace(/[^A-Z0-9]+/g, ' ')} `;
  for (const u of units) {
    const m = String(u.unit || '').toUpperCase().match(/^([A-Z]{1,3})[\s-]*0*(\d{1,4})$/);
    if (!m) continue;
    const [, w, n] = m;
    const re = new RegExp(`\\s(${w}\\s?0*${n}|0*${n}\\s?${w}|FLAT\\s(NO\\s)?0*${n}\\s${w}(\\sWING)?|${w}\\sWING\\s(FLAT\\s)?(NO\\s)?0*${n})\\s`);
    if (re.test(text)) add(u.id, `${u.unit} written in the bank’s narration`);
  }
  const pw = new Set(words(e.party || e.detail || ''));
  if (pw.size) {
    const byOwner = units.map((u) => ({ u, hit: words(u.name).filter((w) => pw.has(w)) })).filter((x) => x.hit.length);
    for (const x of byOwner.filter((y) => y.hit.length >= 2)) add(x.u.id, `owner’s name (${x.u.name}) in the narration`);
    for (const x of byOwner.filter((y) => y.hit.length === 1 && y.hit[0].length >= 5 && byOwner.filter((z) => z.hit.includes(y.hit[0])).length === 1)) add(x.u.id, `owner’s name (${x.u.name}) in the narration`);
  }
  return out.slice(0, 3);
}

/** Who paid which unit before, from bank credits already matched to receipts or to payments members reported. */
export function paidByIndex(entries, payments, claims = []) {
  const pay = new Map(payments.map((p) => [p.id, p.unitId])), cl = new Map(claims.map((c) => [c.id, c.unitId]));
  const idx = new Map();
  for (const e of entries) {
    if (e.type !== 'credit' || !e.match) continue;
    const ids = e.match.ids || [e.match.id], unitIds = ids.map((id) => (e.match.kind === 'payment' ? pay.get(id) : e.match.kind === 'claim' ? cl.get(id) : null)).filter(Boolean);
    const k = partyKey(e);
    if (!k || !unitIds.length) continue;
    const m = idx.get(k) || idx.set(k, new Map()).get(k);
    for (const u of new Set(unitIds)) m.set(u, (m.get(u) || 0) + 1);
  }
  return idx;
}

/** What a bank debit was likely for: the head and paid-to of the last expense matched to a debit with the same name. */
export function expenseHint(e, entries, expenses) {
  const k = partyKey(e);
  if (!k) return null;
  const byId = new Map(expenses.map((x) => [x.id, x]));
  const past = entries.filter((x) => x.type === 'debit' && x.match?.kind === 'expense' && x.id !== e.id && partyKey(x) === k)
    .sort((a, b) => b.date.localeCompare(a.date)).map((x) => byId.get(x.match.id)).filter(Boolean);
  return past.length ? { category: past[0].category, payee: past[0].payee, from: past[0].voucherNo || past[0].date } : null;
}

/** Bank debits matched to an expense that has no bill attached (photo or PDF): [{ entry, expense }]. */
export function billsToAttach(entries, expenses) {
  const byId = new Map(expenses.map((x) => [x.id, x]));
  return entries.filter((e) => e.type === 'debit' && e.match?.kind === 'expense').map((e) => ({ entry: e, expense: byId.get(e.match.id) }))
    .filter((x) => x.expense && x.expense.status !== 'rejected' && !(x.expense.files || []).length).sort((a, b) => b.entry.date.localeCompare(a.entry.date));
}
