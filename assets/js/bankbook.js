// 3.43: the Society's bank book from the bank's SMS. Paste the SMS; each debit / credit is kept (bankEntries) with the
// balance the bank gave; credits are matched to receipts (or payments reported by members), debits to expenses.
// The bank book never changes a unit's account: receipts and expenses are still made in their own pages.
import { esc } from './data.js';
import { ddmmyyyy, todayIST } from './billing-core.js';
import { auditIn } from './audit.js';
import { splitSms, parseSms, smsKey, withBalanceCheck, candidatesFor, bankOrder, accTail } from './bankparse.js';
import { parseStatement, entryOf, statementKey, sameAs } from './stmtparse.js';
import { loadPdfJs } from './library.js';
import { listArchive, uploadArchiveDoc } from './archive.js';
import { guardedDelete } from './recycle.js';
import { monthSummary, summaryTotal, unitHints, paidByIndex, expenseHint, billsToAttach, fyOf } from './bankview.js';

const $ = (s, r = document) => r.querySelector(s);
let ctx = null;            // { fb, canDo, myName, busy, errorText, recordReceiptFrom, addExpenseFrom, openExpense, saveBlob, units, attachBill, societyName }
let entries = [], parsed = [], sources = { payments: [], claims: [], expenses: [] }, paidBy = new Map();
// 3.44.1: matching starts with the first receipt or expense kept in this app; earlier bank entries are kept for reference
let matchFrom = '';
const history = (e) => !e.match && e.date < matchFrom;
const openCount = () => entries.filter((e) => !e.match && !history(e)).length;

// amounts as the bank gives them, with paise
const fmt = (n) => (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const KIND = { payment: 'Receipt', claim: 'Reported payment', expense: 'Expense', other: 'Other' };

export function initBankBook(c) {
  ctx = c;
  $('#bank-month').value = todayIST().slice(0, 7);
  $('#bank-read').addEventListener('click', readPasted);
  $('#bank-pdf').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) readStatement(f).catch((err) => { $('#bank-preview').innerHTML = `<p class="form-msg">${esc(ctx.errorText(err))}</p>`; }); });
  $('#bank-preview').addEventListener('click', (e) => {
    if (e.target.closest('#bank-save')) savePasted(e.target.closest('#bank-save'));
    if (e.target.closest('#bank-stm-save')) saveStatement(e.target.closest('#bank-stm-save'));
    if (e.target.closest('#bank-stm-keep')) keepOnly(e.target.closest('#bank-stm-keep'));
  });
  $('#bank-acc').addEventListener('change', render);
  let ft = 0; $('#bank-find').addEventListener('input', () => { clearTimeout(ft); ft = setTimeout(render, 200); });
  $('#bank-linkall').addEventListener('click', (e) => linkAllStrong(e.currentTarget));
  $('#bank-month').addEventListener('change', () => { if ($('#bank-month').value) $('#bank-fy').value = ''; render(); });
  // 4.22.0: a financial year, month by month
  $('#bank-fy').addEventListener('change', () => { if ($('#bank-fy').value) $('#bank-month').value = ''; render(); });
  $('#bank-months').addEventListener('click', (e) => { const r = e.target.closest('[data-bank-pick]'); if (r) { $('#bank-month').value = r.dataset.bankPick; $('#bank-fy').value = ''; render(); $('.bank-table').scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
  $('#bank-months-csv').addEventListener('click', monthsCsv);
  $('#bank-months-print').addEventListener('click', monthsPrint);
  $('#bank-bills').addEventListener('change', (e) => { const i = e.target.closest('[data-bank-attach]'); if (i && i.files.length) attachBill(i.dataset.bankAttach, [...i.files], i).catch((err) => msg(ctx.errorText(err))); });
  $('#bank-bills').addEventListener('click', (e) => { const b = e.target.closest('[data-bank-open]'); if (b) ctx.openExpense(b.dataset.bankOpen); });
  $('#bank-show').addEventListener('change', render);
  $('#bank-all').addEventListener('click', () => { $('#bank-month').value = ''; $('#bank-fy').value = ''; render(); });
  $('#bank-rows').addEventListener('click', onRowClick);
  $('#bank-csv').addEventListener('click', csv);
  $('#bank-box').addEventListener('toggle', () => { if ($('#bank-box').open && !entries.length) loadBankBook().catch((err) => msg(ctx.errorText(err))); });
}

const msg = (t, ok = false) => { const m = $('#bank-msg'); m.className = ok ? 'form-msg ok' : 'form-msg'; m.textContent = t; };

/** Loads the bank book and what it is matched against. */
export async function loadBankBook() {
  // 3.48: read-only committee members see the bank book; adding and matching need the Bank book permission
  if (!ctx || !(ctx.canDo('bankBook') || ctx.canDo('committeeView'))) { $('#bank-box').hidden = true; return; }
  $('#bank-box').hidden = false;
  $('#bank-add').hidden = !ctx.canDo('bankBook');
  const { F, db } = ctx.fb;
  const snap = await F.getDocs(F.collection(db, 'bankEntries'));
  entries = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const from = entries.length ? entries.map((e) => e.date).sort()[0] : todayIST();
  const since = new Date(Date.parse(`${from}T00:00:00Z`) - 30 * 86400000).toISOString().slice(0, 10);
  const get = (q) => F.getDocs(q).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))).catch(() => []);
  const [payments, claims, expenses] = await Promise.all([
    get(F.query(F.collection(db, 'payments'), F.where('date', '>=', since))),
    get(F.collection(db, 'paymentClaims')),
    get(F.collection(db, 'expenses'))]);
  sources = { payments, claims, expenses };
  paidBy = paidByIndex(entries, payments, claims);
  const fys = [...new Set(entries.map((e) => fyOf(e.date)))].sort().reverse(), cur = $('#bank-fy').value;
  $('#bank-fy').innerHTML = `<option value="">All years</option>${fys.map((y) => `<option value="${y}"${y === cur ? ' selected' : ''}>FY ${y}</option>`).join('')}`;
  const firsts = [...payments.filter((p) => p.status !== 'cancelled').map((p) => p.date), ...claims.map((c) => c.date), ...expenses.map((x) => x.paidOn || x.date)].filter(Boolean).sort();
  matchFrom = firsts.length ? new Date(Date.parse(`${firsts[0]}T00:00:00Z`) - 10 * 86400000).toISOString().slice(0, 10) : todayIST();
  const open = openCount();
  $('#bank-count').textContent = open ? String(open) : '';
  render();
}

/* ---------- paste ---------- */

function readPasted() {
  const text = $('#bank-paste').value;
  const have = new Set(entries.map((e) => e.id));
  parsed = splitSms(text).map((s, i) => {
    const p = parseSms(s, todayIST());
    return { ...p, pos: i, id: p.ok ? smsKey(p) : '', dup: p.ok && have.has(smsKey(p)) };
  });
  // the same SMS twice in one paste
  const seen = new Set();
  parsed.forEach((p) => { if (p.ok && !p.dup) { if (seen.has(p.id)) p.dup = true; seen.add(p.id); } });
  const fresh = parsed.filter((p) => p.ok && !p.dup);
  $('#bank-preview').innerHTML = !parsed.length ? '<p class="form-msg">Paste one or more SMS from the bank first.</p>' : `
    <div class="table-scroll"><table class="bank-table"><thead><tr><th>Date</th><th>Particulars</th><th>Chq / ref.</th><th class="num">Debit (₹)</th><th class="num">Credit (₹)</th><th class="num">Balance (₹)</th><th></th></tr></thead><tbody>
    ${parsed.map((p) => p.ok ? `<tr${p.dup ? ' class="muted"' : ''}><td>${ddmmyyyy(p.date)}${p.time ? ` ${esc(p.time)}` : ''}</td><td>${esc(p.party || p.detail || p.mode || '')}${p.account ? ` <small class="muted">A/c ${esc(p.account)}</small>` : ''}</td>
      <td>${esc(p.chequeNo ? `Chq ${p.chequeNo}` : p.ref)}</td><td class="num">${p.type === 'debit' ? fmt(p.amount) : ''}</td><td class="num">${p.type === 'credit' ? fmt(p.amount) : ''}</td>
      <td class="num">${p.balance != null ? fmt(p.balance) : ''}</td><td>${p.dup ? 'Already in the bank book' : '<span class="pill-ok">New</span>'}</td></tr>`
      : `<tr class="bank-bad"><td colspan="6">${esc(p.sms.slice(0, 160))}${p.sms.length > 160 ? '…' : ''}</td><td>Not understood (${esc(p.why)})</td></tr>`).join('')}
    </tbody></table></div>
    <div class="form-actions">${fresh.length ? `<button class="btn btn-primary" type="button" id="bank-save">Add ${fresh.length} ${fresh.length === 1 ? 'entry' : 'entries'} to the bank book</button>` : '<span class="muted">Nothing new to add.</span>'}</div>`;
}

async function savePasted(btn) {
  const { F, db, auth } = ctx.fb;
  const fresh = parsed.filter((p) => p.ok && !p.dup);
  if (!fresh.length) return;
  await ctx.busy(btn, async () => {
    try {
      const batch = F.writeBatch(db), stamp = Date.now();
      for (const p of fresh) {
        batch.set(F.doc(db, 'bankEntries', p.id), {
          account: p.account, type: p.type, amount: p.amount, date: p.date, time: p.time, balance: p.balance, detail: p.detail.slice(0, 200),
          party: p.party, chequeNo: p.chequeNo, ref: p.ref, mode: p.mode, sms: p.sms.slice(0, 600), pos: stamp + p.pos, match: null,
          createdAt: F.serverTimestamp(), createdBy: auth.currentUser.uid, createdByName: ctx.myName()
        });
      }
      const dr = fresh.filter((p) => p.type === 'debit').reduce((t, p) => t + p.amount, 0), cr = fresh.filter((p) => p.type === 'credit').reduce((t, p) => t + p.amount, 0);
      auditIn(batch, ctx.fb, { action: 'bank.import', count: fresh.length, amount: Math.round((cr - dr) * 100) / 100, detail: `${fresh.length} bank SMS added to the bank book: debits ₹${fmt(dr)}, credits ₹${fmt(cr)} (${fresh.map((p) => p.date).sort()[0]} to ${fresh.map((p) => p.date).sort().pop()})` });
      await batch.commit();
      $('#bank-paste').value = ''; $('#bank-preview').innerHTML = ''; parsed = [];
      const months = [...new Set(fresh.map((p) => p.date.slice(0, 7)))];
      if (months.length === 1 && $('#bank-month').value) $('#bank-month').value = months[0];
      await loadBankBook();
      msg(`${fresh.length} added to the bank book. Link each one to its receipt or expense below.`, true);
    } catch (err) { msg(ctx.errorText(err)); }
  });
}

/* ---------- bank statement (PDF) ---------- */

let stm = null;   // { st, fresh, dup, same }
async function pdfItems(file) {
  const lib = await loadPdfJs(), data = new Uint8Array(await file.arrayBuffer());
  let password = '', doc = null;
  for (let tries = 0; !doc && tries < 4; tries++) {
    try { doc = await lib.getDocument({ data: data.slice(), password, isEvalSupported: false }).promise; }
    catch (err) {
      if (err?.name !== 'PasswordException') throw err;
      password = prompt(tries ? 'Wrong password. The statement’s password:' : 'This statement is protected by a password (the bank tells you what it is, e.g. part of the account number or customer ID). Password:');
      if (password === null) throw new Error('Not opened: the statement needs its password.');
    }
  }
  if (!doc) throw new Error('Not opened: wrong password.');
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    $('#bank-preview').innerHTML = `<p class="muted">Reading page ${p} of ${doc.numPages}…</p>`;
    const page = await doc.getPage(p), tc = await page.getTextContent();
    pages.push(tc.items.filter((t) => t.str && t.str.trim()).map((t) => ({ x: t.transform[4], y: t.transform[5], w: t.width, str: t.str })));
    page.cleanup();
  }
  await doc.destroy();
  return pages;
}

async function readStatement(file) {
  if (!entries.length) await loadBankBook().catch(() => {});
  const pages = await pdfItems(file);
  const st = parseStatement(pages);
  if (!st.rows.length) {
    $('#bank-preview').innerHTML = `<p class="form-msg">No entries could be read from ${esc(file.name)}. ${pages.every((p) => !p.length) ? 'It has no text (a scanned picture): ask the bank for the statement as a PDF from net banking, or as Excel.' : 'Its layout is not one the bank book knows yet: send it to the developer.'}</p>`;
    return;
  }
  const have = new Set(entries.map((e) => e.id)), base = Date.now();
  const all = st.rows.map((r, i) => { const e = { ...entryOf(r, st), pos: base + i }; return { ...e, id: statementKey(e), ok: r.ok }; });
  const dup = all.filter((e) => have.has(e.id)), same = all.filter((e) => !have.has(e.id) && entries.some((x) => x.source !== 'statement' && sameAs(x, e)));
  const fresh = all.filter((e) => !have.has(e.id) && !same.includes(e));
  // 3.45: the PDF itself kept in Documents → Bank statements (committee), for members allowed the Society's accounts
  const title = stmTitle(st);
  const kept = await listArchive(ctx.fb).then((l) => l.some((d) => d.category === 'Bank statements' && d.title === title)).catch(() => false);
  stm = { st, fresh, name: file.name, file, title, kept };
  const canKeep = ctx.canDo('committee') && !kept;
  const keepBox = canKeep ? `<label class="check"><input type="checkbox" id="bank-stm-keepbox" checked> <span>Also keep this PDF in <b>Documents → Bank statements</b> (“${esc(title)}”): the committee, the accounts team and members allowed to see the Society’s accounts can open it.</span></label>` : '';
  const keptNote = kept ? `<p class="muted">This PDF is already kept in Documents → Bank statements.</p>` : '';
  const agree = (k) => st.totals[k] == null ? '' : Math.abs(st.totals[k] - st.sums[k]) < 0.01 ? ' ✓' : ` ✗ (statement ₹ ${fmt(st.totals[k])})`;
  const show = fresh.length > 14 ? [...fresh.slice(0, 7), null, ...fresh.slice(-7)] : fresh;
  $('#bank-preview').innerHTML = `
    <div class="bank-stm">
      <p><strong>${esc(st.bank || 'Bank statement')}</strong>${st.branch ? `, ${esc(st.branch)}` : ''} · A/c <strong>${esc(st.account || '?')}</strong> ${esc(st.holder)}<br>
      ${st.from ? `${ddmmyyyy(st.from)} to ${ddmmyyyy(st.to)} · ` : ''}opening ₹ ${st.opening != null ? fmt(st.opening) : '?'} · closing ₹ ${st.closing != null ? fmt(st.closing) : fmt(st.rows[st.rows.length - 1].balance)}<br>
      ${st.rows.length} entries · debits ₹ ${fmt(st.sums.debit)}${agree('debit')} · credits ₹ ${fmt(st.sums.credit)}${agree('credit')}</p>
      ${st.problems.length ? `<div class="bank-gap"><b>Check:</b><ul>${st.problems.slice(0, 12).map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>` : '<p class="form-msg ok">Every balance follows from the one before, and the totals agree with the statement.</p>'}
      ${dup.length ? `<p class="muted">${dup.length} already in the bank book (this statement was imported before) – left out.</p>` : ''}
      ${same.length ? `<p class="muted">${same.length} already in the bank book from the bank’s SMS – left out.</p>` : ''}
      ${fresh.length ? `<div class="table-scroll"><table class="bank-table"><thead><tr><th>Date</th><th>Particulars</th><th>Chq / ref.</th><th class="num">Debit (₹)</th><th class="num">Credit (₹)</th><th class="num">Balance (₹)</th></tr></thead><tbody>
        ${show.map((e) => e ? `<tr${e.ok ? '' : ' class="bank-bad"'}><td>${ddmmyyyy(e.date)}</td><td>${esc(e.party || e.detail)} <small class="muted">${esc(e.mode)}</small></td><td>${esc(e.chequeNo ? `Chq ${e.chequeNo}` : e.ref)}</td>
          <td class="num">${e.type === 'debit' ? fmt(e.amount) : ''}</td><td class="num">${e.type === 'credit' ? fmt(e.amount) : ''}</td><td class="num">${fmt(e.balance)}</td></tr>` : `<tr><td colspan="6" class="muted">… ${fresh.length - 14} more …</td></tr>`).join('')}
        </tbody></table></div>
      ${keepBox}<div class="form-actions"><button class="btn btn-primary" type="button" id="bank-stm-save">Add ${fresh.length} entries to the bank book</button></div>`
      : `<p class="muted">Nothing new to add to the bank book.</p>${canKeep ? `<div class="form-actions"><button class="btn btn-primary" type="button" id="bank-stm-keep">Keep this PDF in Documents → Bank statements</button></div>` : ''}`}
    ${keptNote}
    </div>`;
}

async function saveStatement(btn) {
  if (!stm?.fresh.length) return;
  const { F, db, auth } = ctx.fb, { st, fresh } = stm;
  await ctx.busy(btn, async () => {
    try {
      for (let i = 0; i < fresh.length; i += 400) {
        btn.textContent = `Adding ${Math.min(i + 400, fresh.length)} of ${fresh.length}…`;
        const batch = F.writeBatch(db);
        for (const e of fresh.slice(i, i + 400)) {
          const { id, ok, ...data } = e;
          batch.set(F.doc(db, 'bankEntries', id), { ...data, match: null, createdAt: F.serverTimestamp(), createdBy: auth.currentUser.uid, createdByName: ctx.myName() });
        }
        if (i === 0) {
          const dr = fresh.filter((e) => e.type === 'debit').reduce((t, e) => t + e.amount, 0), cr = fresh.filter((e) => e.type === 'credit').reduce((t, e) => t + e.amount, 0);
          auditIn(batch, ctx.fb, { action: 'bank.import', count: fresh.length, amount: Math.round((cr - dr) * 100) / 100,
            detail: `Bank statement ${stm.name}: A/c ${st.account}, ${fresh[0].date} to ${fresh[fresh.length - 1].date}, ${fresh.length} entries (debits ₹${fmt(dr)}, credits ₹${fmt(cr)})`.slice(0, 600) });
        }
        await batch.commit();
      }
      let keptMsg = '';
      if ($('#bank-stm-keepbox')?.checked) keptMsg = await keepPdf().then(() => ' The PDF is kept in Documents → Bank statements.').catch((err) => ` The PDF could not be kept (${ctx.errorText(err)}): add it in Documents.`);
      $('#bank-preview').innerHTML = '';
      $('#bank-month').value = ''; stm = null;
      await loadBankBook();
      msg(`${fresh.length} entries from the statement added to the bank book.${keptMsg}`, true);
    } catch (err) { msg(ctx.errorText(err)); }
  });
}

function stmTitle(st) {
  const r = st.rows, from = st.from || r[0]?.date || '', to = st.to || r[r.length - 1]?.date || '';
  return `Bank statement A/c ${st.account || '?'} ${ddmmyyyy(from)} to ${ddmmyyyy(to)}`;
}
async function keepPdf() {
  const { st, file, title } = stm;
  const last = st.rows[st.rows.length - 1];
  const fyEnd = (st.to || last?.date || '').slice(0, 10), y = Number(fyEnd.slice(0, 4)), fy = fyEnd ? (fyEnd.slice(5, 7) >= '04' ? `${y}-${String(y + 1).slice(2)}` : `${y - 1}-${String(y).slice(2)}`) : '';
  await uploadArchiveDoc(ctx.fb, file, { title, category: 'Bank statements', fy,
    note: `${st.bank || 'Bank'}${st.branch ? `, ${st.branch}` : ''} · ${st.holder || ''} · ${st.rows.length} entries · opening ₹${fmt(st.opening ?? 0)} · closing ₹${fmt(st.closing ?? last?.balance ?? 0)}`.slice(0, 300) });
}
async function keepOnly(btn) {
  if (!stm) return;
  await ctx.busy(btn, async () => {
    try { await keepPdf(); $('#bank-preview').innerHTML = ''; stm = null; msg('The PDF is kept in Documents → Bank statements.', true); }
    catch (err) { msg(ctx.errorText(err)); }
  });
}

/** Every entry in view with exactly one ✓ suggestion (cheque / reference number and amount agree) linked to it. */
async function linkAllStrong(btn) {
  const { F, db, auth } = ctx.fb;
  const todo = [];
  const taken = takenSet('');
  for (const e of shown().filter((x) => !x.match)) {
    const s = candidatesFor(e, sources, taken).filter((c) => c.strong);
    if (s.length !== 1) continue;
    const c = s[0];
    for (const id of c.ids || [c.id]) taken.add(`${c.kind}:${id}`);
    todo.push([e, { kind: c.kind, id: c.id, ...(c.ids && c.ids.length > 1 ? { ids: c.ids } : {}), label: c.label.slice(0, 200) }]);
  }
  if (!todo.length || !confirm(`Link ${todo.length} bank entries to the receipt or expense whose cheque / reference number and amount agree?`)) return;
  await ctx.busy(btn, async () => {
    try {
      for (let i = 0; i < todo.length; i += 400) {
        const batch = F.writeBatch(db);
        for (const [e, match] of todo.slice(i, i + 400)) batch.update(F.doc(db, 'bankEntries', e.id), { match, updatedAt: F.serverTimestamp(), updatedBy: auth.currentUser.uid, updatedByName: ctx.myName() });
        if (i === 0) auditIn(batch, ctx.fb, { action: 'bank.match', count: todo.length, detail: `${todo.length} bank entries matched by cheque / reference number` });
        await batch.commit();
      }
      for (const [e, match] of todo) e.match = match;
      const open = openCount();
      $('#bank-count').textContent = open ? String(open) : '';
      render(); msg(`${todo.length} linked.`, true);
    } catch (err) { msg(ctx.errorText(err)); }
  });
}

/* ---------- the bank book ---------- */

function takenSet(except) {
  const s = new Set();
  for (const e of entries) if (e.match && e.id !== except) for (const id of e.match.ids || [e.match.id]) s.add(`${e.match.kind}:${id}`);
  return s;
}

function accountsOf() {
  const m = new Map();
  for (const e of entries) { const k = accTail(e.account); if (!m.has(k) || String(e.account).length > m.get(k).length) m.set(k, String(e.account || '')); }
  return m;
}
function shown() {
  const month = $('#bank-month').value, show = $('#bank-show').value, acc = $('#bank-acc').value, fy = $('#bank-fy').value;
  const q = $('#bank-find').value.trim().toLowerCase(), qn = Number(q.replace(/[,₹\s]/g, ''));
  const hit = (e) => !q || [e.party, e.detail, e.chequeNo, e.ref, e.tranId, e.match?.label].some((v) => String(v || '').toLowerCase().includes(q)) || (qn > 0 && Math.abs(e.amount - qn) < 0.01);
  return withBalanceCheck(entries).filter((e) => (q || !month || e.date.slice(0, 7) === month) && (q || !fy || fyOf(e.date) === fy) && (!acc || accTail(e.account) === acc) && (show !== 'open' || (!e.match && !history(e))) && hit(e));
}

function render() {
  const accs = accountsOf(), sel = $('#bank-acc'), was = sel.value;
  $('#bank-acc-l').hidden = accs.size < 2;
  sel.innerHTML = '<option value="">All accounts</option>' + [...accs].map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('');
  sel.value = accs.has(was) ? was : '';
  const list = shown(), can = ctx.canDo('bankBook');
  const strong = can ? list.filter((e) => !e.match && candidatesFor(e, sources, takenSet(e.id)).filter((c) => c.strong).length === 1).length : 0;
  $('#bank-linkall').hidden = !strong; $('#bank-linkall').textContent = `Link all ✓ (${strong})`;
  const dr = list.filter((e) => e.type === 'debit').reduce((t, e) => t + e.amount, 0), cr = list.filter((e) => e.type === 'credit').reduce((t, e) => t + e.amount, 0);
  const last = withBalanceCheck(entries.filter((e) => !$('#bank-acc').value || accTail(e.account) === $('#bank-acc').value)).filter((e) => e.balance != null).pop();
  const open = list.filter((e) => !e.match && !history(e)).length, gaps = list.filter((e) => Math.abs(e.gap) >= 1).length, old = entries.filter(history).length;
  $('#bank-summary').innerHTML = !entries.length ? 'No bank SMS added yet.' : `${list.length} entries · debits ₹ ${fmt(dr)} · credits ₹ ${fmt(cr)}${open ? ` · <b>${open} not matched yet</b>` : list.some((e) => e.match) ? ' · all matched' : ''}${old ? `<br>Matching starts ${ddmmyyyy(matchFrom)}, with the first receipt or expense in this app. The ${old.toLocaleString('en-IN')} entries before it are kept for reference (find a payment, check the balance) and need nothing.` : ''}${gaps ? ` · <b>${gaps} balance ${gaps === 1 ? 'gap' : 'gaps'}</b> (an SMS may be missing)` : ''}${last ? ` · last balance from the bank ₹ ${fmt(last.balance)} on ${ddmmyyyy(last.date)}${last.time ? ` ${esc(last.time)}` : ''}` : ''}`;
  $('#bank-rows').innerHTML = list.map((e) => {
    const gap = Math.abs(e.gap) >= 1 ? `<div class="bank-gap">⚠ The bank’s balance differs by ₹ ${fmt(e.gap)} from the previous SMS: an SMS may be missing before this one.</div>` : '';
    let m;
    if (e.match) {
      m = `<span class="pill ${e.match.kind === 'other' ? 'past' : 'ok'}">${esc(KIND[e.match.kind] || e.match.kind)}</span> ${esc(e.match.label || '')}
        ${e.match.kind === 'expense' ? ` <button class="link-btn" type="button" data-bank-open="${esc(e.match.id)}">Open</button>` : ''}
        ${can ? ` <button class="link-btn" type="button" data-bank-unlink="${esc(e.id)}">Unlink</button>` : ''}`;
    } else if (history(e)) {
      m = `<span class="muted small">Before this app’s records</span>${can ? ` <button class="link-btn" type="button" data-bank-other="${esc(e.id)}" title="Add a note">Note…</button>` : ''}`;
    } else {
      const cands = candidatesFor(e, sources, takenSet(e.id)).slice(0, 4);
      // 4.22.0: no receipt yet: which unit it is likely from; for a debit, what it was likely for
      const hints = can && e.type === 'credit' && !cands.length && ctx.units ? unitHints(e, { units: ctx.units(), paidBy }) : [];
      const xh = can && e.type === 'debit' && !cands.length ? expenseHint(e, entries, sources.expenses) : null;
      m = `${cands.map((c, i) => `<div class="bank-cand">${c.strong ? '<b title="Cheque / reference number agrees">✓</b> ' : ''}${esc(c.label)}${can ? ` <button class="btn btn-small" type="button" data-bank-link="${esc(e.id)}" data-i="${i}">Link</button>` : ''}</div>`).join('')}
        ${hints.map((h) => `<div class="bank-cand">${h.strong ? '<b title="Paid from this name before">✓</b> ' : ''}<button class="btn btn-small btn-primary" type="button" data-bank-receipt="${esc(e.id)}" data-unit="${esc(h.unitId)}">Receipt for ${esc(unitName(h.unitId))}</button> <span class="muted small">${esc(h.why)}</span></div>`).join('')}
        ${xh ? `<div class="bank-cand"><button class="btn btn-small btn-primary" type="button" data-bank-expense="${esc(e.id)}" data-hint="1">Expense: ${esc(xh.category)}</button> <span class="muted small">to ${esc(xh.payee)}, like ${esc(xh.from)}</span></div>` : ''}
        ${can ? `<div class="bank-acts">${e.type === 'credit' ? `<button class="btn btn-small" type="button" data-bank-receipt="${esc(e.id)}" title="Make a receipt for this credit (choose the unit)">Receipt…</button>` : `<button class="btn btn-small" type="button" data-bank-expense="${esc(e.id)}" title="Enter this debit as an expense">Expense…</button>`}
          <button class="btn btn-small" type="button" data-bank-other="${esc(e.id)}" title="Bank charges, interest, transfer… (a note)">Other…</button>${ctx.canDo('committee') ? `<button class="link-btn" type="button" data-bank-del="${esc(e.id)}" title="Added by mistake">Remove</button>` : ''}</div>` : '<span class="muted">Not matched yet</span>'}`;
    }
    return `<tr${e.match || history(e) ? '' : ' class="bank-open"'}><td>${ddmmyyyy(e.date)}${e.time ? `<br><small>${esc(e.time)}</small>` : ''}</td>
      <td>${esc(e.party || e.detail || e.mode || '')}${e.mode ? ` <small class="muted">${esc(e.mode)}</small>` : ''}<details class="bank-sms"><summary>${e.source === 'statement' ? 'Statement' : 'SMS'}</summary>${esc(e.source === 'statement' ? `${e.detail} · Tran ${e.tranId || ''} · A/c ${e.account}` : e.sms)}</details>${gap}</td>
      <td>${esc(e.chequeNo ? `Chq ${e.chequeNo}` : e.ref || '')}</td>
      <td class="num">${e.type === 'debit' ? fmt(e.amount) : ''}</td><td class="num">${e.type === 'credit' ? fmt(e.amount) : ''}</td>
      <td class="num">${e.balance != null ? fmt(e.balance) : ''}</td><td class="bank-match">${m}</td></tr>`;
  }).join('') || '<tr><td colspan="7" class="muted">No entries for this month.</td></tr>';
  renderMonths();
  renderBills();
}

const unitName = (id) => ctx.units?.().find((u) => u.id === id)?.unit || id;

/* ---------- 4.22.0: month by month, and the bills to attach ---------- */
let monthRows = [], monthTitle = '';
function renderMonths() {
  const acc = $('#bank-acc').value, fy = $('#bank-fy').value, accs = accountsOf();
  const one = acc || (accs.size === 1 ? [...accs.keys()][0] : '');
  const list = withBalanceCheck(entries.filter((e) => !acc || accTail(e.account) === acc));
  const noBill = new Set(billsToAttach(entries, sources.expenses).map((x) => x.entry.id));
  const all = monthSummary(list, { isOpen: (e) => !e.match && !history(e), noBill: (e) => noBill.has(e.id), balances: Boolean(one) });
  monthRows = fy ? all.filter((s) => fyOf(`${s.month}-01`) === fy) : all;
  monthTitle = `${fy ? `FY ${fy}` : 'All years'}${one ? ` · A/c …${one}` : ''}`;
  $('#bank-months-title').textContent = monthTitle;
  if (!monthRows.length) { $('#bank-months').innerHTML = '<p class="muted">No bank entries yet.</p>'; return; }
  const t = summaryTotal(monthRows), cur = $('#bank-month').value;
  const bal = (v) => (v == null ? '' : fmt(v));
  $('#bank-months').innerHTML = `<div class="table-scroll"><table class="reg-table bank-months"><thead><tr><th>Month</th><th class="num">Opening (₹)</th><th class="num">Money in (₹)</th><th class="num">Money out (₹)</th><th class="num">Closing (₹)</th><th class="num">Not matched</th><th class="num">Bills to attach</th></tr></thead><tbody>
    ${[...monthRows].reverse().map((s) => `<tr class="${s.month === cur ? 'bank-cur' : ''}"><td><button class="link-btn" type="button" data-bank-pick="${s.month}">${new Date(`${s.month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</button></td>
      <td class="num">${bal(s.opening)}</td><td class="num">${fmt(s.in)}<span class="sub">${s.inN}</span></td><td class="num">${fmt(s.out)}<span class="sub">${s.outN}</span></td><td class="num">${bal(s.closing)}</td>
      <td class="num">${s.open ? `<strong>${s.open}</strong>` : '✓'}</td><td class="num">${s.noBill || ''}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th>${esc(fy ? `FY ${fy}` : 'Total')}</th><th class="num">${bal(t.opening)}</th><th class="num">${fmt(t.in)}</th><th class="num">${fmt(t.out)}</th><th class="num">${bal(t.closing)}</th><th class="num">${t.open || '✓'}</th><th class="num">${t.noBill || ''}</th></tr></tfoot></table></div>
    ${one ? '' : '<p class="small-note">Choose the account to see the opening and closing balances.</p>'}`;
}
function monthsCsv() {
  const head = ['Month', 'Opening', 'Credits', 'Money in', 'Debits', 'Money out', 'Closing', 'Not matched', 'Bills to attach'];
  const rows = monthRows.map((s) => [s.month, s.opening ?? '', s.inN, s.in, s.outN, s.out, s.closing ?? '', s.open, s.noBill]);
  const text = [[`Bank book month by month: ${monthTitle}`], head, ...rows].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  ctx.saveBlob(new Blob(['\ufeff' + text], { type: 'text/csv' }), `bank-book-months-${$('#bank-fy').value || 'all'}.csv`).catch((err) => msg(ctx.errorText(err)));
}
function monthsPrint() {
  const w = window.open('', '_blank');
  if (!w) return alert('Allow pop-ups for this site to print.');
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Bank book month by month – ${esc(monthTitle)}</title>
    <style>body{font:13px/1.4 system-ui,sans-serif;margin:16mm}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:4px 6px}td.num,th.num{text-align:right}.sub{display:block;font-size:11px;color:#555}button{all:unset}</style></head>
    <body><h2>${esc(ctx.societyName?.() || '')}</h2><h3>Bank book month by month: ${esc(monthTitle)}</h3>${$('#bank-months').innerHTML}<p style="color:#555">From the bank’s statements and SMS kept in the Society’s Bank book. Printed ${new Date().toLocaleString('en-IN')}.</p></body></html>`);
  w.document.close(); w.focus(); w.print();
}

function renderBills() {
  const list = billsToAttach(entries, sources.expenses), can = ctx.canDo('bankBook') || ctx.canDo('approveExpenses');
  $('#bank-bills-box').hidden = !list.length;
  $('#bank-bills-count').textContent = list.length ? String(list.length) : '';
  $('#bank-bills').innerHTML = `<div class="table-scroll"><table class="reg-table"><thead><tr><th>Paid on</th><th>To</th><th>Head</th><th class="num">Amount (₹)</th><th>Voucher</th><th></th></tr></thead><tbody>
    ${list.map(({ entry: e, expense: x }) => `<tr><td>${ddmmyyyy(e.date)}</td><td>${esc(x.payee || e.party || '')}<span class="sub">${esc(e.chequeNo ? `Chq ${e.chequeNo}` : e.ref || '')}</span></td><td>${esc(x.category || '')}</td>
      <td class="num">${fmt(x.amount)}</td><td>${esc(x.voucherNo || (x.status === 'submitted' ? 'waiting for approval' : ''))}</td>
      <td>${can ? `<label class="btn btn-small file-btn">Attach the bill…<input type="file" data-bank-attach="${esc(x.id)}" accept="image/*,application/pdf" multiple hidden></label>` : ''} <button class="link-btn" type="button" data-bank-open="${esc(x.id)}">Open</button></td></tr>`).join('')}</tbody></table></div>`;
}
async function attachBill(expenseId, files, input) {
  const x = sources.expenses.find((y) => y.id === expenseId);
  msg(`Saving the bill for ${x?.payee || ''}…`, true);
  const added = await ctx.attachBill(expenseId, files);
  if (x) x.files = [...(x.files || []), ...added];
  input.value = '';
  msg(`Bill attached to ${x?.voucherNo || 'the expense'} (${x?.payee || ''}).`, true);
  render();
}

/** 4.22.0: after an expense made from a bank debit (Expense…), link them. */
export async function linkExpense(entryId, x) {
  const e = entries.find((y) => y.id === entryId);
  if (!e || e.match || Math.abs((Number(x.amount) || 0) - e.amount) >= 1) return;
  sources.expenses.push(x);
  await setMatch(entryId, { kind: 'expense', id: x.id, label: `${x.voucherNo || 'Expense'} · ${x.payee} · ${x.category} · ${ddmmyyyy(x.date)}`.slice(0, 200) }, null);
}

async function setMatch(id, match, btn) {
  const { F, db, auth } = ctx.fb;
  const e = entries.find((x) => x.id === id);
  await ctx.busy(btn, async () => {
    try {
      const batch = F.writeBatch(db);
      batch.update(F.doc(db, 'bankEntries', id), { match, updatedAt: F.serverTimestamp(), updatedBy: auth.currentUser.uid, updatedByName: ctx.myName() });
      auditIn(batch, ctx.fb, { action: match ? 'bank.match' : 'bank.unmatch', amount: e.amount, refNo: e.chequeNo || e.ref || '',
        detail: `Bank ${e.type} ₹${fmt(e.amount)} on ${ddmmyyyy(e.date)}${e.party ? ` (${e.party})` : ''} ${match ? `matched to ${KIND[match.kind]}: ${match.label}` : `unlinked from ${KIND[e.match?.kind] || ''}: ${e.match?.label || ''}`}`.slice(0, 600) });
      await batch.commit();
      e.match = match;
      const open = openCount();
      $('#bank-count').textContent = open ? String(open) : '';
      render();
    } catch (err) { msg(ctx.errorText(err)); }
  });
}

async function onRowClick(ev) {
  const b = ev.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.bankLink) {
    const e = entries.find((x) => x.id === d.bankLink), c = candidatesFor(e, sources, takenSet(e.id))[Number(d.i)];
    if (c) await setMatch(e.id, { kind: c.kind, id: c.id, ...(c.ids && c.ids.length > 1 ? { ids: c.ids } : {}), label: c.label.slice(0, 200) }, b);
  } else if (d.bankUnlink) {
    if (confirm('Unlink this bank entry? The receipt or expense itself is not changed.')) await setMatch(d.bankUnlink, null, b);
  } else if (d.bankOther) {
    const e = entries.find((x) => x.id === d.bankOther);
    const note = prompt(`What is this ${e.type} of ₹ ${fmt(e.amount)}? (e.g. bank charges, interest from the bank, transfer to the FD account, opening balance)`, e.type === 'debit' ? 'Bank charges' : 'Interest from the bank');
    if (note && note.trim()) await setMatch(e.id, { kind: 'other', id: '', label: note.trim().slice(0, 200) }, b);
  } else if (d.bankReceipt) {
    ctx.recordReceiptFrom(entries.find((x) => x.id === d.bankReceipt), d.unit || '');
  } else if (d.bankExpense) {
    const e = entries.find((x) => x.id === d.bankExpense);
    ctx.addExpenseFrom(e, expenseHint(e, entries, sources.expenses));
  } else if (d.bankOpen) {
    ctx.openExpense(d.bankOpen);
  } else if (d.bankDel) {
    const e = entries.find((x) => x.id === d.bankDel);
    await ctx.busy(b, async () => {
      try {
        if (!await guardedDelete(ctx.fb, { kind: 'Bank book entry', title: `${e.type} ₹${fmt(e.amount)} ${ddmmyyyy(e.date)} ${e.party || ''}`.trim(), data: e,
          question: `Remove this entry from the bank book (₹ ${fmt(e.amount)} on ${ddmmyyyy(e.date)})? Use this only for an SMS added by mistake (e.g. another account).` }, async (reason) => {
          const { F, db } = ctx.fb, batch = F.writeBatch(db);
          batch.delete(F.doc(db, 'bankEntries', e.id));
          auditIn(batch, ctx.fb, { action: 'bank.remove', amount: e.amount, reason, detail: `Removed from the bank book: ${e.type} ₹${fmt(e.amount)} on ${ddmmyyyy(e.date)} – ${e.sms}`.slice(0, 600) });
          await batch.commit();
        })) return;
        entries = entries.filter((x) => x.id !== e.id); render();
      } catch (err) { msg(ctx.errorText(err)); }
    });
  }
}

/** After a receipt made from a bank credit: link them. */
export async function linkReceipt(entryId, r) {
  const e = entries.find((x) => x.id === entryId);
  if (!e || e.match || Math.abs((Number(r.amount) || 0) - e.amount) >= 1) return;   // a different receipt was made after all
  await setMatch(entryId, { kind: 'payment', id: r.id, label: `Receipt ${r.receiptNo} · ${r.unit} ${r.name || ''} · ${r.mode}${r.reference ? ` ${r.reference}` : ''} · ${r.date}`.slice(0, 200) }, null);
  await loadBankBook();
}

function csv() {
  const list = shown();
  const head = ['Date', 'Time', 'Account', 'Particulars', 'Mode', 'Cheque no', 'Reference', 'Debit', 'Credit', 'Balance (bank)', 'Matched to', 'Balance gap', 'SMS'];
  const rows = list.map((e) => [e.date, e.time, e.account, e.party || e.detail, e.mode, e.chequeNo, e.ref, e.type === 'debit' ? e.amount : '', e.type === 'credit' ? e.amount : '', e.balance ?? '',
    e.match ? `${KIND[e.match.kind]}: ${e.match.label}` : '', Math.abs(e.gap) >= 1 ? e.gap : '', e.sms]);
  const text = [head, ...rows].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  ctx.saveBlob(new Blob(['﻿' + text], { type: 'text/csv' }), `bank-book-${$('#bank-month').value || 'all'}.csv`).catch((err) => msg(ctx.errorText(err)));
}

export { bankOrder };
