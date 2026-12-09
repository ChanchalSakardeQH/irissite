// 3.43: reads the bank's SMS (debit / credit alerts) into bank book entries. Pure functions: no page, no database.
//
// Written for the IDBI Bank alerts the Society receives, e.g.
//   IDBI Bank A/C NN11644 debited INR. 18500.00 Det:By CLG 262600 KT SECURITY SERVICES- Chq No 262600.
//   Bal (incl. of chq in clg) INR. 50341.90 as of 08DEC 15:53 hrs.
// and tolerant of the usual other wordings (Rs./INR, "credited with", "on 08-12-2026", UTR / Ref no., Avl Bal).

const MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
const num = (s) => Number(String(s).replace(/,/g, ''));
const pad = (n) => String(n).padStart(2, '0');

/**
 * Splits pasted text into single messages: at blank lines, and where a line starts a new alert (its own "debited" /
 * "credited" with an amount) while the message so far already has one. Other lines continue the message (wrapped text).
 */
export function splitSms(text) {
  const alert = (l) => /\b(debited|credited|withdrawn|deposited)\b/i.test(l) && /(INR|Rs)\.?\s*[\d,]+/i.test(l);
  const out = [];
  for (const chunk of String(text || '').replace(/\r/g, '').split(/\n\s*\n/)) {
    let cur = '';
    for (const l of chunk.split('\n').map((x) => x.trim()).filter(Boolean)) {
      if (cur && alert(l) && alert(cur)) { out.push(cur); cur = l; } else cur = cur ? `${cur} ${l}` : l;
    }
    if (cur) out.push(cur);
  }
  return out;
}

/** The year of a day and month without a year: this year, or last year if that date is still to come. */
function yearFor(m, d, today) {
  const y = Number(today.slice(0, 4)), iso = `${y}-${pad(m)}-${pad(d)}`;
  const soon = new Date(Date.parse(`${today}T00:00:00Z`) + 3 * 86400000).toISOString().slice(0, 10); // a phone a day or two ahead
  return iso > soon ? y - 1 : y;
}
const fullYear = (y) => (String(y).length === 2 ? 2000 + Number(y) : Number(y));

function dateOf(s, today) {
  let m;
  // as of 08DEC 15:53 hrs  ·  08DEC26  ·  08-DEC-2026
  if ((m = s.match(/\b(\d{1,2})[\s-]?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*[\s-]?(\d{4}|\d{2}(?!\s*:))?\b/i))) {
    const d = Number(m[1]), mo = MON[m[2].toUpperCase()], y = m[3] ? fullYear(m[3]) : yearFor(mo, d, today);
    return `${y}-${pad(mo)}-${pad(d)}`;
  }
  // 08-12-2026 · 08/12/26 · 08.12.2026
  if ((m = s.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/))) return `${fullYear(m[3])}-${pad(m[2])}-${pad(m[1])}`;
  // 2026-12-08
  if ((m = s.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/))) return `${m[1]}-${m[2]}-${m[3]}`;
  return '';
}

/** One SMS → { ok, type, amount, date, time, account, balance, detail, party, chequeNo, ref, mode, sms } (ok false: why). */
export function parseSms(raw, today) {
  const sms = String(raw || '').replace(/\s+/g, ' ').trim();
  const out = { ok: false, sms };
  const t = sms.match(/\b(debited|credited|withdrawn|deposited)\b/i);
  if (!t) return { ...out, why: 'no “debited” or “credited”' };
  out.type = /debited|withdrawn/i.test(t[1]) ? 'debit' : 'credit';
  const after = sms.slice(t.index);
  const a = after.match(/(?:INR|Rs)\.?\s*([\d,]+(?:\.\d{1,2})?)/i) || sms.match(/(?:INR|Rs)\.?\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (!a) return { ...out, why: 'no amount' };
  out.amount = Math.round(num(a[1]) * 100) / 100;
  if (!(out.amount > 0)) return { ...out, why: 'no amount' };
  const acc = sms.match(/\bA\/?c(?:count)?\.?\s*(?:no\.?\s*)?([A-Z*X]{0,6}\d{3,})/i);
  out.account = acc ? acc[1].toUpperCase() : '';
  const bal = sms.match(/\b(?:Avl\.?\s*)?Bal(?:ance)?\b[^0-9]*?(?:INR|Rs)\.?\s*(-?[\d,]+(?:\.\d{1,2})?)/i);
  out.balance = bal ? Math.round(num(bal[1]) * 100) / 100 : null;
  out.date = dateOf(sms.replace(/\b\d{1,2}:\d{2}\b/g, ' '), today);
  const tm = sms.match(/\b(\d{1,2}):(\d{2})\b/);
  out.time = tm ? `${pad(tm[1])}:${tm[2]}` : '';
  const det = sms.match(/\b(?:Det|Info|Desc|Remarks?)\s*[:-]\s*(.*?)(?:\.\s*(?:Bal|Avl|Total|Not you|If not)|$)/i);
  out.detail = det ? det[1].trim().replace(/[.\s]+$/, '') : '';
  const chq = sms.match(/\bCh(?:e)?q(?:ue)?\.?\s*(?:No\.?)?\s*[:-]?\s*(\d{4,})/i) || out.detail.match(/\bCLG\s+(\d{6})\b/i);
  out.chequeNo = chq ? chq[1] : '';
  const ref = sms.match(/\b(?:UTR|RRN|UPI\s*Ref|Ref(?:erence)?)\s*(?:No\.?)?\s*[:-]?\s*([A-Z0-9]{8,})/i);
  out.ref = ref ? ref[1].toUpperCase() : '';
  if (!out.ref && /\bUPI\b/i.test(sms)) { const u = sms.match(/\b(\d{12})\b/); if (u) out.ref = u[1]; }   // UPI/634512345678/NAME
  const d = `${out.detail} ${sms}`;
  out.mode = out.chequeNo || /\bCLG\b/i.test(d) ? 'Cheque' : /\bNEFT\b/i.test(d) ? 'NEFT' : /\bRTGS\b/i.test(d) ? 'RTGS' : /\bIMPS\b/i.test(d) ? 'IMPS'
    : /\bUPI\b/i.test(d) ? 'UPI' : /\b(ATM|cash)\b/i.test(d) ? 'Cash' : /\bTRF|transfer\b/i.test(d) ? 'Transfer' : '';
  const dp = describeParticulars(out.detail);
  out.party = dp.party || partyOf(out.detail, out);
  if (!out.ref && dp.ref) out.ref = dp.ref;
  if (!out.mode && dp.mode) out.mode = dp.mode;
  if (!out.date) return { ...out, why: 'no date' };
  out.ok = true;
  return out;
}

/** The other party from the details: "By CLG 262600 KT SECURITY SERVICES- Chq No 262600" → "KT SECURITY SERVICES". */
export function partyOf(detail, p = {}) {
  let s = String(detail || '');
  s = s.replace(/\bCh(?:e)?q(?:ue)?\.?\s*(?:No\.?)?\s*[:-]?\s*\d+/gi, ' ')
    .replace(/\b(?:By|To|From)\b/gi, ' ')
    .replace(/\b(?:CLG|NEFT|RTGS|IMPS|UPI|TRF|INB|MB|ATM|POS|ACH|NACH|ECS)\b/gi, ' ')
    .replace(/\b(?:UTR|RRN|Ref(?:erence)?)\s*(?:No\.?)?\s*[:-]?\s*[A-Z0-9]+/gi, ' ')
    .replace(/\b[A-Z]{4}0[A-Z0-9]{6}\b/g, ' ')          // IFSC
    .replace(/\b[A-Z0-9]*\d{6,}[A-Z0-9]*\b/gi, ' ')      // long numbers / references
    .replace(/[/\\|_]+/g, ' ').replace(/\s*-\s*/g, ' ').replace(/\s+/g, ' ').trim();
  if (p.chequeNo) s = s.replace(new RegExp(`\\b${p.chequeNo}\\b`, 'g'), ' ').replace(/\s+/g, ' ').trim();
  return s.slice(0, 80);
}

/**
 * The bank's particulars → { party, ref, mode, chequeNo }. Formats seen at IDBI Bank:
 *   IMPS/131211162615/VIREN VINO/Kotak M/XX2491/MB MA     UPI/205774394454/VISHWAJEET …     NEFT-N346211749854504-SAJI RAJ
 *   001091-HDF-ANIMAL (a cheque deposited: cheque no.-bank-drawer)     KT SECURITY SERVICES (a cheque issued)
 *   TO SELF / SELF (cash withdrawn by cheque)     … CASH RECEIPT (cash deposited)     Int Coll:… (interest from the bank)
 *   MOBK/0769…To0769…/ (transfer between accounts)
 */
export function describeParticulars(text) {
  const t = String(text || '').trim(), out = { party: '', ref: '', mode: '', chequeNo: '' };
  let m;
  if ((m = t.match(/^(IMPS|UPI|RTGS)\/([A-Z0-9]+)\/([^/]*)/i))) return { ...out, mode: m[1].toUpperCase(), ref: m[2], party: m[3].trim() };
  if ((m = t.match(/^(NEFT|RTGS)[-/](.*)$/i))) {
    const parts = m[2].split(/[-/]/).map((x) => x.trim()).filter(Boolean);
    const isRef = (x) => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(x) || /^[A-Z]{0,5}\d{8,}$/i.test(x) || /^UTR\b/i.test(x);
    const ref = parts.find((x) => /^[A-Z]{0,5}\d{8,}$/i.test(x) || /^UTR\b/i.test(x));
    return { ...out, mode: m[1].toUpperCase(), ref: ref ? ref.replace(/^UTR\s*/i, '') : '', party: parts.find((x) => !isRef(x)) || '' };
  }
  if ((m = t.match(/^(\d{6})-([A-Z]{2,5})-(.+)$/))) return { ...out, mode: 'Cheque', chequeNo: m[1], party: m[3].trim() };
  if (/^(TO\s+)?SELF$/i.test(t)) return { ...out, mode: 'Cash', party: 'Cash withdrawn (self cheque)' };
  if (/CASH\s*(RECEIPT|DEPOSIT)/i.test(t)) return { ...out, mode: 'Cash', party: 'Cash deposited' };
  if (/^Int\.?\s*Coll|INTEREST/i.test(t)) return { ...out, mode: 'Interest', party: 'Interest from the bank' };
  if (/^MOBK\/|\bTRF\b|TRANSFER/i.test(t)) return { ...out, mode: 'Transfer', party: t.replace(/\/+$/, '') };
  if (/CLOSURE/i.test(t)) return { ...out, mode: 'Transfer', party: t };
  if ((m = t.match(/^By CLG\s+(\d{6})\s+(.*?)(?:-\s*Chq No\s*\d+)?$/i))) return { ...out, mode: 'Cheque', chequeNo: m[1], party: m[2].replace(/[-\s]+$/, '') };
  return { ...out, party: partyOf(t) };
}

/** A short fingerprint, so the same SMS pasted again is recognised. */
export function smsKey(p) {
  const s = [p.account, p.date, p.time, p.type, p.amount, p.balance ?? '', p.chequeNo, p.ref].join('|');
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = Math.imul(h2 ^ c, 2246822519) >>> 0; }
  return `sms_${p.date.replace(/-/g, '')}_${h1.toString(36)}${h2.toString(36)}`;
}

/** Entries in bank order: date, time, then the order they were pasted. */
export const bankOrder = (a, b) => `${a.date}T${a.time || '00:00'}`.localeCompare(`${b.date}T${b.time || '00:00'}`) || (a.pos || 0) - (b.pos || 0);

/** Each entry with the balance check: the previous SMS's balance ± this amount should give this SMS's balance. */
/** Accounts compared by their last 4 digits (the SMS show NN11644 / XX1644, the statement the full number). */
export const accTail = (a) => String(a || '').replace(/\D/g, '').slice(-4);

export function withBalanceCheck(list) {
  const sorted = [...list].sort(bankOrder);
  const last = new Map();   // per account
  return sorted.map((e) => {
    let gap = 0;
    const prev = last.get(accTail(e.account));
    if (prev && prev.balance != null && e.balance != null) {
      const expect = Math.round((prev.balance + (e.type === 'credit' ? e.amount : -e.amount)) * 100) / 100;
      gap = Math.round((e.balance - expect) * 100) / 100;
    }
    if (e.balance != null) last.set(accTail(e.account), e);
    return { ...e, gap };
  });
}

const dayDiff = (a, b) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000;
const digits = (s) => String(s || '').replace(/\D/g, '');

/**
 * Receipts / expenses the entry may be. Credits: receipts (not cash) and payments reported by members; debits:
 * expenses paid by the Society (not cash). Strong: cheque / UTR number agrees; otherwise same amount within 10 days.
 * taken: ids already linked to another entry.
 */
export function candidatesFor(e, { payments = [], claims = [], expenses = [] }, taken = new Set()) {
  const out = [];
  const refHit = (r) => {
    const d = digits(r);
    return Boolean((e.chequeNo && d && (d === e.chequeNo || d.endsWith(e.chequeNo))) || (e.ref && r && String(r).toUpperCase().includes(e.ref)));
  };
  if (e.type === 'credit') {
    for (const p of payments) {
      if (taken.has(`payment:${p.id}`) || p.status === 'cancelled' || /cash/i.test(p.mode || '')) continue;
      const strong = refHit(p.reference) && Math.abs(p.amount - e.amount) < 1;
      if (strong || (Math.abs(p.amount - e.amount) < 1 && dayDiff(p.date, e.date) <= 10)) {
        out.push({ kind: 'payment', id: p.id, strong, label: `Receipt ${p.receiptNo} · ${p.unit} ${p.name || ''} · ${p.mode}${p.reference ? ` ${p.reference}` : ''} · ${p.date}`, amount: p.amount, date: p.date });
      }
    }
    for (const c of claims) {
      if (taken.has(`claim:${c.id}`) || !['submitted', 'query'].includes(c.status)) continue;
      if (Math.abs(c.amount - e.amount) < 1 && dayDiff(c.date, e.date) <= 10) {
        out.push({ kind: 'claim', id: c.id, strong: refHit(c.reference), label: `Reported by the member: ${c.unit} · ${c.mode}${c.reference ? ` ${c.reference}` : ''} · ${c.date} (verify it to make the receipt)`, amount: c.amount, date: c.date });
      }
    }
  } else {
    // a sheet of several items paid together counts as one payment (same group)
    const groups = new Map();
    for (const x of expenses) {
      if (x.paidBy !== 'society' || x.status === 'rejected' || /cash/i.test(x.payMode || '')) continue;
      const k = x.groupId || x.id, g = groups.get(k) || { ids: [], amount: 0, x };
      g.ids.push(x.id); g.amount = Math.round((g.amount + (Number(x.amount) || 0)) * 100) / 100; groups.set(k, g);
    }
    for (const [, g] of groups) {
      const x = g.x, id = g.ids[0];
      if (taken.has(`expense:${id}`)) continue;
      const on = x.paidOn || x.date, strong = refHit(x.payRef) && Math.abs(g.amount - e.amount) < 1;
      if (strong || (Math.abs(g.amount - e.amount) < 1 && dayDiff(on, e.date) <= 15)) {
        out.push({ kind: 'expense', id, ids: g.ids, strong, label: `Expense ${x.voucherNo || '(no voucher yet)'} · ${x.payee || ''} · ${x.category || ''} · ${x.payRef ? `${x.payRef} · ` : ''}${on}${g.ids.length > 1 ? ` (${g.ids.length} items)` : ''}`, amount: g.amount, date: on });
      }
    }
  }
  return out.sort((a, b) => Number(b.strong) - Number(a.strong) || dayDiff(a.date, e.date) - dayDiff(b.date, e.date));
}
