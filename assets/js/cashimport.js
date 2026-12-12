// 4.1.0: reads old cash book entries from a spreadsheet: CSV (any program), Excel .xlsx, or a Tally export (Day Book,
// Payment or Cash / Bank book saved to Excel or CSV). Pure functions apart from readXlsx (uses the browser's unzip).
// Rows become { date, voucherNo, category, payee, description, payMode, payRef, amount, include, note }.

/** CSV text → array of rows (arrays of strings). Handles quotes, commas, semicolons or tabs. */
export function parseCsv(text) {
  text = String(text || '').replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const sep = (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((v) => v.trim())).filter((r) => r.some((v) => v));
}

/* ---------- .xlsx (a zip of XML files) ---------- */

async function inflate(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}
function unzipIndex(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('This isn’t an Excel (.xlsx) file. Save it as .xlsx or CSV and try again.');
  const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
  const files = {};
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nameLen = dv.getUint16(p + 28, true),
      extra = dv.getUint16(p + 30, true), comment = dv.getUint16(p + 32, true), local = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nameLen));
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    files[name] = { method, data: u8.subarray(start, start + size) };
    p += 46 + nameLen + extra + comment;
  }
  return files;
}
async function readEntry(files, name) {
  const f = files[name];
  if (!f) return '';
  const raw = f.method === 8 ? await inflate(f.data) : f.data;
  return new TextDecoder().decode(raw);
}
const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

/** An .xlsx file (ArrayBuffer) → rows of the first sheet (strings; dates as Excel serial numbers stay numbers). */
export async function readXlsx(buf) {
  const files = unzipIndex(buf);
  const dom = (s) => new DOMParser().parseFromString(s, 'application/xml');
  const shared = [...dom(await readEntry(files, 'xl/sharedStrings.xml') || '<sst/>').getElementsByTagName('si')].map((si) => [...si.getElementsByTagName('t')].map((t) => t.textContent).join(''));
  const wb = dom(await readEntry(files, 'xl/workbook.xml'));
  const rels = dom(await readEntry(files, 'xl/_rels/workbook.xml.rels'));
  const firstSheet = wb.getElementsByTagName('sheet')[0];
  const rid = firstSheet?.getAttribute('r:id') || firstSheet?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  const target = [...rels.getElementsByTagName('Relationship')].find((r) => r.getAttribute('Id') === rid)?.getAttribute('Target') || 'worksheets/sheet1.xml';
  const path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  const sheet = dom(await readEntry(files, path) || await readEntry(files, 'xl/worksheets/sheet1.xml'));
  // date-formatted cells: styles with a date number format
  const styles = dom(await readEntry(files, 'xl/styles.xml') || '<styleSheet/>');
  const custom = Object.fromEntries([...styles.getElementsByTagName('numFmt')].map((f) => [f.getAttribute('numFmtId'), f.getAttribute('formatCode') || '']));
  const xfs = [...(styles.getElementsByTagName('cellXfs')[0]?.getElementsByTagName('xf') || [])].map((x) => x.getAttribute('numFmtId'));
  const isDateFmt = (id) => (+id >= 14 && +id <= 22) || (+id >= 45 && +id <= 47) || /[dy]/i.test((custom[id] || '').replace(/"[^"]*"|\[[^\]]*\]/g, ''));
  const rows = [];
  for (const r of sheet.getElementsByTagName('row')) {
    const out = [];
    for (const c of r.getElementsByTagName('c')) {
      const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent ?? '', s = c.getAttribute('s');
      let val = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map((x) => x.textContent).join('') : v;
      if (!t && v !== '' && s && isDateFmt(xfs[+s])) val = serialToIso(+v);
      out[colIndex(c.getAttribute('r') || '')] = String(val).trim();
    }
    rows.push(Array.from(out, (v) => v ?? ''));
  }
  return rows.filter((r) => r.some((v) => v));
}
export function serialToIso(n) {
  const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000);
  return d.toISOString().slice(0, 10);
}

/* ---------- understanding the columns ---------- */

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** A date written any usual way (31/12/2015, 31-12-15, 31-Dec-2015, 2015-12-31, Excel serial) → 2015-12-31, or ''. */
export function toIsoDate(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return iso(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/))) return iso(year(m[3]), +m[2], +m[1]);
  if ((m = s.match(/^(\d{1,2})[\s/.-]*([A-Za-z]{3})[A-Za-z]*[\s/.,-]*(\d{2,4})$/))) return MONTHS[m[2].toLowerCase()] ? iso(year(m[3]), MONTHS[m[2].toLowerCase()], +m[1]) : '';
  if (/^\d{5}(\.\d+)?$/.test(s) && +s > 30000 && +s < 60000) return serialToIso(+s);
  return '';
}
const year = (y) => (y.length === 2 ? 2000 + +y : +y);
function iso(y, m, d) {
  if (!(y >= 2000 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 ? dt.toISOString().slice(0, 10) : '';
}
export const toAmount = (v) => { const n = Number(String(v ?? '').replace(/[₹,\s]|Rs\.?|Dr|Cr/gi, '')); return Number.isFinite(n) ? Math.round(Math.abs(n) * 100) / 100 : 0; };

const FIELDS = {
  date: /^(date|dt|txn date|voucher date|vch date|transaction date)$/,
  voucherNo: /^(vch\.? ?no\.?|voucher ?no\.?|voucher|vno|v\.? ?no\.?|vr\.? ?no\.?|receipt ?no\.?|sr\.? ?no\.?)$/,
  vchType: /^(vch\.? ?type|voucher ?type|type)$/,
  category: /^(head|expense head|account|ledger|particulars|account head|category|expense)$/,
  payee: /^(paid to|payee|party|name|vendor|to)$/,
  description: /^(narration|description|what for|remarks?|details|purpose|being)$/,
  mode: /^(mode|paid by|payment mode|cash\/bank|by|how paid)$/,
  payRef: /^(cheque ?no\.?|chq\.? ?no\.?|cheque|reference|ref\.? ?no\.?|instrument( no\.?)?|utr)$/,
  debit: /^(debit( amount)?|dr\.?( amount)?|payment|payments|paid|withdrawal|expense amount|amount( \(?₹?rs?\.?\)?)?)$/,
  credit: /^(credit( amount)?|cr\.?( amount)?|receipt|receipts|deposit)$/,
  voucherState: /^(vouchers?|voucher (status|kept|available)|voucher\?|bill available|bill)$/
};
const norm = (h) => String(h || '').toLowerCase().replace(/\s+/g, ' ').replace(/[()₹]/g, (c) => (c === '₹' ? '₹' : c)).trim();

/** Finds the header row (the first with a date column and an amount column) and which column holds what. */
export function detectColumns(rows) {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const cols = {};
    rows[i].forEach((h, j) => {
      const n = norm(h);
      for (const [k, re] of Object.entries(FIELDS)) if (cols[k] === undefined && re.test(n)) { cols[k] = j; break; }
    });
    if (cols.date !== undefined && (cols.debit !== undefined || cols.credit !== undefined)) return { header: i, cols, tally: cols.vchType !== undefined };
  }
  return null;
}

/** The way paid, from the words in a row (a mode column, or the ledger / narration). */
export function modeFrom(text, fallback = 'cash') {
  const s = String(text || '').toLowerCase();
  if (/contra/.test(s)) return /withdraw|self|to cash|cash a\/?c dr/.test(s) ? 'contraToCash' : 'contraToBank';
  if (/in lieu|adjust|set ?off|against (dues|maintenance)/.test(s)) return 'adjusted';
  if (/on behalf|own pocket|paid by (member|chairman|secretary|treasurer)/.test(s)) return 'behalf';
  if (/\bupi\b|gpay|phonepe|paytm/.test(s)) return 'upi';
  if (/neft|rtgs|imps|transfer|online/.test(s)) return 'bank';
  if (/che?que|chq|\bdd\b/.test(s)) return 'cheque';
  if (/\bcash\b/.test(s)) return 'cash';
  if (/bank/.test(s)) return 'cheque';
  return fallback;
}
const chequeNo = (s) => (String(s || '').match(/(?:che?que|chq)\.?\s*(?:no\.?|number|#)?\s*:?\s*(\d{4,10})/i) || [])[1] || '';
const VSTATE = (s) => { s = String(s || '').toLowerCase(); return /miss|not|no voucher|lost|pending|previous|old committee/.test(s) ? (/no voucher|none/.test(s) ? 'none' : 'missing') : /scan/.test(s) ? 'scanned' : /yes|with|kept|avail|ok|have/.test(s) ? 'physical' : ''; };

/**
 * Rows → entries. Tally: Payment vouchers are expenses, Contra are cash / bank transfers; Receipt, Sales, Purchase and
 * Journal are left out (Journal shown, not ticked, as it may be an adjustment). Lines without a date add their text to
 * the entry above (Tally's narration or extra ledger lines). defaults: { payMode, voucherState }.
 */
export function rowsToEntries(rows, det, defaults = {}) {
  const { cols, header } = det, out = [], skipped = {};
  const get = (r, k) => (cols[k] === undefined ? '' : String(r[cols[k]] ?? '').trim());
  for (let i = header + 1; i < rows.length; i++) {
    const r = rows[i];
    const date = toIsoDate(get(r, 'date'));
    const debit = toAmount(get(r, 'debit')), credit = toAmount(get(r, 'credit'));
    const type = get(r, 'vchType').toLowerCase();
    const ledger = get(r, 'category'), narr = get(r, 'description');
    if (!date) {
      // continuation line: narration or another ledger of the voucher above
      const prev = out[out.length - 1];
      const text = [ledger, narr].filter(Boolean).join(' ');
      if (prev && text && !/^(total|grand total|closing|opening)/i.test(text)) {
        prev.description = `${prev.description ? `${prev.description}; ` : ''}${text}`.slice(0, 500);
        // Tally's narration often says how it was paid ("Chq no 112233 …")
        if (!prev.modeKnown && prev.kind === 'payment') prev.payMode = modeFrom(`${prev.category} ${prev.description}`, defaults.payMode || 'cash');
        if (!prev.payRef) prev.payRef = chequeNo(text);
      }
      continue;
    }
    if (/^(opening|closing) balance/i.test(ledger)) { skipped.balance = (skipped.balance || 0) + 1; continue; }
    let kind = 'payment';
    if (det.tally || type) {
      if (/contra/.test(type)) kind = 'contra';
      else if (/payment/.test(type)) kind = 'payment';
      else if (/journal/.test(type)) kind = 'journal';
      else { skipped[type || 'other'] = (skipped[type || 'other'] || 0) + 1; continue; }
    }
    // Tally: a payment shows as a debit in the Day Book and as a credit in a Cash or Bank Book; either is the amount.
    // Other sheets: the payments column (a credit-only line is money received, left out).
    const amount = det.tally || type ? debit || credit : debit || (cols.debit === undefined ? credit : 0);
    if (!amount) { const k = credit ? 'received' : 'noAmount'; skipped[k] = (skipped[k] || 0) + 1; continue; }
    const words = `${get(r, 'mode')} ${ledger} ${narr} ${get(r, 'payRef')}`;
    const payMode = kind === 'contra' ? modeFrom(`contra ${/cash/i.test(ledger) ? 'to cash' : ''}`) : kind === 'journal' ? 'adjusted' : modeFrom(get(r, 'mode') || `${ledger} ${narr} ${get(r, 'payRef')}`, defaults.payMode || 'cash');
    out.push({
      modeKnown: Boolean(get(r, 'mode')),
      line: i + 1, date, voucherNo: get(r, 'voucherNo').slice(0, 40), category: (kind === 'contra' ? 'Contra' : ledger || 'Other').slice(0, 80),
      payee: get(r, 'payee').slice(0, 120), description: narr.slice(0, 500), payMode, payRef: (get(r, 'payRef') || chequeNo(narr)).slice(0, 60), amount,
      voucherState: VSTATE(get(r, 'voucherState')) || defaults.voucherState || 'physical', include: kind !== 'journal', kind, words
    });
  }
  return { entries: out, skipped };
}
