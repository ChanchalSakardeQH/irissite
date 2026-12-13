// 4.4.0: Self cheques: every cash withdrawal from the Society's bank (self cheque, ATM, cash withdrawn), from the bank
// book, the Tally books archive and the cash book, put together once each, so the committee can tag what the cash was
// for, who took it, whether it is accounted for, and add details as they come to light.
// Tags: selfCheques/{id} { date, amount, chequeNo, origins[], purpose, takenBy, status, accounted, details, updated* }
//       selfCheques/{id}/notes/{n} { text, by, byName, at }  (append-only)
import { esc } from './data.js';
import { fyOf, fyRange } from './expregister.js';
import { fromTally } from './prefill.js';
import { loadTallyArchive } from './accounts.js';
import { auditNow } from './audit.js';

const $ = (s, el = document) => el.querySelector(s);
const rs = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const amt = (n) => (n ? rs.format(n) : '');
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const days = (a, b) => Math.abs((new Date(`${a}T00:00:00Z`) - new Date(`${b}T00:00:00Z`)) / 86400000);
const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');

export const PURPOSES = [
  'Petty cash (day-to-day expenses)', 'Staff salaries / wages in cash', 'Security agency', 'Housekeeping and cleaning',
  'Repairs and maintenance', 'Electrician / plumber', 'Festival / celebration', 'Meeting expenses', 'Office and stationery',
  'Advance to a committee member', 'Deposited back in the bank', 'Not known – ask the previous committee'
];
export const STATUS = { open: 'To account for', accounted: 'Accounted for (vouchers seen)', ask: 'Ask the previous committee' };

/** Self cheque, ATM or other cash withdrawal, from the bank's or the voucher's words. */
export function kindOf(text, chequeNo) {
  if (/\batm\b|\bnfs\b|cash ?wdl.*atm/i.test(text)) return 'ATM';
  if (/\bself\b/i.test(text) || chequeNo) return 'Self cheque';
  return 'Cash withdrawn';
}
const isCashOut = (e) => {
  const text = `${e.mode || ''} ${e.party || ''} ${e.detail || ''}`;
  return e.type === 'debit' && (/\bself\b|cash withdrawn|\batm\b|cash wdl|by cash/i.test(text) || /^cash$/i.test(e.mode || ''));
};
const chqOf = (s) => (String(s || '').match(/(?:che?que|chq)\.?\s*(?:no\.?|number|#)?\s*:?\s*(\d{4,10})/i) || [])[1] || '';

/**
 * One line per withdrawal. bank: bankEntries (debits), tally: the Tally archive's lines (fromTally), register: the
 * expenses register. The bank entry leads; a Tally contra or cash book entry of the same amount within 10 days (same
 * cheque number when both have one, or the same origin) is the same withdrawal. What is only in Tally or only in the
 * cash book (years before the bank book) stands on its own.
 * Each: { key, date, amount, chequeNo, kind, text, sources: {bank, tally, cashbook}, origins[], cashSpent, cashCount }
 */
export function collect({ bank = [], tally = [], register = [] }) {
  const out = [];
  const near = (a, b) => a.amount === b.amount && days(a.date, b.date) <= 10 && (!a.chequeNo || !b.chequeNo || String(a.chequeNo) === String(b.chequeNo));
  for (const e of bank.filter(isCashOut)) {
    const text = [e.party, e.detail].filter(Boolean).join(' · ');
    out.push({ date: e.date, amount: r2(e.amount), chequeNo: String(e.chequeNo || '').slice(0, 12), kind: kindOf(`${e.mode} ${text}`, e.chequeNo), text,
      account: String(e.account || '').slice(-4), sources: { bank: true }, origins: [`bank:${e.id}`] });
  }
  const tLines = tally.filter((t) => t.payMode === 'contraToCash');
  for (const t of tLines) {
    const line = { date: t.date, amount: r2(t.amount), chequeNo: String(t.payRef || chqOf(t.description) || ''), text: t.description || '', origin: t.origin };
    const same = out.find((o) => !o.sources.tally && near(o, line));
    if (same) { same.sources.tally = true; same.origins.push(t.origin); if (!same.chequeNo) same.chequeNo = line.chequeNo; same.tallyText = line.text; continue; }
    out.push({ date: line.date, amount: line.amount, chequeNo: line.chequeNo, kind: kindOf(line.text, line.chequeNo), text: line.text, tallyText: line.text, sources: { tally: true }, origins: [t.origin] });
  }
  for (const e of register.filter((x) => x.payMode === 'contraToCash' && x.status === 'approved' && x.date)) {
    const line = { date: e.date, amount: r2(e.amount), chequeNo: String(e.payRef || chqOf(e.description) || '') };
    const same = out.find((o) => !o.sources.cashbook && ((e.origin && o.origins.includes(e.origin)) || near(o, line)));
    const o = same || (out.push({ date: line.date, amount: line.amount, chequeNo: line.chequeNo, kind: kindOf(`${e.payee} ${e.description}`, line.chequeNo),
      text: [e.payee, e.description].filter(Boolean).join(' · '), sources: {}, origins: [] }), out[out.length - 1]);
    o.sources.cashbook = true; o.origins.push(`exp:${e.id}`); o.expenseId = e.id; o.voucherNo = e.voucherNo || '';
    if (!o.chequeNo) o.chequeNo = line.chequeNo;
  }
  out.sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount);
  // A guide to what the cash went on: cash expenses in the register from this withdrawal until the next one.
  const cash = register.filter((x) => x.payMode === 'cash' && x.status === 'approved' && x.date).sort((a, b) => a.date.localeCompare(b.date));
  out.forEach((o, i) => {
    const next = out.slice(i + 1).find((n) => n.date > o.date)?.date || '9999-12-31';
    const spent = cash.filter((x) => x.date >= o.date && x.date < next);
    o.cashSpent = r2(spent.reduce((s, x) => s + (Number(x.amount) || 0), 0)); o.cashCount = spent.length; o.until = next;
    o.fy = fyOf(o.date);
    o.key = keyOf(o.origins[0]);
  });
  return out;
}

/** A document id from an origin (ids cannot hold "/"). */
export function keyOf(origin) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < origin.length; i++) { const c = origin.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = Math.imul(h2 ^ c, 2246822519) >>> 0; }
  return `sc_${h1.toString(36)}${h2.toString(36)}`;
}

/** Joins the saved tags: found by any of the withdrawal's origins (it may have been tagged before the bank book was loaded). */
export function withTags(list, tags) {
  const byOrigin = new Map();
  for (const t of tags) for (const o of t.origins || []) byOrigin.set(o, t);
  return list.map((w) => {
    const t = w.origins.map((o) => byOrigin.get(o)).find(Boolean);
    return t ? { ...w, tag: t, key: t.id } : w;
  });
}

export function filterList(list, { fy = '', purpose = '', status = '', q = '' } = {}) {
  const s = q.trim().toLowerCase();
  return list.filter((w) => (!fy || w.fy === fy)
    && (!purpose || (purpose === '-' ? !w.tag?.purpose : w.tag?.purpose === purpose))
    && (!status || (w.tag?.status || 'open') === status)
    && (!s || `${w.chequeNo} ${w.text} ${w.tallyText || ''} ${w.tag?.purpose || ''} ${w.tag?.takenBy || ''} ${w.tag?.details || ''} ${w.amount}`.toLowerCase().includes(s)));
}

const srcBadges = (w) => ['bank', 'tally', 'cashbook'].filter((k) => w.sources[k]).map((k) => `<span class="badge">${{ bank: 'Bank', tally: 'Tally', cashbook: 'Cash book' }[k]}</span>`).join(' ');
/** Accounted for: all of it once marked accounted for, else the amount entered. */
const accOf = (w) => (w.tag?.status === 'accounted' ? w.amount : Math.min(w.amount, Number(w.tag?.accounted) || 0));
const left = (w) => r2(w.amount - accOf(w));

export function listHTML(list, { canEdit }) {
  if (!list.length) return '<p class="muted">No cash withdrawals in this selection.</p>';
  const tot = list.reduce((s, w) => s + w.amount, 0), acc = list.reduce((s, w) => s + accOf(w), 0);
  const untagged = list.filter((w) => !w.tag?.purpose).length;
  const byPurpose = {};
  for (const w of list) { const p = w.tag?.purpose || 'Not tagged yet'; const o = (byPurpose[p] ??= { n: 0, amount: 0 }); o.n++; o.amount += w.amount; }
  return `<p class="sc-summary"><strong>${list.length}</strong> withdrawal${list.length === 1 ? '' : 's'}, <strong>₹ ${amt(r2(tot))}</strong>; accounted for ₹ ${amt(r2(acc)) || '0'}, still to account for <strong>₹ ${amt(r2(tot - acc)) || '0'}</strong>; ${untagged ? `<strong>${untagged}</strong> not tagged yet` : 'all tagged'}.</p>
  <div class="table-scroll"><table class="reg-table sc-table"><thead><tr><th>Date</th><th>Cheque no.</th><th class="num">Amount (₹)</th><th>Found in</th><th>What the bank / books say</th>
    <th>Purpose</th><th>Taken by</th><th>Status</th><th class="num">Still to account for</th><th class="num">Cash expenses until the next withdrawal</th><th></th></tr></thead><tbody>
  ${list.map((w) => `<tr data-sc="${esc(w.key)}"${w.tag?.purpose ? '' : ' class="sc-untagged"'}><td>${dmy(w.date)}</td><td>${esc(w.chequeNo)}<span class="sub">${esc(w.kind)}</span></td><td class="num">${amt(w.amount)}</td>
    <td>${srcBadges(w)}</td><td class="sc-text">${esc(w.text || w.tallyText || '')}${w.voucherNo ? `<span class="sub">Cash book ${esc(w.voucherNo)}</span>` : ''}</td>
    <td>${w.tag?.purpose ? esc(w.tag.purpose) : '<span class="muted">—</span>'}${w.tag?.details ? `<span class="sub">${esc(w.tag.details.slice(0, 90))}${w.tag.details.length > 90 ? '…' : ''}</span>` : ''}</td>
    <td>${esc(w.tag?.takenBy || '')}</td><td>${esc(STATUS[w.tag?.status || 'open'])}</td>
    <td class="num">${amt(left(w))}</td>
    <td class="num">${w.cashCount ? `${amt(w.cashSpent)}<span class="sub">${w.cashCount} entr${w.cashCount === 1 ? 'y' : 'ies'}</span>` : ''}</td>
    <td><button class="btn btn-small" type="button" data-sc-open="${esc(w.key)}">${canEdit ? (w.tag ? 'Details' : 'Tag') : 'Details'}</button></td></tr>`).join('')}</tbody>
  <tfoot><tr><th colspan="2">Total</th><th class="num">${amt(r2(tot))}</th><th colspan="5"></th><th class="num">${amt(r2(list.reduce((s, w) => s + left(w), 0)))}</th><th colspan="2"></th></tr></tfoot></table></div>
  <h3 class="mt">By purpose</h3><div class="table-scroll"><table class="reg-table"><thead><tr><th>Purpose</th><th class="num">Withdrawals</th><th class="num">Amount (₹)</th></tr></thead><tbody>
  ${Object.entries(byPurpose).sort((a, b) => b[1].amount - a[1].amount).map(([p, o]) => `<tr><td>${esc(p)}</td><td class="num">${o.n}</td><td class="num">${amt(r2(o.amount))}</td></tr>`).join('')}</tbody></table></div>`;
}

export function listCsv(list) {
  const head = ['Date', 'Cheque no.', 'Kind', 'Amount', 'Found in', 'Bank / books text', 'Cash book voucher', 'Purpose', 'Taken by', 'Status', 'Accounted for', 'Still to account for', 'Details', 'Cash expenses until the next withdrawal', 'Tagged by', 'Tagged on'];
  const rows = list.map((w) => [w.date, w.chequeNo, w.kind, w.amount, ['bank', 'tally', 'cashbook'].filter((k) => w.sources[k]).map((k) => ({ bank: 'Bank', tally: 'Tally', cashbook: 'Cash book' }[k])).join(' + '), w.text || w.tallyText || '', w.voucherNo || '',
    w.tag?.purpose || '', w.tag?.takenBy || '', STATUS[w.tag?.status || 'open'], accOf(w), left(w), w.tag?.details || '', w.cashSpent,
    w.tag?.updatedByName || '', w.tag?.updatedAt?.toDate ? w.tag.updatedAt.toDate().toISOString().slice(0, 10) : '']);
  return [head, ...rows].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

/* ---------------- the Expenses page tab ---------------- */

let ctx = null, all = [], notes = [], open = null, loaded = false, srcNote = '', reg = [];
export function initSelfCheques(c) {
  ctx = c;
  for (const id of ['#sc-fy', '#sc-purpose', '#sc-status']) $(id).addEventListener('change', render);
  $('#sc-q').addEventListener('input', render);
  $('#sc-body').addEventListener('click', (e) => { const b = e.target.closest('[data-sc-open]'); if (b) openOne(b.dataset.scOpen); });
  $('#sc-print').addEventListener('click', () => ctx.printPane('selfchq'));
  $('#sc-csv').addEventListener('click', () => ctx.saveBlob(new Blob(['﻿' + listCsv(shown())], { type: 'text/csv' }), `self-cheques-${$('#sc-fy').value ? `FY${$('#sc-fy').value}` : 'all-years'}.csv`).catch((err) => alert(ctx.errorText(err))));
  $('#sc-form').addEventListener('submit', saveTag);
  $('#sc-note-form').addEventListener('submit', addNote);
  $('#sc-close').addEventListener('click', () => $('#sc-dialog').close());
  $('#sc-dialog').addEventListener('close', () => { open = null; });
}
const today = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
const shown = () => filterList(all, { fy: $('#sc-fy').value, purpose: $('#sc-purpose').value, status: $('#sc-status').value, q: $('#sc-q').value });

export async function renderSelfCheques(force = false) {
  const box = $('#sc-body');
  if (!loaded || force) box.innerHTML = '<p class="muted">Reading the bank book, the Tally books and the cash book…</p>';
  try {
    const { F, db } = ctx.fb, note = [];
    const register = await ctx.loadRegister(force);
    reg = register;
    const [bank, archive, tagSnap] = await Promise.all([
      ctx.can('bankBook') ? F.getDocs(F.query(F.collection(db, 'bankEntries'), F.where('type', '==', 'debit'))).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))).catch(() => { note.push('the bank book could not be read'); return []; })
        : (note.push('the bank book is not read (it needs the “Bank book” permission)'), Promise.resolve([])),
      loadTallyArchive(ctx.fb).catch(() => null),
      F.getDocs(F.collection(db, 'selfCheques')).catch(() => ({ docs: [] }))
    ]);
    if (!archive) note.push('no Tally books archive is kept');
    const tags = tagSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    all = withTags(collect({ bank, tally: archive ? fromTally(archive) : [], register }), tags).reverse();
    srcNote = note.length ? `Note: ${note.join('; ')}.` : '';
    loaded = true;
    const fySel = $('#sc-fy'), cur = fySel.value, years = fyRange(all, '2011-12', today());
    fySel.innerHTML = `<option value="">All years</option>${years.map((y) => `<option value="${y}"${y === cur ? ' selected' : ''}>FY ${y}</option>`).join('')}`;
    fillPurposes();
    render();
  } catch (err) { box.textContent = ctx.errorText(err); }
}
function fillPurposes() {
  const used = [...new Set(all.map((w) => w.tag?.purpose).filter(Boolean))];
  const list = [...new Set([...PURPOSES, ...used])];
  const sel = $('#sc-purpose'), cur = sel.value;
  sel.innerHTML = `<option value="">All purposes</option><option value="-">Not tagged yet</option>${list.map((p) => `<option${p === cur ? ' selected' : ''}>${esc(p)}</option>`).join('')}`;
  $('#sc-purposes').innerHTML = list.map((p) => `<option value="${esc(p)}">`).join('');
}
function render() {
  if (!loaded) return;
  $('#sc-src-note').textContent = srcNote;
  $('#sc-body').innerHTML = listHTML(shown(), { canEdit: ctx.can('committee') });
  const fy = $('#sc-fy').value, p = $('#sc-purpose').value;
  $('#sc-print-head').textContent = `Self cheques and cash withdrawals · ${fy ? `FY ${fy}` : 'all years'}${p ? ` · ${p === '-' ? 'not tagged yet' : p}` : ''} · printed ${new Date().toLocaleDateString('en-IN')}`;
}

async function openOne(key) {
  const w = all.find((x) => x.key === key);
  if (!w) return;
  open = w;
  const canEdit = ctx.can('committee'), f = $('#sc-form');
  $('#sc-facts').innerHTML = `<dt>Date</dt><dd>${dmy(w.date)}</dd><dt>Amount</dt><dd>₹ ${amt(w.amount)}</dd><dt>Cheque no.</dt><dd>${esc(w.chequeNo) || '—'} (${esc(w.kind)})</dd>
    <dt>Found in</dt><dd>${srcBadges(w)}</dd>${w.text ? `<dt>Bank / books</dt><dd>${esc(w.text)}</dd>` : ''}${w.tallyText && w.tallyText !== w.text ? `<dt>Tally narration</dt><dd>${esc(w.tallyText)}</dd>` : ''}
    ${w.voucherNo ? `<dt>Cash book</dt><dd>${esc(w.voucherNo)}</dd>` : ''}`;
  f.purpose.value = w.tag?.purpose || ''; f.takenBy.value = w.tag?.takenBy || ''; f.status.value = w.tag?.status || 'open';
  f.accounted.value = w.tag?.accounted ? String(w.tag.accounted) : ''; f.details.value = w.tag?.details || '';
  [...f.elements].forEach((el) => { el.disabled = !canEdit; });
  $('button[type=submit]', f).hidden = !canEdit;
  $('#sc-note-form').hidden = !canEdit;
  ctx.setMsg(f, ''); ctx.setMsg($('#sc-note-form'), '');
  $('#sc-cash').innerHTML = cashHTML(w);
  $('#sc-notes').innerHTML = '<li class="muted">Loading…</li>';
  $('#sc-dialog').showModal();
  await loadNotes(w);
}
function cashHTML(w) {
  if (!w.cashCount) return '<p class="muted small-note">No cash expenses are recorded in the expenses register between this withdrawal and the next one.</p>';
  const rows = reg.filter((x) => x.payMode === 'cash' && x.status === 'approved' && x.date >= w.date && x.date < w.until);
  return `<p class="muted small-note">Cash expenses in the register from ${dmy(w.date)} until the next withdrawal${w.until < '9999' ? ` (${dmy(w.until)})` : ''}: ₹ ${amt(w.cashSpent)} in ${w.cashCount}. A guide only: cash received in between also pays for expenses.</p>
    ${rows.length ? `<div class="table-scroll"><table class="reg-table"><tbody>${rows.slice(0, 40).map((x) => `<tr><td>${dmy(x.date)}</td><td>${esc(x.voucherNo || '')}</td><td>${esc(x.category || '')}</td><td>${esc(x.payee || '')}</td><td class="num">${amt(r2(x.amount))}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
}
async function loadNotes(w) {
  const { F, db } = ctx.fb;
  notes = [];
  if (w.tag) {
    const s = await F.getDocs(F.collection(db, 'selfCheques', w.key, 'notes')).catch(() => ({ docs: [] }));
    notes = s.docs.map((d) => d.data()).sort((a, b) => (a.at?.seconds || 0) - (b.at?.seconds || 0));
  }
  if (open !== w) return;
  $('#sc-notes').innerHTML = notes.length ? notes.map((n) => `<li><span class="muted">${n.at?.toDate ? n.at.toDate().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : ''} · ${esc(n.byName || '')}</span><br>${esc(n.text)}</li>`).join('')
    : '<li class="muted">No details added yet.</li>';
}

function tagDoc(w, fd) {
  const accounted = Number(String(fd.get('accounted') || '').replace(/[,₹\s]/g, '')) || 0;
  return {
    date: w.date, amount: w.amount, chequeNo: w.chequeNo || '', origins: [...new Set([...(w.tag?.origins || []), ...w.origins])].slice(0, 10),
    purpose: String(fd.get('purpose') || '').trim().slice(0, 80), takenBy: String(fd.get('takenBy') || '').trim().slice(0, 80),
    status: ['open', 'accounted', 'ask'].includes(fd.get('status')) ? fd.get('status') : 'open',
    accounted: Math.min(r2(accounted), w.amount), details: String(fd.get('details') || '').trim().slice(0, 2000)
  };
}
async function saveTag(ev) {
  ev.preventDefault();
  const f = ev.currentTarget, w = open;
  if (!w) return;
  const d = tagDoc(w, new FormData(f));
  if (!d.purpose) return ctx.setMsg(f, 'Choose or type the purpose.');
  if (d.status === 'accounted' && !d.accounted) d.accounted = w.amount;
  const before = w.tag || {};
  const changed = ['purpose', 'takenBy', 'status', 'accounted', 'details'].filter((k) => String(before[k] ?? (k === 'status' ? 'open' : k === 'accounted' ? 0 : '')) !== String(d[k]));
  if (w.tag && !changed.length) return ctx.setMsg(f, 'Nothing changed.');
  await ctx.busy(ev.submitter || $('button[type=submit]', f), async () => {
    try {
      const { F, db } = ctx.fb, me = ctx.me()?.name || '';
      const ref = F.doc(db, 'selfCheques', w.key);
      const rec = { ...d, updatedBy: ctx.uid(), updatedByName: me, updatedAt: F.serverTimestamp(), ...(w.tag ? {} : { createdAt: F.serverTimestamp() }) };
      await F.setDoc(ref, rec, { merge: true });
      const what = changed.map((k) => `${{ purpose: 'purpose', takenBy: 'taken by', status: 'status', accounted: 'accounted for', details: 'details' }[k]}: ${k === 'status' ? STATUS[d[k]] : k === 'accounted' ? `₹ ${amt(d[k]) || '0'}` : k === 'details' ? (d[k] ? d[k].slice(0, 120) : '(cleared)') : d[k] || '(cleared)'}`).join('; ');
      await F.addDoc(F.collection(db, 'selfCheques', w.key, 'notes'), { text: `${w.tag ? 'Changed' : 'Tagged'}: ${what}`.slice(0, 1000), by: ctx.uid(), byName: me, at: F.serverTimestamp() });
      await auditNow(ctx.fb, { action: 'selfCheque.tag', detail: `Cash withdrawal ${dmy(w.date)} ₹${w.amount}${w.chequeNo ? ` chq ${w.chequeNo}` : ''}: ${what}`.slice(0, 500) }).catch(() => {});
      const tag = { ...(w.tag || {}), ...rec, id: w.key, updatedAt: { toDate: () => new Date(), seconds: Date.now() / 1000 } };
      all = all.map((x) => (x === w ? { ...x, tag } : x));
      open = all.find((x) => x.key === w.key);
      ctx.setMsg(f, 'Saved.', true);
      fillPurposes(); render();
      await loadNotes(open);
    } catch (err) { ctx.setMsg(f, esc(ctx.errorText(err))); }
  });
}
async function addNote(ev) {
  ev.preventDefault();
  const f = ev.currentTarget, w = open;
  const text = String(new FormData(f).get('note') || '').trim();
  if (!w) return;
  if (text.length < 3) return ctx.setMsg(f, 'Write the detail to add.');
  if (!w.tag) return ctx.setMsg(f, 'Save the purpose first, then add details.');
  await ctx.busy(ev.submitter || $('button[type=submit]', f), async () => {
    try {
      const { F, db } = ctx.fb;
      await F.addDoc(F.collection(db, 'selfCheques', w.key, 'notes'), { text: text.slice(0, 1000), by: ctx.uid(), byName: ctx.me()?.name || '', at: F.serverTimestamp() });
      await auditNow(ctx.fb, { action: 'selfCheque.note', detail: `Cash withdrawal ${dmy(w.date)} ₹${w.amount}: ${text}`.slice(0, 500) }).catch(() => {});
      f.reset(); ctx.setMsg(f, 'Added.', true);
      await loadNotes(w);
    } catch (err) { ctx.setMsg(f, esc(ctx.errorText(err))); }
  });
}
