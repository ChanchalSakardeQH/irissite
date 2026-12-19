// 4.11.0: receipts and Tally. Pure functions (no database): build a Tally import file (XML) of a month's receipts,
// read a Tally export (the accountant's Export-TallyData JSON, or a Day Book exported from Tally as XML), and
// compare the website's receipts with Tally's receipt vouchers.

const xmlEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const amt = (n) => (Math.round(Number(n || 0) * 100) / 100).toFixed(2);
const ymd = (d) => String(d || '').replace(/-/g, '');

/** The narration Tally shows for a receipt made on the website. */
export function narrationOf(p) {
  return [`Receipt ${p.receiptNo} (${p.unit})`, `${p.mode || ''}${p.reference ? ` ${p.reference}` : ''}`.trim(), p.bank, p.billNo ? `against bill ${p.billNo}` : '', p.note]
    .filter(Boolean).join(' · ');
}

/**
 * Tally import file (Gateway of Tally → Import → Transactions / Vouchers) for the given receipts: one Receipt voucher
 * each, the member's ledger credited and the bank ledger debited. Cancelled receipts are left out.
 * opts: { bankLedger, ledgerFor(p) → member ledger name, company (optional), voucherType ('Receipt') }
 */
export function tallyReceiptsXml(payments, opts) {
  const vt = opts.voucherType || 'Receipt';
  const list = payments.filter((p) => p.status !== 'cancelled');
  const vouchers = list.map((p) => {
    const party = opts.ledgerFor(p), a = amt(p.amount);
    return `    <TALLYMESSAGE xmlns:UDF="TallyUDF">
     <VOUCHER REMOTEID="${xmlEsc(`web-receipt-${p.id}`)}" VCHTYPE="${xmlEsc(vt)}" ACTION="Create" OBJVIEW="Accounting Voucher View">
      <DATE>${ymd(p.date)}</DATE>
      <EFFECTIVEDATE>${ymd(p.date)}</EFFECTIVEDATE>
      <VOUCHERTYPENAME>${xmlEsc(vt)}</VOUCHERTYPENAME>
      <VOUCHERNUMBER>${xmlEsc(p.receiptNo)}</VOUCHERNUMBER>
      <REFERENCE>${xmlEsc(p.reference || p.receiptNo)}</REFERENCE>
      <PARTYLEDGERNAME>${xmlEsc(party)}</PARTYLEDGERNAME>
      <NARRATION>${xmlEsc(narrationOf(p))}</NARRATION>
      <ALLLEDGERENTRIES.LIST>
       <LEDGERNAME>${xmlEsc(party)}</LEDGERNAME>
       <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
       <AMOUNT>${a}</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST>
       <LEDGERNAME>${xmlEsc(opts.bankLedger)}</LEDGERNAME>
       <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
       <AMOUNT>-${a}</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
     </VOUCHER>
    </TALLYMESSAGE>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
 <HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>
 <BODY>
  <IMPORTDATA>
   <REQUESTDESC>
    <REPORTNAME>Vouchers</REPORTNAME>
${opts.company ? `    <STATICVARIABLES><SVCURRENTCOMPANY>${xmlEsc(opts.company)}</SVCURRENTCOMPANY></STATICVARIABLES>\n` : ''}   </REQUESTDESC>
   <REQUESTDATA>
${vouchers}
   </REQUESTDATA>
  </IMPORTDATA>
 </BODY>
</ENVELOPE>
`;
}

/** Text of a file Tally wrote: Tally often saves XML as UTF-16. */
export function decodeTallyBytes(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b.subarray(2));
  if (b.length > 3 && b[1] === 0 && b[3] === 0) return new TextDecoder('utf-16le').decode(b);   // UTF-16 without a BOM
  return new TextDecoder('utf-8').decode(b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF ? b.subarray(3) : b);
}

const tallyDate = (s) => { const m = String(s || '').match(/(\d{4})(\d{2})(\d{2})/); return m ? `${m[1]}-${m[2]}-${m[3]}` : ''; };

/**
 * Vouchers from a Tally export: [{ date, type, number, narration, lines: [{ ledger, debit, credit }] }].
 * Accepts the accountant's Export-TallyData JSON ({ vouchers }) or Tally XML (Day Book / vouchers export).
 * parseXml(text) → Document (DOMParser in the browser; passed in so this file runs in Node too).
 */
export function readTallyExport(text, parseXml) {
  const t = String(text || '').trim();
  if (t.startsWith('{')) {
    const d = JSON.parse(t);
    if (!Array.isArray(d.vouchers)) throw new Error('This file has no vouchers.');
    return { company: d.company || '', vouchers: d.vouchers.map((v) => ({ date: v.date, type: v.type || '', number: v.number || '', narration: v.narration || '',
      lines: (v.lines || []).map((l) => ({ ledger: l.ledger, debit: Number(l.debit || 0), credit: Number(l.credit || 0) })) })) };
  }
  if (!t.startsWith('<')) throw new Error('This isn’t a Tally export (XML or the accountant’s JSON file).');
  // Tally writes characters XML doesn't allow (e.g. &#4;): drop them before reading.
  const clean = t.replace(/&#(?:[0-8]|1[0-9]|2[0-9]|3[01]|x[0-8a-fA-F]|x1[0-9a-fA-F]);/g, '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const doc = parseXml(clean);
  if (doc.getElementsByTagName('parsererror').length) throw new Error('The XML file can’t be read. Export it again from Tally (Day Book → Export → XML).');
  const kid = (el, name) => { for (const c of el.childNodes || []) if (c.nodeName === name) return c.textContent.trim(); return ''; };
  const vouchers = [...doc.getElementsByTagName('VOUCHER')].map((v) => {
    const lines = [];
    for (const c of v.childNodes || []) {
      if (!/^(ALLLEDGERENTRIES|LEDGERENTRIES)\.LIST$/.test(c.nodeName)) continue;
      const ledger = kid(c, 'LEDGERNAME'), a = Number(String(kid(c, 'AMOUNT')).replace(/,/g, '')) || 0;
      if (!ledger) continue;
      // Tally: a negative amount is a debit, a positive amount a credit.
      lines.push({ ledger, debit: a < 0 ? -a : 0, credit: a > 0 ? a : 0 });
    }
    return { date: tallyDate(kid(v, 'DATE')), type: kid(v, 'VOUCHERTYPENAME') || v.getAttribute?.('VCHTYPE') || '', number: kid(v, 'VOUCHERNUMBER'),
      narration: kid(v, 'NARRATION'), lines };
  }).filter((v) => v.date);
  const company = doc.getElementsByTagName('SVCURRENTCOMPANY')[0]?.textContent?.trim() || '';
  return { company, vouchers };
}

/**
 * Tally's receipts for units: each receipt voucher's credit to a member ledger (unitOf(ledger) → unit id or '').
 * Returns [{ unitId, ledger, date, amount, number, narration }].
 */
export function tallyUnitReceipts(vouchers, unitOf, from, to) {
  const out = [];
  for (const v of vouchers) {
    if (!/receipt/i.test(v.type) || v.date < from || v.date > to) continue;
    for (const l of v.lines) {
      const unitId = l.credit > 0 ? unitOf(l.ledger) : '';
      if (unitId) out.push({ unitId, ledger: l.ledger, date: v.date, amount: Math.round(l.credit * 100) / 100, number: v.number, narration: v.narration });
    }
  }
  return out;
}

const dayDiff = (a, b) => Math.abs((Date.parse(a) - Date.parse(b)) / 86400000);

/**
 * Website receipts compared with Tally's: same unit and amount, dated within `days` of each other.
 * Returns { matched: [{ web, tally }], webOnly: [web], tallyOnly: [tally] }.
 */
export function compareReceipts(webReceipts, tallyReceipts, days = 7) {
  const left = tallyReceipts.map((t) => ({ ...t, used: false }));
  const matched = [], webOnly = [];
  const web = webReceipts.filter((p) => p.status !== 'cancelled').slice().sort((a, b) => a.date.localeCompare(b.date));
  for (const p of web) {
    const cands = left.filter((t) => !t.used && t.unitId === p.unitId && Math.abs(t.amount - p.amount) < 0.01 && dayDiff(t.date, p.date) <= days)
      .sort((a, b) => dayDiff(a.date, p.date) - dayDiff(b.date, p.date) || (a.number === p.receiptNo ? -1 : 1));
    if (cands[0]) { cands[0].used = true; matched.push({ web: p, tally: cands[0] }); } else webOnly.push(p);
  }
  return { matched, webOnly, tallyOnly: left.filter((t) => !t.used).map(({ used, ...t }) => t) };
}
