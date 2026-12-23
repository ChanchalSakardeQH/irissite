// 4.19.0: the Society's fixed deposits (term deposits) and the interest on them, year by year.
//
//   deposits/{accountNo}  { bank, branch, accountNo, type, principal, principalAsOf, openedOn, maturesOn, ratePA,
//                           maturityAmount, fund, status: active|matured|closed, closedOn, note,
//                           interest: { '<FY>': { paid, accrued, total, tds, certificate: { docId, title } } },
//                           updatedBy, updatedByName, updatedAt }
// The bank's yearly "Certificate for Interest on Deposits" is entered by pasting its rows (account no., type,
// currency, principal, interest paid, accrued, total, tax), and the PDF itself can be kept in Documents. Members
// allowed to see the Society's accounts see the deposits on their page, with the account numbers shortened.
import { esc } from './data.js';
import { financialYear } from './billing-core.js';

export const FUNDS = ['General fund', 'Sinking fund', 'Repairs and maintenance fund', 'Major repairs fund', 'Building fund'];
export const STATUS = { active: 'Active', matured: 'Matured (money not yet taken)', closed: 'Closed' };
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (s) => Number(String(s ?? '').replace(/[₹,\s]/g, ''));
export const tail = (a) => `…${String(a || '').slice(-4)}`;
const rs = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');

/**
 * Rows of an interest certificate, pasted (tab, comma or spaces between the columns):
 *   account no. | type | currency | principal | interest paid | accrued but not paid | total interest | tax
 * Returns { rows: [{ accountNo, type, principal, paid, accrued, total, tds }], total: the "Total" line if pasted, problems }.
 */
export function parseCertificate(text) {
  const rows = [], problems = [];
  let total = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    // tabs or spaces between the columns (commas inside numbers are thousands); a CSV line has no spaces between them
    let cells = line.split(/\s+/).filter(Boolean);
    if (cells.length <= 2 && line.includes(',')) cells = line.split(',').map((c) => c.trim().replace(/^"|"$/g, '')).filter(Boolean);
    const nums = cells.filter((c) => /^-?[\d,]*\.?\d+$/.test(c));
    if (/^total/i.test(line)) {
      const v = nums.map(num);
      if (v.length >= 4) total = { principal: v[0], paid: v[1], accrued: v[2], total: v[3], tds: v[4] || 0 };
      continue;
    }
    const acc = cells[0]?.replace(/\D/g, '');
    if (!acc || acc.length < 8) continue;           // headings and other lines
    const type = cells.find((c, i) => i > 0 && /^[A-Z]{2,4}$/.test(c) && c !== 'INR') || 'TD';
    const v = cells.slice(1).filter((c) => /^-?[\d,]*\.?\d+$/.test(c)).map(num);
    if (v.length < 4) { problems.push(`Not enough figures on the line for ${acc}.`); continue; }
    const [principal, paid, accrued, tot, tds = 0] = v;
    if (Math.abs(r2(paid + accrued) - tot) > 1) problems.push(`${acc}: interest paid ${paid} + accrued ${accrued} is not the total ${tot}.`);
    rows.push({ accountNo: acc, type, principal: r2(principal), paid: r2(paid), accrued: r2(accrued), total: r2(tot), tds: r2(tds) });
  }
  if (total) {
    for (const k of ['principal', 'paid', 'accrued', 'total']) {
      const s = r2(rows.reduce((t, r) => t + r[k], 0));
      if (Math.abs(s - total[k]) > 0.05) problems.push(`The ${k === 'paid' ? 'interest paid' : k} adds up to ${s}, the certificate’s total is ${total[k]}.`);
    }
  }
  return { rows, total, problems };
}

/** The financial year of a certificate's period ("From 01-04-2025 To 31-03-2026" → 2025-26), or ''. */
export function fyOfPeriod(text) {
  const m = String(text || '').match(/(\d{2})[-/.](\d{2})[-/.](\d{4})/);
  return m ? financialYear(`${m[3]}-${m[2]}-${m[1]}`) : '';
}

/** Totals: active deposits, principal, and the interest for each year. */
export function summary(list) {
  const live = list.filter((d) => d.status !== 'closed');
  const years = [...new Set(list.flatMap((d) => Object.keys(d.interest || {})))].sort().reverse();
  const byYear = Object.fromEntries(years.map((fy) => [fy, list.reduce((t, d) => {
    const i = d.interest?.[fy];
    if (i) { t.paid += Number(i.paid) || 0; t.accrued += Number(i.accrued) || 0; t.total += Number(i.total) || 0; t.tds += Number(i.tds) || 0; t.n++; }
    return t;
  }, { paid: 0, accrued: 0, total: 0, tds: 0, n: 0 })]));
  return { count: live.length, principal: r2(live.reduce((t, d) => t + (Number(d.principal) || 0), 0)), years, byYear };
}

/** Deposits maturing within `days` of today (active ones with a maturity date). */
export const maturingSoon = (list, today, days = 60) => list.filter((d) => d.status === 'active' && d.maturesOn && d.maturesOn >= today
  && (Date.parse(d.maturesOn) - Date.parse(today)) / 864e5 <= days).sort((a, b) => a.maturesOn.localeCompare(b.maturesOn));

/** The table of deposits; masked: account numbers shortened (for members). */
export function depositsHTML(list, { masked = false, canEdit = false, today = '' } = {}) {
  const s = summary(list), years = s.years.slice(0, 3);
  const soon = new Set(maturingSoon(list, today).map((d) => d.accountNo));
  const rows = [...list].sort((a, b) => (a.status === 'closed') - (b.status === 'closed') || String(a.maturesOn || '9').localeCompare(String(b.maturesOn || '9')) || String(a.accountNo).localeCompare(String(b.accountNo)));
  return `<div class="dp-cards">
      <div><span>Deposits</span><strong>${s.count}</strong></div>
      <div><span>Principal</span><strong>₹ ${rs(s.principal)}</strong></div>
      ${years[0] ? `<div><span>Interest FY ${esc(years[0])}</span><strong>₹ ${rs(s.byYear[years[0]].total)}</strong><small>TDS ₹ ${rs(s.byYear[years[0]].tds)}</small></div>` : ''}
      ${soon.size ? `<div class="dp-soon"><span>Maturing in 60 days</span><strong>${soon.size}</strong></div>` : ''}
    </div>
    <div class="table-scroll"><table class="reg-table dp-table"><thead><tr><th>Bank</th><th>Account</th><th>Type</th><th class="num">Principal (₹)</th><th class="num">Rate</th><th>Opened</th><th>Matures</th><th>Fund</th><th>Status</th>
      ${years.map((fy) => `<th class="num">Interest ${esc(fy)} (₹)</th>`).join('')}${canEdit ? '<th></th>' : ''}</tr></thead><tbody>
      ${rows.map((d) => `<tr class="${d.status === 'closed' ? 'muted' : ''}${soon.has(d.accountNo) ? ' dp-due' : ''}"><td>${esc(d.bank || '')}${d.branch ? `<span class="sub">${esc(d.branch)}</span>` : ''}</td>
        <td>${esc(masked ? tail(d.accountNo) : d.accountNo)}</td><td>${esc(d.type || '')}</td><td class="num">${rs(d.principal)}${d.principalAsOf ? `<span class="sub">on ${dmy(d.principalAsOf)}</span>` : ''}</td>
        <td class="num">${d.ratePA ? `${esc(String(d.ratePA))}%` : ''}</td><td>${dmy(d.openedOn)}</td><td>${dmy(d.maturesOn)}${d.maturityAmount ? `<span class="sub">₹ ${rs(d.maturityAmount)}</span>` : ''}${soon.has(d.accountNo) ? '<span class="sub dp-due-t">soon</span>' : ''}</td>
        <td>${esc(d.fund || '')}</td><td>${esc(STATUS[d.status] || d.status || '')}</td>
        ${years.map((fy) => { const i = d.interest?.[fy]; return `<td class="num">${i ? `${rs(i.total)}${i.tds ? `<span class="sub">TDS ${rs(i.tds)}</span>` : ''}` : ''}</td>`; }).join('')}
        ${canEdit ? `<td><button class="link-btn" type="button" data-dp-edit="${esc(d.id)}">Change</button></td>` : ''}</tr>`).join('')}</tbody>
      <tfoot><tr><th colspan="3">Total (not closed)</th><th class="num">${rs(s.principal)}</th><th colspan="5"></th>${years.map((fy) => `<th class="num">${rs(s.byYear[fy].total)}</th>`).join('')}${canEdit ? '<th></th>' : ''}</tr></tfoot></table></div>
    ${s.years.length ? `<h3 class="mt-sm">Interest year by year</h3><div class="table-scroll"><table class="reg-table"><thead><tr><th>Financial year</th><th class="num">Deposits</th><th class="num">Interest paid (₹)</th><th class="num">Accrued, not yet paid (₹)</th><th class="num">Total interest (₹)</th><th class="num">Tax deducted (₹)</th></tr></thead><tbody>
      ${s.years.map((fy) => { const y = s.byYear[fy]; return `<tr><td>${esc(fy)}</td><td class="num">${y.n}</td><td class="num">${rs(y.paid)}</td><td class="num">${rs(y.accrued)}</td><td class="num"><strong>${rs(y.total)}</strong></td><td class="num">${rs(y.tds)}</td></tr>`; }).join('')}</tbody></table></div>` : ''}`;
}

export function depositsCsv(list) {
  const s = summary(list);
  const head = ['Bank', 'Branch', 'Account no.', 'Type', 'Principal', 'Principal as on', 'Rate % p.a.', 'Opened', 'Matures', 'Maturity amount', 'Fund', 'Status', ...s.years.flatMap((fy) => [`${fy} interest paid`, `${fy} accrued`, `${fy} total`, `${fy} TDS`])];
  const rows = list.map((d) => [d.bank, d.branch, d.accountNo, d.type, d.principal, d.principalAsOf, d.ratePA, d.openedOn, d.maturesOn, d.maturityAmount, d.fund, STATUS[d.status] || d.status,
    ...s.years.flatMap((fy) => { const i = d.interest?.[fy]; return i ? [i.paid, i.accrued, i.total, i.tds] : ['', '', '', '']; })]);
  return [head, ...rows].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

/* ---------- the admin tab ---------- */
let ctx = null, list = [];
const $ = (s, el = document) => el.querySelector(s);
const today = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);

export function initDeposits(c) {
  ctx = c;
  $('#dp-body').addEventListener('click', (e) => { const b = e.target.closest('[data-dp-edit]'); if (b) edit(b.dataset.dpEdit); });
  $('#dp-new').addEventListener('click', () => edit(''));
  $('#dp-form').addEventListener('submit', (e) => { e.preventDefault(); save().catch((err) => ctx.setMsg($('#dp-form'), esc(ctx.errorText(err)))); });
  $('#dp-cancel').addEventListener('click', () => $('#dp-dialog').close());
  $('#dp-read').addEventListener('click', readCert);
  $('#dp-csv').addEventListener('click', () => ctx.saveBlob(new Blob(['\ufeff' + depositsCsv(list)], { type: 'text/csv' }), `fixed-deposits-${today()}.csv`).catch((err) => alert(ctx.errorText(err))));
  $('#dp-print').addEventListener('click', () => window.print());
  $('#dp-form').fund.insertAdjacentHTML('afterend', `<datalist id="dp-funds">${FUNDS.map((f) => `<option value="${esc(f)}">`).join('')}</datalist>`);
}

export async function loadDeposits() {
  const { F, db } = ctx.fb;
  list = (await F.getDocs(F.collection(db, 'deposits'))).docs.map((d) => ({ id: d.id, ...d.data() }));
  const can = ctx.canDo('committee');
  $('#dp-new').hidden = !can; $('#dp-cert-box').hidden = !can;
  $('#dp-body').innerHTML = list.length ? depositsHTML(list, { canEdit: can, today: today() }) : '<p class="muted">No deposits recorded yet. Enter the bank’s interest certificate below, or add a deposit.</p>';
  const fy = financialYear(today()), prev = `${Number(fy.slice(0, 4)) - 1}-${fy.slice(2, 4)}`;
  if (!$('#dp-fy').value) $('#dp-fy').value = prev;
}

function edit(id) {
  const d = list.find((x) => x.id === id) || { bank: 'IDBI Bank', type: 'TD', status: 'active' }, f = $('#dp-form');
  for (const k of ['bank', 'branch', 'accountNo', 'type', 'principal', 'principalAsOf', 'openedOn', 'maturesOn', 'ratePA', 'maturityAmount', 'fund', 'status', 'closedOn', 'note']) f[k].value = d[k] ?? '';
  f.accountNo.readOnly = Boolean(id);
  f.dataset.id = id;
  ctx.setMsg(f, '');
  $('#dp-dialog').showModal();
}
async function save() {
  const f = $('#dp-form'), id = f.dataset.id, { F, db } = ctx.fb, me = ctx.me();
  const acc = String(f.accountNo.value).replace(/\D/g, '');
  if (acc.length < 6) return ctx.setMsg(f, 'Give the deposit’s account number.');
  if (!id && list.some((d) => d.accountNo === acc)) return ctx.setMsg(f, 'This deposit is already in the list: open it with Change.');
  const rec = { bank: f.bank.value.trim().slice(0, 60), branch: f.branch.value.trim().slice(0, 60), accountNo: acc, type: f.type.value.trim().slice(0, 10) || 'TD',
    principal: r2(f.principal.value), principalAsOf: f.principalAsOf.value, openedOn: f.openedOn.value, maturesOn: f.maturesOn.value, ratePA: f.ratePA.value ? r2(f.ratePA.value) : null,
    maturityAmount: f.maturityAmount.value ? r2(f.maturityAmount.value) : null, fund: f.fund.value.trim().slice(0, 60), status: f.status.value, closedOn: f.status.value === 'closed' ? f.closedOn.value : '',
    note: f.note.value.trim().slice(0, 300) };
  if (rec.maturesOn && rec.openedOn && rec.maturesOn <= rec.openedOn) return ctx.setMsg(f, 'The maturity date is before the date it was opened.');
  const was = list.find((x) => x.id === id);
  const changed = was ? Object.keys(rec).filter((k) => String(was[k] ?? '') !== String(rec[k] ?? '')) : Object.keys(rec);
  if (was && !changed.length) return $('#dp-dialog').close();
  const why = await ctx.askApproval({ title: `${was ? 'Change' : 'Add'} the deposit ${acc}`, facts: [['Changes', changed.map((k) => `${k}: ${was?.[k] ?? '—'} → ${rec[k] ?? '—'}`).join('; ').slice(0, 400)]], action: 'Save', note: 'Check against the deposit receipt from the bank.' });
  if (!why) return;
  await F.setDoc(F.doc(db, 'deposits', acc), { ...rec, ...(was ? {} : { interest: {} }), updatedBy: ctx.uid(), updatedByName: me?.name || '', updatedAt: F.serverTimestamp() }, { merge: true });
  await ctx.auditNow(ctx.fb, { action: 'deposit.save', amount: rec.principal, refNo: acc, detail: `Fixed deposit ${acc} ${was ? 'changed' : 'added'}: ${changed.join(', ')}. ${why}`.slice(0, 500) }).catch(() => {});
  $('#dp-dialog').close();
  await loadDeposits();
}

/** The bank's interest certificate for a year: rows pasted, checked, then saved on each deposit (new ones added). */
let cert = null;
async function readCert() {
  const fy = $('#dp-fy').value, msg = (t, ok) => ctx.setMsg($('#dp-cert-box'), t, ok);
  if (!/^\d{4}-\d{2}$/.test(fy)) return msg('Choose the financial year of the certificate.');
  const p = parseCertificate($('#dp-paste').value);
  if (!p.rows.length) return msg('No deposit lines found. Paste the lines of the table, each starting with the account number.');
  cert = { fy, ...p };
  const known = new Set(list.map((d) => d.accountNo)), fresh = p.rows.filter((r) => !known.has(r.accountNo));
  const closed = p.rows.filter((r) => !r.principal);
  $('#dp-preview').innerHTML = `<div class="table-scroll"><table class="reg-table"><thead><tr><th>Account</th><th>Type</th><th class="num">Principal</th><th class="num">Interest paid</th><th class="num">Accrued</th><th class="num">Total</th><th class="num">Tax</th><th></th></tr></thead><tbody>
    ${p.rows.map((r) => `<tr><td>${esc(r.accountNo)}</td><td>${esc(r.type)}</td><td class="num">${rs(r.principal)}</td><td class="num">${rs(r.paid)}</td><td class="num">${rs(r.accrued)}</td><td class="num">${rs(r.total)}</td><td class="num">${rs(r.tds)}</td>
      <td>${known.has(r.accountNo) ? '' : '<span class="pill">new</span>'}${!r.principal ? ' <span class="pill past">closed</span>' : ''}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th colspan="2">${p.rows.length} deposits</th>${['principal', 'paid', 'accrued', 'total', 'tds'].map((k) => `<th class="num">${rs(p.rows.reduce((t, r) => t + r[k], 0))}</th>`).join('')}<th></th></tr></tfoot></table></div>
    ${p.problems.length ? `<div class="bank-gap"><b>Check:</b><ul>${p.problems.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : p.total ? '<p class="form-msg ok">The lines add up to the certificate’s totals.</p>' : '<p class="muted">Paste the “Total” line too, to check the sums.</p>'}
    <p class="small-note">${fresh.length} new deposit${fresh.length === 1 ? '' : 's'} will be added (give their rate, dates and fund afterwards with Change)${closed.length ? `; ${closed.length} with principal 0 will be marked closed` : ''}.</p>
    <div class="form-actions"><button class="btn btn-primary" type="button" id="dp-save-cert">Save the interest for FY ${esc(fy)}</button></div>`;
  $('#dp-save-cert').addEventListener('click', () => saveCert().catch((err) => msg(esc(ctx.errorText(err)))));
}
async function saveCert() {
  const { fy, rows, problems } = cert, { F, db } = ctx.fb, me = ctx.me();
  const tot = r2(rows.reduce((t, r) => t + r.total, 0));
  const why = await ctx.askApproval({ title: `Interest on ${rows.length} deposits for FY ${fy}`,
    facts: [['Principal', `₹ ${rs(rows.reduce((t, r) => t + r.principal, 0))}`], ['Total interest', `₹ ${rs(tot)}`], ['Tax deducted', `₹ ${rs(rows.reduce((t, r) => t + r.tds, 0))}`], ...(problems.length ? [['Check', problems.join(' ')]] : [])],
    action: 'Save', note: 'From the bank’s Certificate for Interest on Deposits.' });
  if (!why) return;
  // the certificate PDF, if chosen, is kept in Documents (seen only by the accounts team)
  let certificate = null;
  const file = $('#dp-pdf').files[0];
  if (file) {
    const title = `Interest certificate on deposits FY ${fy}`;
    const id = await ctx.uploadArchiveDoc(ctx.fb, file, { title, category: 'Deposits', fy, note: `${rows.length} deposits, total interest ₹${rs(tot)}` });
    certificate = { docId: id || '', title };
  }
  const asOf = `${Number(fy.slice(0, 4)) + 1}-03-31`;
  const batch = F.writeBatch(db);
  for (const r of rows) {
    const was = list.find((d) => d.accountNo === r.accountNo);
    batch.set(F.doc(db, 'deposits', r.accountNo), {
      ...(was ? {} : { bank: 'IDBI Bank', branch: '', accountNo: r.accountNo, type: r.type, openedOn: '', maturesOn: '', ratePA: null, maturityAmount: null, fund: '', note: '', status: 'active' }),
      ...(!was || !was.principalAsOf || was.principalAsOf <= asOf ? { principal: r.principal, principalAsOf: asOf } : {}),
      ...(!r.principal ? { status: 'closed' } : {}),
      interest: { ...(was?.interest || {}), [fy]: { paid: r.paid, accrued: r.accrued, total: r.total, tds: r.tds, ...(certificate ? { certificate } : {}) } },
      updatedBy: ctx.uid(), updatedByName: me?.name || '', updatedAt: F.serverTimestamp() }, { merge: true });
  }
  await batch.commit();
  await ctx.auditNow(ctx.fb, { action: 'deposit.interest', amount: tot, count: rows.length, refNo: fy, detail: `Interest on ${rows.length} fixed deposits for FY ${fy}: ₹${rs(tot)}${certificate ? ' (certificate kept in Documents)' : ''}. ${why}`.slice(0, 500) }).catch(() => {});
  $('#dp-preview').innerHTML = ''; $('#dp-paste').value = ''; $('#dp-pdf').value = '';
  ctx.setMsg($('#dp-cert-box'), `Interest for FY ${fy} saved on ${rows.length} deposits.`, true);
  await loadDeposits();
}
