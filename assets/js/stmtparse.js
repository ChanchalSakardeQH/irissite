// 3.44: reads a bank statement PDF (the text of its pages, as pdf.js gives it) into bank book entries.
// Pure functions: no page, no database. Written for IDBI Bank's "Customer Account Ledger Report" (REP31):
//   GL. Date | Value Date | Tran Id | Instrmnt Number | Particulars | Debit Amount | Credit Amount | Balance
// and tolerant of statements with Txn Date / Description / Withdrawal / Deposit columns in the same order.
import { describeParticulars } from './bankparse.js';

const AMT = /^-?[\d,]+\.\d{2}\s*(Cr|Dr)?$/i;
const DATE = /^(\d{2})[-/.](\d{2})[-/.](\d{4})/;
const num = (s) => Number(String(s).replace(/[,\s]|Cr|Dr/gi, ''));
const signed = (s) => (/Dr\s*$/i.test(s) ? -1 : 1) * num(s);
const iso = (m) => `${m[3]}-${m[2]}-${m[1]}`;
const r2 = (n) => Math.round(n * 100) / 100;

/** Items of one page ({ x, y, w, str }) → lines, top to bottom, each with its items left to right. */
export function linesOf(items) {
  const rows = [];
  for (const it of items.filter((i) => String(i.str).trim())) {
    let row = rows.find((r) => Math.abs(r.y - it.y) <= 2);
    if (!row) rows.push((row = { y: it.y, items: [] }));
    row.items.push(it);
  }
  rows.sort((a, b) => b.y - a.y);
  rows.forEach((r) => { r.items.sort((a, b) => a.x - b.x); r.text = r.items.map((i) => i.str.trim()).join(' '); });
  return rows;
}

/**
 * pages: [[{ x, y, w, str }]] → { account, holder, bank, branch, from, to, opening, closing, totals, rows, problems }.
 * rows: { date, valueDate, tranId, instrument, particulars, type, amount, balance, line, ok }.
 * Debit or credit is taken from the balance (previous balance ± amount); where that does not settle it, from the column.
 */
export function parseStatement(pages) {
  const out = { account: '', holder: '', bank: '', branch: '', from: '', to: '', opening: null, closing: null, totals: {}, rows: [], problems: [] };
  let col = null;              // { part, debit, credit } x positions (debit / credit: right edges)
  let prev = null;             // running balance
  for (const items of pages) {
    for (const ln of linesOf(items)) {
      const t = ln.text;
      let m;
      if (!out.bank && /\bBANK\b/i.test(t) && /LTD|LIMITED/i.test(t)) { const b = t.match(/([A-Z][A-Z &]*BANK[A-Z ]*?(?:LTD|LIMITED))\.?,?\s*(.*?)(?:\s+Page\b|$)/i); if (b) { out.bank = b[1].trim(); out.branch = b[2].trim(); } }
      if ((m = t.match(/Account\s*(?:No|Number)\.?\s*:?\s*(\d{6,})\s*(?:INR)?\s*(.*)$/i)) && !out.account) { out.account = m[1]; out.holder = m[2].trim(); continue; }
      if ((m = t.match(/(?:Period|from)\s*:?\s*(\d{2}[-/.]\d{2}[-/.]\d{4})\s*to\s*(\d{2}[-/.]\d{2}[-/.]\d{4})/i)) && !out.from) { out.from = iso(m[1].match(DATE)); out.to = iso(m[2].match(DATE)); }
      if ((m = t.match(/Opening Balance\s*:?\s*(-?[\d,]+\.\d{2}\s*(?:Cr|Dr)?)/i))) { if (out.opening == null) { out.opening = signed(m[1]); prev = out.opening; } continue; }
      if ((m = t.match(/B\/F Balance\s*:?\s*(-?[\d,]+\.\d{2}\s*(?:Cr|Dr)?)/i))) { if (prev != null && Math.abs(prev - signed(m[1])) >= 0.01) out.problems.push(`Brought forward ${m[1]} differs from the running balance ${prev.toFixed(2)}`); continue; }
      if ((m = t.match(/Closing Balance\s*:?\s*(-?[\d,]+\.\d{2}\s*(?:Cr|Dr)?)/i))) { out.closing = signed(m[1]); continue; }
      if ((m = t.match(/^Total (Credit|Debit)\s*:?\s*([\d,]+\.\d{2})/i))) { out.totals[m[1].toLowerCase()] = num(m[2]); continue; }
      // column headings
      const part = ln.items.find((i) => /^(Particulars|Description|Narration|Remarks)$/i.test(i.str.trim()));
      if (part && ln.items.some((i) => /Balance/i.test(i.str))) { col = { part: part.x, debit: null, credit: null }; }
      if (col) {
        const dr = ln.items.find((i) => /^(Debit|Withdrawal)/i.test(i.str.trim()) || /Debit Amount|Withdrawal/i.test(i.str));
        const cr = ln.items.find((i) => /^(Credit|Deposit)/i.test(i.str.trim()) || /Credit Amount|Deposit/i.test(i.str));
        if (dr && !DATE.test(ln.text)) col.debit = dr.x + dr.w;
        if (cr && !DATE.test(ln.text)) col.credit = cr.x + cr.w;
      }
      if (!col) continue;
      if (DATE.test(t) && /\d{2}:\d{2}:\d{2}|\bPage\b/i.test(t) && !ln.items.some((i) => i.x >= col.part + 40 && AMT.test(i.str.trim()))) continue;   // page heading (printed on …)
      if (DATE.test(t)) {
        const pre = ln.items.filter((i) => i.x < col.part - 4).map((i) => i.str.trim()).join(' ').split(/\s+/).filter(Boolean);
        const nums = ln.items.filter((i) => i.x >= col.part + 40 && AMT.test(i.str.trim()));
        const words = ln.items.filter((i) => i.x >= col.part - 4 && !nums.includes(i)).map((i) => i.str.trim()).join(' ');
        const dates = pre.filter((s) => DATE.test(s));
        const rest = pre.filter((s) => !DATE.test(s));
        const row = { date: iso(dates[0].match(DATE)), valueDate: dates[1] ? iso(dates[1].match(DATE)) : '', tranId: rest[0] || '', instrument: rest[1] && /^\d{3,}$/.test(rest[1]) ? rest[1] : '',
          particulars: words, line: t.slice(0, 600), ok: true };
        if (nums.length < 2) { out.problems.push(`Not read (amount or balance missing): ${t}`); continue; }
        const balIt = nums[nums.length - 1], amtIt = nums.slice(0, -1).find((i) => num(i.str) > 0) || nums[0];
        row.balance = signed(balIt.str.trim());
        row.amount = num(amtIt.str);
        // debit or credit: from the balance, else from the column
        const byCol = col.debit != null && col.credit != null ? (Math.abs(amtIt.x + amtIt.w - col.debit) <= Math.abs(amtIt.x + amtIt.w - col.credit) ? 'debit' : 'credit') : '';
        if (prev != null && Math.abs(r2(prev - row.amount) - row.balance) < 0.01) row.type = 'debit';
        else if (prev != null && Math.abs(r2(prev + row.amount) - row.balance) < 0.01) row.type = 'credit';
        else { row.type = byCol || 'debit'; row.ok = prev == null; if (prev != null) out.problems.push(`Balance does not follow on ${row.date} (${row.particulars}): previous ${prev.toFixed(2)}, ${row.type} ${row.amount.toFixed(2)}, balance ${row.balance.toFixed(2)}`); }
        prev = row.balance;
        out.rows.push(row);
      } else if (out.rows.length && ln.items.every((i) => i.x >= col.part - 4 && (col.debit == null || i.x < col.debit - 80)) && !/^-{5,}/.test(t)) {
        // particulars continued on the next line
        const last = out.rows[out.rows.length - 1];
        if (last.particulars.length < 300) last.particulars += ` ${t}`;
      }
    }
  }
  const dr = r2(out.rows.filter((r) => r.type === 'debit').reduce((s, r) => s + r.amount, 0)), cr = r2(out.rows.filter((r) => r.type === 'credit').reduce((s, r) => s + r.amount, 0));
  out.sums = { debit: dr, credit: cr };
  if (out.totals.debit != null && Math.abs(out.totals.debit - dr) >= 0.01) out.problems.push(`Total debit on the statement ${out.totals.debit.toFixed(2)}, read ${dr.toFixed(2)}`);
  if (out.totals.credit != null && Math.abs(out.totals.credit - cr) >= 0.01) out.problems.push(`Total credit on the statement ${out.totals.credit.toFixed(2)}, read ${cr.toFixed(2)}`);
  if (out.closing != null && out.rows.length && Math.abs(out.closing - out.rows[out.rows.length - 1].balance) >= 0.01) out.problems.push(`Closing balance ${out.closing.toFixed(2)} differs from the last balance ${out.rows[out.rows.length - 1].balance.toFixed(2)}`);
  return out;
}

/** A statement row as a bank book entry (same shape as one from an SMS). */
export function entryOf(row, st) {
  const d = describeParticulars(row.particulars);
  return {
    account: st.account, type: row.type, amount: row.amount, date: row.date, time: '', balance: row.balance,
    detail: row.particulars.slice(0, 200), party: d.party, chequeNo: row.instrument || d.chequeNo || '', ref: d.ref || '', mode: d.mode || (row.instrument ? 'Cheque' : ''),
    tranId: row.tranId, source: 'statement', sms: `Statement: ${row.line}`.slice(0, 600)
  };
}

/** Id of a statement entry: the same row imported again (or from an overlapping statement) is recognised. */
export function statementKey(e) {
  const s = [e.account, e.date, e.tranId, e.type, e.amount, e.balance, e.detail].join('|');
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = Math.imul(h2 ^ c, 2246822519) >>> 0; }
  return `stm_${e.date.replace(/-/g, '')}_${h1.toString(36)}${h2.toString(36)}`;
}

/** The same transaction already in the bank book from an SMS: same account (last 4 digits), date, type, amount and balance. */
export function sameAs(a, b) {
  const tail = (s) => String(s || '').replace(/\D/g, '').slice(-4);
  return tail(a.account) === tail(b.account) && a.date === b.date && a.type === b.type && Math.abs(a.amount - b.amount) < 0.01
    && a.balance != null && b.balance != null && Math.abs(a.balance - b.balance) < 0.01;
}
