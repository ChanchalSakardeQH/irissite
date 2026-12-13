// 4.1.0: the expenses register on the accounts page: old cash book entries typed in page by page or imported
// (Excel, CSV, Tally), the register year → month → day, and the vouchers still to collect.
// Cash book entries are expenses (expenses/{id}) with source 'cashbook', recorded as approved by the Chairman,
// the Treasurer or the Website administrator; each is logged in its history and in the activity trail.
import { esc } from './data.js';
import { auditNow } from './audit.js';
import { MODES, VOUCHERS, voucherState, registerHTML, filterRows, registerCsv, vouchersHTML, checklistHTML, fyOf, money, isContra, fyRange } from './expregister.js';
import { parseCsv, readXlsx, detectColumns, rowsToEntries } from './cashimport.js';
import { fromTally, fromBank, notYetRecorded, byYear } from './prefill.js';
import { loadTallyArchive } from './accounts.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const PAGE = 200;                       // lines in the grid at a time
const MODE_KEYS = Object.keys(MODES);
const REF_HINT = { cheque: 'Cheque no.', bank: 'Transaction / UTR', upi: 'UPI reference', card: 'Card / reference', behalf: 'Who paid', adjusted: 'Unit / against what', contraToBank: 'Slip / cheque no.', contraToCash: 'Cheque no.', cash: '' };

let ctx = null;          // from expenses.js: fb, uid, me, can, busy, setMsg, saveBlob, errorText, uploadFiles, openExpense, heads, reloadList
let rows = [];           // approved expenses for the register (loaded when needed)
let loaded = false;
let state = {};          // register level { fy, month, day }
let pageFiles = [];      // scans of the cash book page
let queue = [];          // imported lines waiting to be loaded into the grid
let editing = null;      // a cash book entry being corrected
const rowFiles = new Map();   // grid row key → files chosen for that line's voucher

const today = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function initCashbook(c) {
  ctx = c;
  wireRegister();
  wireGrid();
  wireImport();
  wireVouchers();
  wirePrefill();
}

export async function loadRegister(force = false) {
  if (loaded && !force) return rows;
  const { F, db } = ctx.fb;
  rows = (await F.getDocs(F.query(F.collection(db, 'expenses'), F.where('status', '==', 'approved')))).docs.map((d) => ({ id: d.id, ...d.data() }));
  loaded = true;
  return rows;
}
export const registerDirty = () => { loaded = false; };

/* ---------------- register: year → month → day ---------------- */

function regFilters() {
  return { head: $('#reg-head').value, mode: $('#reg-mode').value, voucher: $('#reg-voucher').value, source: $('#reg-source').value, q: $('#reg-q').value };
}
export async function renderRegister() {
  const box = $('#reg-body');
  if (!loaded) box.innerHTML = '<p class="muted">Loading every expense…</p>';
  await loadRegister();
  const heads = [...new Set(rows.map((e) => e.category).filter(Boolean))].sort();
  const sel = $('#reg-head'), cur = sel.value;
  sel.innerHTML = `<option value="">All heads</option>${heads.map((h) => `<option${h === cur ? ' selected' : ''}>${esc(h)}</option>`).join('')}`;
  box.innerHTML = registerHTML(filterRows(rows, regFilters()), state, { today: today() });
}
function wireRegister() {
  $('#reg-voucher').innerHTML = `<option value="">Any</option>${Object.entries(VOUCHERS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}`;
  ['#reg-head', '#reg-mode', '#reg-voucher', '#reg-source'].forEach((s) => $(s).addEventListener('change', renderRegister));
  $('#reg-q').addEventListener('input', renderRegister);
  $('#reg-body').addEventListener('click', (ev) => {
    const go = ev.target.closest('[data-reg-go]');
    if (go) {
      const [k, v] = go.dataset.regGo.split(':');
      state = k === 'all' ? {} : k === 'fy' ? { fy: v } : k === 'month' ? { fy: fyOf(`${v}-01`), month: v } : { fy: fyOf(v), month: v.slice(0, 7), day: v };
      renderRegister();
      $('#reg-body').scrollIntoView({ block: 'nearest' });
      return;
    }
    const o = ev.target.closest('[data-reg-open]');
    if (o) ctx.openExpense(rows.find((e) => e.id === o.dataset.regOpen));
  });
  $('#reg-csv').addEventListener('click', async () => {
    await loadRegister();
    const list = filterRows(rows, regFilters()).filter((e) => (!state.fy || fyOf(e.date) === state.fy) && (!state.month || e.date.startsWith(state.month)) && (!state.day || e.date === state.day));
    const name = `expenses-register-${state.day || state.month || (state.fy ? `FY${state.fy}` : 'all-years')}.csv`;
    ctx.saveBlob(new Blob(['﻿' + registerCsv(list)], { type: 'text/csv' }), name).catch((err) => alert(ctx.errorText(err)));
  });
  $('#reg-print').addEventListener('click', () => printPane('register'));
}

export function printPane(pane) {
  document.body.classList.add('printing-exp');
  document.body.dataset.printPane = pane;
  const done = () => { document.body.classList.remove('printing-exp'); delete document.body.dataset.printPane; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
  setTimeout(done, 60000);
}

/* ---------------- vouchers to collect ---------------- */

export async function renderVouchers() {
  const box = $('#vc-body');
  if (!loaded) box.innerHTML = '<p class="muted">Loading…</p>';
  await loadRegister();
  const fy = $('#vc-fy').value;
  const years = fyRange(rows, '2011-12', today());
  const sel = $('#vc-fy');
  if (sel.options.length !== years.length + 1) sel.innerHTML = `<option value="">All years</option>${years.map((y) => `<option value="${y}"${y === fy ? ' selected' : ''}>FY ${y}</option>`).join('')}`;
  const list = rows.filter((e) => !fy || fyOf(e.date) === fy);
  const st = $('#vc-state').value;
  box.innerHTML = st === 'all' ? checklistHTML(rows, fy ? [fy] : years, { canCheck: ctx.can('committee') }) : vouchersHTML(list, st);
  $('#vc-print-head').textContent = `${document.title.split('–')[1]?.trim() || ''} · ${$('#vc-state').selectedOptions[0].textContent}${fy ? `, FY ${fy}` : ', all years'} · printed ${new Date().toLocaleDateString('en-IN')}`;
}
/** 4.2.1: marks a voucher checked against the paper (or undoes it); who and when are kept. */
async function toggleChecked(id, btn) {
  const e = rows.find((x) => x.id === id);
  if (!e) return;
  const { F, db } = ctx.fb;
  await ctx.busy(btn, async () => {
    try {
      const on = !e.voucherCheckedAt;
      const patch = on ? { voucherCheckedBy: ctx.uid(), voucherCheckedByName: ctx.me()?.name || '', voucherCheckedAt: F.serverTimestamp() }
        : { voucherCheckedBy: null, voucherCheckedByName: null, voucherCheckedAt: null };
      await F.updateDoc(F.doc(db, 'expenses', id), patch);
      Object.assign(e, on ? { voucherCheckedBy: ctx.uid(), voucherCheckedByName: ctx.me()?.name || '', voucherCheckedAt: new Date() } : { voucherCheckedBy: null, voucherCheckedByName: null, voucherCheckedAt: null });
      renderVouchers();
    } catch (err) { alert(ctx.errorText(err)); }
  });
}
function wireVouchers() {
  ['#vc-state', '#vc-fy'].forEach((s) => $(s).addEventListener('change', renderVouchers));
  $('#vc-body').addEventListener('click', (ev) => {
    const c = ev.target.closest('[data-vc-check]');
    if (c) { toggleChecked(c.dataset.vcCheck, c); return; }
    const o = ev.target.closest('[data-reg-open]');
    if (o) ctx.openExpense(rows.find((e) => e.id === o.dataset.regOpen));
  });
  $('#vc-print').addEventListener('click', () => printPane('vouchers'));
  $('#vc-csv').addEventListener('click', async () => {
    await loadRegister();
    const fy = $('#vc-fy').value, st = $('#vc-state').value;
    const list = rows.filter((e) => (st === 'all' || voucherState(e) === st) && (!fy || fyOf(e.date) === fy));
    ctx.saveBlob(new Blob(['﻿' + registerCsv(list)], { type: 'text/csv' }), `vouchers-${st}-${fy || 'all-years'}.csv`).catch((err) => alert(ctx.errorText(err)));
  });
}

/* ---------------- cash book page: the grid ---------------- */

let keySeq = 0;
function gridRow(r = {}) {
  const key = `r${++keySeq}`;
  const mode = r.payMode || $('#cb-form [name=mode]').value || 'cash';
  const ref = r.payMode === 'behalf' ? r.behalfName : r.payMode === 'adjusted' ? r.adjustedUnit || r.payRef : r.payRef;
  return `<tr data-key="${key}"${r.origin ? ` data-origin="${esc(r.origin)}"` : ''}${r.cashBookRef ? ` data-ref="${esc(r.cashBookRef)}"` : ''}${r.include === false ? ' class="cb-off"' : ''}>
    <td><input type="checkbox" name="c_inc" ${r.include === false ? '' : 'checked'} aria-label="Include this line" title="Include this line"></td>
    <td><input type="date" name="c_date" value="${esc(r.date || '')}" min="2000-01-01" max="${today()}" aria-label="Date"></td>
    <td><input type="text" name="c_vno" maxlength="40" value="${esc(r.voucherNo || '')}" aria-label="Voucher no." class="cb-short"></td>
    <td><input type="text" name="c_head" maxlength="80" list="cb-heads" value="${esc(r.category || '')}" aria-label="Head"></td>
    <td><input type="text" name="c_payee" maxlength="120" value="${esc(r.payee || '')}" aria-label="Paid to"></td>
    <td><input type="text" name="c_what" maxlength="500" value="${esc(r.description || '')}" aria-label="What for"></td>
    <td><select name="c_mode" aria-label="How paid">${MODE_KEYS.map((k) => `<option value="${k}"${k === mode ? ' selected' : ''}>${esc(MODES[k])}</option>`).join('')}</select></td>
    <td><input type="text" name="c_ref" maxlength="80" value="${esc(ref || '')}" placeholder="${esc(REF_HINT[mode] || '')}" aria-label="Cheque, reference or person"></td>
    <td><input type="number" name="c_amt" min="0.01" step="0.01" inputmode="decimal" value="${r.amount || ''}" aria-label="Amount" class="cb-amt"></td>
    <td><select name="c_vs" aria-label="Voucher">${Object.entries(VOUCHERS).map(([k, v]) => `<option value="${k}"${k === (r.voucherState || $('#cb-form [name=vstate]').value) ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></td>
    <td><label class="btn btn-small cb-scan" title="Voucher photo or PDF">📎<input type="file" name="c_file" accept="image/*,application/pdf" multiple hidden></label><span class="cb-nfiles"></span></td>
    <td><button class="btn btn-small" type="button" data-cb-del aria-label="Remove line">✕</button></td></tr>`;
}
function readGrid() {
  return $$('#cb-rows tr').map((tr) => {
    const v = (n) => $(`[name=${n}]`, tr).value.trim();
    const mode = v('c_mode'), ref = v('c_ref');
    return {
      key: tr.dataset.key, origin: tr.dataset.origin || '', rowRef: tr.dataset.ref || '', include: $('[name=c_inc]', tr).checked, date: v('c_date'), voucherNo: v('c_vno').slice(0, 40), category: v('c_head').replace(/\s+/g, ' ').slice(0, 80),
      payee: v('c_payee').replace(/\s+/g, ' ').slice(0, 120), description: v('c_what').slice(0, 500), payMode: mode, ref: ref.slice(0, 80), amount: r2(v('c_amt')), voucherState: v('c_vs')
    };
  }).filter((r) => r.amount || r.date || r.category || r.payee || r.description);
}
function gridTotal() {
  const list = readGrid().filter((r) => r.include);
  const exp = list.filter((r) => !/^contra/.test(r.payMode)).reduce((s, r) => s + r.amount, 0), con = list.filter((r) => /^contra/.test(r.payMode)).reduce((s, r) => s + r.amount, 0);
  $('#cb-total').textContent = list.length ? `${list.length} line${list.length === 1 ? '' : 's'} · expenses ${money(exp)}${con ? ` · contra ${money(con)}` : ''}` : '';
}
function renderPageFiles() {
  $('#cb-page-files').innerHTML = pageFiles.map((f, i) => `<li><span class="file-ico">${f.type === 'application/pdf' ? 'PDF' : 'IMG'}</span><span>${esc(f.name)}</span>
    <button class="btn btn-small" type="button" data-cb-unpage="${i}" aria-label="Remove ${esc(f.name)}">Remove</button></li>`).join('');
}
function addRows(list) {
  $('#cb-rows').insertAdjacentHTML('beforeend', list.map(gridRow).join(''));
  gridTotal();
}
function resetGrid(lines = 5) {
  rowFiles.clear(); pageFiles = []; renderPageFiles();
  $('#cb-rows').innerHTML = '';
  addRows(Array.from({ length: lines }, () => ({})));
}
function showQueue() {
  $('#cb-queue').textContent = queue.length ? `${queue.length} more imported line${queue.length === 1 ? '' : 's'} waiting: they load after this page is saved.` : '';
}

function wireGrid() {
  const f = $('#cb-form');
  f.mode.innerHTML = MODE_KEYS.filter((k) => !/^contra/.test(k)).map((k) => `<option value="${k}">${esc(MODES[k])}</option>`).join('');
  f.vstate.innerHTML = Object.entries(VOUCHERS).filter(([k]) => k !== 'scanned').map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
  resetGrid();
  $('#cb-add').addEventListener('click', () => addRows([{}]));
  $('#cb-add10').addEventListener('click', () => addRows(Array.from({ length: 10 }, () => ({}))));
  $('#cb-rows').addEventListener('click', (ev) => {
    const del = ev.target.closest('[data-cb-del]');
    if (del) { const tr = del.closest('tr'); rowFiles.delete(tr.dataset.key); tr.remove(); gridTotal(); }
  });
  $('#cb-rows').addEventListener('change', (ev) => {
    const tr = ev.target.closest('tr');
    if (ev.target.name === 'c_file') {
      const files = [...ev.target.files].slice(0, 5);
      rowFiles.set(tr.dataset.key, files);
      $('.cb-nfiles', tr).textContent = files.length ? ` ${files.length}` : '';
      if (files.length) $('[name=c_vs]', tr).value = 'scanned';
      ev.target.value = '';
    }
    if (ev.target.name === 'c_mode') $('[name=c_ref]', tr).placeholder = REF_HINT[ev.target.value] || '';
    if (ev.target.name === 'c_inc') tr.classList.toggle('cb-off', !ev.target.checked);
    gridTotal();
  });
  $('#cb-rows').addEventListener('input', gridTotal);
  $('#cb-page').addEventListener('change', (ev) => { pageFiles = [...pageFiles, ...ev.target.files].slice(0, 5); ev.target.value = ''; renderPageFiles(); });
  $('#cb-page-files').addEventListener('click', (ev) => { const b = ev.target.closest('[data-cb-unpage]'); if (b) { pageFiles.splice(+b.dataset.cbUnpage, 1); renderPageFiles(); } });
  $('#cb-cancel').addEventListener('click', () => stopEdit());
  f.addEventListener('submit', (ev) => { ev.preventDefault(); savePage(ev.submitter || $('#cb-save')); });
}

export function fillHeads(heads) {
  const used = new Set([...heads, ...rows.map((e) => e.category).filter(Boolean)]);
  $('#cb-heads').innerHTML = [...used].sort().map((h) => `<option value="${esc(h)}">`).join('');
  const withs = [...new Set(rows.map((e) => e.voucherWith).filter(Boolean))];
  $('#cb-with').innerHTML = withs.map((w) => `<option value="${esc(w)}">`).join('');
}

/** Checks the lines; returns the problems (line numbers as on screen). */
function problems(list) {
  const out = [], t = today();
  list.forEach((r, i) => {
    const n = i + 1;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || r.date < '2000-01-01' || r.date > t) out.push(`line ${n}: date`);
    if (!(r.amount > 0 && r.amount < 10000000)) out.push(`line ${n}: amount`);
    if (!r.category && !/^contra/.test(r.payMode)) out.push(`line ${n}: head`);
    if (r.payMode === 'behalf' && !r.ref) out.push(`line ${n}: who paid on the Society’s behalf`);
  });
  return out;
}

function recordOf(r, base) {
  const contra = /^contra/.test(r.payMode);
  const rec = {
    date: r.date, month: r.date.slice(0, 7), fy: fyOf(r.date), amount: r.amount, category: contra ? 'Contra' : r.category, payee: r.payee,
    description: r.description, billNo: '', paidBy: 'society', payMode: r.payMode,
    payRef: ['cheque', 'bank', 'upi', 'card', 'contraToBank', 'contraToCash'].includes(r.payMode) ? r.ref.slice(0, 60) : '',
    behalfName: r.payMode === 'behalf' ? r.ref.slice(0, 80) : '', adjustedUnit: r.payMode === 'adjusted' ? r.ref.slice(0, 80) : '',
    voucherNo: r.voucherNo, voucherState: r.voucherState, voucherWith: r.voucherState === 'missing' ? base.with : '', cashBookRef: (r.rowRef || base.ref).slice(0, 80),
    ...(r.origin ? { origin: r.origin } : {})
  };
  return rec;
}

async function savePage(btn) {
  const f = $('#cb-form');
  ctx.setMsg(f, '');
  const all = readGrid().filter((r) => r.include);
  if (!all.length) return ctx.setMsg(f, 'Fill in at least one line.');
  const bad = problems(all);
  if (bad.length) return ctx.setMsg(f, `Please check: ${bad.slice(0, 8).join(', ')}${bad.length > 8 ? ` and ${bad.length - 8} more` : ''}.`);
  const base = { ref: f.ref.value.trim().slice(0, 80), with: f.with.value.trim().slice(0, 80) };
  if (all.some((r) => r.voucherState === 'missing') && !base.with && !editing) return ctx.setMsg(f, 'Some vouchers are missing: write who has them (e.g. the previous committee), so the list to collect them says so.');
  const needFiles = pageFiles.length || [...rowFiles.values()].some((x) => x.length);
  if (needFiles && !ctx.filesReady()) return ctx.setMsg(f, 'Scans can’t be kept until the Society’s Google Drive is connected (Expenses → Set-up). Remove the scans or connect it first.');
  await ctx.busy(btn, async () => {
    try {
      const { F, db } = ctx.fb;
      const me = ctx.me(), uid = ctx.uid();
      // the page scans once, kept in the month of the first line; each line's own voucher scans in its month
      const first = all.reduce((m, r) => (r.date < m ? r.date : m), all[0].date);
      let pageUp = [];
      if (pageFiles.length) {
        ctx.setMsg(f, 'Keeping the page scan…', true);
        pageUp = await ctx.uploadFiles(pageFiles, { kind: 'cashbook', date: first, amount: all.filter((r) => !/^contra/.test(r.payMode)).reduce((s, r) => s + r.amount, 0), category: 'Cash book page', payee: base.ref || `${all.length} lines`, description: base.ref });
      }
      if (editing) return await saveCorrection(all[0], base, pageUp);
      const groupId = all.length > 1 ? `cb-${Date.now().toString(36)}` : '';
      const recs = [];
      for (let i = 0; i < all.length; i++) {
        const r = all[i], own = rowFiles.get(r.key) || [];
        let up = [];
        if (own.length) {
          ctx.setMsg(f, `Keeping the voucher of line ${i + 1}…`, true);
          up = await ctx.uploadFiles(own, { kind: 'cashbook', date: r.date, amount: r.amount, category: r.category, payee: r.payee, description: r.description });
        }
        const files = [...up, ...pageUp].slice(0, 10);
        recs.push({ ...recordOf(r, base), voucherState: up.length ? 'scanned' : r.voucherState, files, ...(groupId ? { groupId, groupLine: i + 1, fileMonth: first.slice(0, 7) } : {}) });
      }
      // in batches: each line and its first history step
      for (let i = 0; i < recs.length; i += 200) {
        ctx.setMsg(f, `Saving lines ${i + 1}–${Math.min(i + 200, recs.length)} of ${recs.length}…`, true);
        const b = F.writeBatch(db);
        recs.slice(i, i + 200).forEach((rec) => {
          const ref = F.doc(F.collection(db, 'expenses'));
          b.set(ref, { ...rec, source: 'cashbook', status: 'approved', submittedBy: uid, submittedByName: me?.name || '', submittedByRole: me?.role || '', submittedAt: F.serverTimestamp() });
          b.set(F.doc(F.collection(db, 'expenses', ref.id, 'log')), { action: 'recorded from the cash book', text: `${base.ref ? `${base.ref}; ` : ''}${MODES[rec.payMode]}; ${VOUCHERS[rec.voucherState]}`.slice(0, 300), by: uid, byName: me?.name || '', at: F.serverTimestamp() });
        });
        await b.commit();
      }
      const total = recs.filter((r) => !isContra(r)).reduce((s, r) => s + r.amount, 0);
      await auditNow(ctx.fb, { action: 'expense.cashbook', count: recs.length, amount: r2(total), refNo: base.ref,
        detail: `${recs.length} cash book line${recs.length === 1 ? '' : 's'} recorded (${recs[0].date}${recs.length > 1 ? ` to ${recs[recs.length - 1].date}` : ''}), expenses ${money(total)}; vouchers missing: ${recs.filter((r) => r.voucherState === 'missing').length}` }).catch(() => {});
      loaded = false;
      const next = queue.splice(0, PAGE);
      resetGrid(next.length ? 0 : 5);
      if (next.length) addRows(next);
      showQueue();
      ctx.setMsg(f, `Saved ${recs.length} line${recs.length === 1 ? '' : 's'} (${money(total)}).${next.length ? ` The next ${next.length} imported lines are below: check them and save.` : ''}`, true);
      ctx.reloadList?.();
    } catch (err) { ctx.setMsg(f, esc(ctx.errorText(err))); }
  });
}

/* ---------------- correcting one cash book entry ---------------- */

export function editEntry(e) {
  editing = e;
  resetGrid(0);
  const f = $('#cb-form');
  addRows([{ ...e, voucherState: voucherState(e) }]);
  f.ref.value = e.cashBookRef || ''; f.with.value = e.voucherWith || '';
  $('#cb-title').textContent = `Correct a cash book entry: ${e.voucherNo || e.date}`;
  $('#cb-save').textContent = 'Save the correction';
  $('#cb-cancel').hidden = false;
  $('#cb-add').hidden = $('#cb-add10').hidden = true;
  $('#cb-import-box').hidden = $('#cb-prefill-box').hidden = true;
  ctx.setMsg(f, `${(e.files || []).length} scan${(e.files || []).length === 1 ? '' : 's'} already kept; scans added here are added to them.`, true);
}
function stopEdit() {
  editing = null;
  $('#cb-title').textContent = 'Cash book: past years';
  $('#cb-save').textContent = 'Save this page';
  $('#cb-cancel').hidden = true;
  $('#cb-add').hidden = $('#cb-add10').hidden = false;
  $('#cb-import-box').hidden = $('#cb-prefill-box').hidden = false;
  const f = $('#cb-form'); f.ref.value = ''; f.with.value = '';
  resetGrid();
  ctx.setMsg(f, '');
}
async function saveCorrection(r, base, pageUp) {
  const { F, db } = ctx.fb, f = $('#cb-form'), e = editing;
  const own = rowFiles.get(r.key) || [];
  const up = own.length ? await ctx.uploadFiles(own, { kind: 'cashbook', date: r.date, amount: r.amount, category: r.category, payee: r.payee, description: r.description }) : [];
  const files = [...(e.files || []), ...up, ...pageUp].slice(0, 10);
  const rec = { ...recordOf(r, base), voucherWith: r.voucherState === 'missing' ? base.with : '', voucherState: up.length ? 'scanned' : r.voucherState, files };
  const changed = Object.keys(rec).filter((k) => JSON.stringify(rec[k] ?? '') !== JSON.stringify(e[k] ?? ''));
  if (!changed.length) { ctx.setMsg(f, 'Nothing changed.'); return; }
  await F.updateDoc(F.doc(db, 'expenses', e.id), { ...rec, updatedAt: F.serverTimestamp() });
  const words = changed.filter((k) => k !== 'files').map((k) => `${k}: ${String(e[k] ?? '')} → ${String(rec[k] ?? '')}`).join('; ') + (up.length || pageUp.length ? `; ${up.length + pageUp.length} scan(s) added` : '');
  await F.addDoc(F.collection(db, 'expenses', e.id, 'log'), { action: 'corrected', text: words.slice(0, 300), by: ctx.uid(), byName: ctx.me()?.name || '', at: F.serverTimestamp() });
  await auditNow(ctx.fb, { action: 'expense.cashbookEdit', amount: rec.amount, refNo: rec.voucherNo || rec.date, detail: `Cash book entry ${rec.voucherNo || ''} of ${rec.date} corrected: ${words}`.slice(0, 500) }).catch(() => {});
  loaded = false;
  stopEdit();
  ctx.setMsg(f, 'Correction saved.', true);
  ctx.reloadList?.();
}

/* ---------------- 4.1.1: prefill from the Tally books and the bank book ---------------- */

let found = null;
function wirePrefill() {
  $('#pf-find').addEventListener('click', (ev) => ctx.busy(ev.currentTarget, findPayments));
  $('#pf-out').addEventListener('click', (ev) => { if (ev.target.closest('#pf-load')) loadFound(); });
}
export function prefillDefaults() {
  // up to the day before the first expense kept on the website (those have their bills already)
  const web = rows.filter((e) => e.source !== 'cashbook' && e.date).map((e) => e.date).sort()[0];
  if (!$('#pf-to').value) $('#pf-to').value = web ? new Date(new Date(`${web}T00:00:00Z`) - 86400000).toISOString().slice(0, 10) : today();
}
async function findPayments() {
  const out = $('#pf-out');
  const from = $('#pf-from').value || '2000-01-01', to = $('#pf-to').value || today();
  out.innerHTML = '<p class="muted">Reading the Tally books and the bank book…</p>';
  try {
    const { F, db } = ctx.fb;
    await loadRegister(true);
    let tally = [], bank = [], note = [];
    let archive = null;
    if ($('#pf-tally').checked) {
      archive = await loadTallyArchive(ctx.fb).catch(() => null);
      if (archive) tally = fromTally(archive, { from, to });
      else note.push('No Tally books archive is kept yet (Settings → Tally migration, with “keep the whole Tally books”).');
    }
    if ($('#pf-bank').checked) {
      const snap = await F.getDocs(F.query(F.collection(db, 'bankEntries'), F.where('type', '==', 'debit')));
      const entries = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      if (!entries.length) note.push('The bank book has no withdrawals yet (Payments → Bank book: import the statements or SMS).');
      bank = fromBank(entries, archive ? fromTally(archive) : [], { from, to });
    }
    const { kept, skipped } = notYetRecorded([...tally, ...bank], rows);
    kept.sort((a, b) => a.date.localeCompare(b.date));
    found = kept;
    const years = byYear(kept);
    const missing = kept.filter((l) => l.voucherState === 'missing');
    out.innerHTML = `${note.map((n) => `<p class="muted small-note">${esc(n)}</p>`).join('')}
      <p><strong>${kept.length}</strong> payment${kept.length === 1 ? '' : 's'} not yet in the register (${kept.filter((l) => l.source === 'tally').length} from Tally, ${kept.filter((l) => l.source === 'bank').length} from the bank book not in Tally; ${skipped.length} already recorded left out). Vouchers to collect: <strong>${missing.length}</strong>, ${money(missing.reduce((s, l) => s + l.amount, 0))}.</p>
      ${years.length ? `<div class="table-scroll"><table><thead><tr><th>Financial year</th><th class="num">From Tally</th><th class="num">From the bank</th><th class="num">Expenses (₹)</th><th class="num">Vouchers to collect</th></tr></thead><tbody>
        ${years.map(([fy, o]) => `<tr><td>FY ${fy}</td><td class="num">${o.tally}</td><td class="num">${o.bank}</td><td class="num">${money(o.amount).replace('₹ ', '')}</td><td class="num">${o.missing}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${kept.length ? `<div class="form-actions"><button class="btn btn-primary" type="button" id="pf-load">Load into the grid to check${kept.length > PAGE ? ` (${PAGE} at a time)` : ''}</button></div>` : ''}`;
  } catch (err) { out.innerHTML = `<p class="form-msg">${esc(ctx.errorText(err))}</p>`; }
}
function loadFound() {
  if (!found?.length) return;
  if (readGrid().length && !confirm('The lines already in the grid are replaced by the payments found. Continue?')) return;
  const f = $('#cb-form');
  f.with.value = $('#pf-with').value.trim() || f.with.value || 'Previous committee';
  if (!f.ref.value) f.ref.value = 'From the Tally books / bank book';
  queue = found.slice(PAGE);
  resetGrid(0);
  addRows(found.slice(0, PAGE));
  showQueue();
  ctx.setMsg(f, `${Math.min(PAGE, found.length)} payment${found.length === 1 ? '' : 's'} loaded, oldest first. Check the heads (bank lines say “Unclassified”: change them if you know), untick any that is not an expense of the Society, then save. Missing vouchers are listed with “${esc(f.with.value)}”.`, true);
  found = null;
  $('#pf-out').innerHTML = '';
  f.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------------- import from Excel / CSV / Tally ---------------- */

let imported = null;     // { entries, skipped, det, name }
function wireImport() {
  $('#cb-file').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    const box = $('#cb-import');
    box.innerHTML = '<p class="muted">Reading…</p>';
    try {
      const raw = /\.xlsx$/i.test(file.name) ? await readXlsx(await file.arrayBuffer())
        : /\.xls$/i.test(file.name) ? (() => { throw new Error('This is an old Excel (.xls) file. Open it in Excel and “Save As” Excel Workbook (.xlsx) or CSV, then choose that file.'); })()
        : parseCsv(await file.text());
      const det = detectColumns(raw);
      if (!det) throw new Error('No column for the date and the amount was found. The first rows should have headings such as Date, Voucher No., Particulars / Head, Paid to, Narration, Amount (or Debit / Credit).');
      imported = { raw, det, name: file.name };
      showImport();
    } catch (err) { box.innerHTML = `<p class="form-msg">${esc(ctx.errorText(err))}</p>`; }
  });
  $('#cb-import').addEventListener('change', (ev) => { if (ev.target.closest('[data-imp-opt]')) showImport(); });
  $('#cb-import').addEventListener('click', (ev) => { if (ev.target.closest('#cb-imp-load')) loadImport(); });
}
function importOpts() {
  return { payMode: $('#cb-imp-mode')?.value || 'cash', voucherState: $('#cb-imp-vs')?.value || 'physical' };
}
function showImport() {
  const { raw, det, name } = imported;
  const opts = importOpts();
  const { entries, skipped } = rowsToEntries(raw, det, opts);
  imported.entries = entries;
  const LABEL = { date: 'Date', voucherNo: 'Voucher no.', vchType: 'Voucher type', category: 'Head / ledger', payee: 'Paid to', description: 'What for / narration', mode: 'How paid', payRef: 'Cheque / reference', debit: 'Amount / debit', credit: 'Credit', voucherState: 'Voucher kept' };
  const header = raw[det.header];
  const found = Object.entries(det.cols).map(([k, j]) => `<li><strong>${esc(LABEL[k] || k)}</strong>: column “${esc(header[j])}”</li>`).join('');
  const skip = Object.entries(skipped).map(([k, n]) => `${n} ${k === 'received' ? 'money received' : k === 'noAmount' ? 'without an amount' : k === 'balance' ? 'opening / closing balance' : esc(k)}`).join(', ');
  const exp = entries.filter((e) => e.include && !/^contra/.test(e.payMode)), journals = entries.filter((e) => !e.include);
  const span = entries.length ? `${entries.reduce((m, e) => (e.date < m ? e.date : m), entries[0].date)} to ${entries.reduce((m, e) => (e.date > m ? e.date : m), entries[0].date)}` : '';
  const cur = opts;
  $('#cb-import').innerHTML = `<p><strong>${esc(name)}</strong>${det.tally ? ' (Tally export)' : ''}: ${entries.length} line${entries.length === 1 ? '' : 's'} found${span ? `, ${span}` : ''}; expenses ${money(exp.reduce((s, e) => s + e.amount, 0))}.</p>
    <ul class="small-note">${found}</ul>
    ${skip ? `<p class="muted small-note">Left out: ${skip}.</p>` : ''}
    ${journals.length ? `<p class="muted small-note">${journals.length} journal entr${journals.length === 1 ? 'y is' : 'ies are'} loaded unticked as “In lieu: adjusted against dues”: tick the ones that are expenses.</p>` : ''}
    <div class="form-row">
      <label>How paid, when the file doesn’t say<select id="cb-imp-mode" data-imp-opt>${['cash', 'cheque', 'bank', 'upi'].map((k) => `<option value="${k}"${k === cur.payMode ? ' selected' : ''}>${esc(MODES[k])}</option>`).join('')}</select></label>
      <label>Vouchers, when the file doesn’t say<select id="cb-imp-vs" data-imp-opt>${Object.entries(VOUCHERS).filter(([k]) => k !== 'scanned').map(([k, v]) => `<option value="${k}"${k === cur.voucherState ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
    </div>
    <div class="form-actions"><button class="btn btn-primary" type="button" id="cb-imp-load"${entries.length ? '' : ' disabled'}>Load into the grid to check${entries.length > PAGE ? ` (${PAGE} at a time)` : ''}</button></div>`;
}
function loadImport() {
  const list = imported?.entries || [];
  if (!list.length) return;
  const cur = readGrid();
  if (cur.length && !confirm('The lines already in the grid are replaced by the imported ones. Continue?')) return;
  queue = list.slice(PAGE);
  resetGrid(0);
  addRows(list.slice(0, PAGE));
  const f = $('#cb-form');
  if (!f.ref.value) f.ref.value = `Imported from ${imported.name}`.slice(0, 80);
  showQueue();
  ctx.setMsg(f, `${Math.min(PAGE, list.length)} imported line${list.length === 1 ? '' : 's'} loaded: check the heads, how paid and the vouchers, untick any line that is not an expense, then save.`, true);
  f.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

