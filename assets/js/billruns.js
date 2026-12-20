// 4.6.0: Bills for review. "Generate bills" now makes a draft (billRuns/{id} with its bills), which members do not
// see. The Accountant, the Treasurer and the Chairman (those of them in office) each approve it with a reason, or
// return it for changes; once all have approved, an email with the bills goes to the Society's address, and only then
// can the Website administrator publish it to the members. Every version stays on record, to compare and to show at
// the committee meeting; only one version of a month can be published.
import { esc } from './data.js';
import { LABEL, monthLabel, addMonths, round } from './billing-core.js';
import { makeDraftRun, publishRun, checkRun } from './accounts.js';
import { auditNow } from './audit.js';
import { driveCall, driveReady, loadDriveCfg } from './drive.js';
import { addHelp } from './help.js';
import { publishDemandRun } from './demandbills.js';
import { publishLiftRun } from './liftpower.js';
import { liftLabel } from './billing-core.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const rs = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const fmt = (n) => rs.format(round(n || 0));
const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
const when = (t) => { const d = t?.toDate ? t.toDate() : t?.seconds ? new Date(t.seconds * 1000) : null; return d ? d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : ''; };

export const APPROVERS = [['accountant', 'Accountant'], ['treasurer', 'Treasurer'], ['chairman', 'Chairman']];
const ROLE_KEY = { Accountant: 'accountant', Treasurer: 'treasurer', Chairman: 'chairman' };
export const roleKey = (role) => ROLE_KEY[role] || '';
export const STATUS = {
  draft: 'Waiting for approval', approved: 'Approved: to be published', published: 'Published to the members',
  returned: 'Returned for changes', discarded: 'Discarded', superseded: 'Not used: another version was published',
  withdrawn: 'Published, then withdrawn'
};

/** The approvals a draft needs: the Accountant, Treasurer and Chairman in office (active), in that order. */
export function requiredFrom(admins, today = new Date().toISOString().slice(0, 10)) {
  const live = (admins || []).filter((a) => a.active !== false && (!a.validUntil || a.validUntil > today));
  const keys = APPROVERS.map(([k]) => k).filter((k) => live.some((a) => roleKey(a.role) === k));
  return keys.length ? keys : ['treasurer', 'chairman'];
}

/** The charges used in the bills, in a steady order. */
export function codesOf(...lists) {
  const seen = [];
  for (const rows of lists) for (const r of rows || []) for (const l of r.lines || []) if (!seen.includes(l.code)) seen.push(l.code);
  return seen;
}
const amountOf = (r, code) => round((r?.lines || []).filter((l) => l.code === code).reduce((s, l) => s + (Number(l.amount) || 0), 0));

/** Unit by unit: this month's amount and total in A and in B, and which charges differ. */
export function compareRows(a, b) {
  const codes = codesOf(a, b);
  const byB = new Map((b || []).map((r) => [r.unitId, r]));
  const ids = [...new Set([...(a || []).map((r) => r.unitId), ...(b || []).map((r) => r.unitId)])];
  const byA = new Map((a || []).map((r) => [r.unitId, r]));
  return ids.map((id) => {
    const x = byA.get(id), y = byB.get(id);
    const diffs = codes.filter((c) => amountOf(x, c) !== amountOf(y, c)).map((c) => ({ code: c, a: amountOf(x, c), b: amountOf(y, c) }));
    return { unitId: id, unit: (x || y).unit, name: (x || y).name, aCur: x?.current ?? null, bCur: y?.current ?? null, aTot: x?.total ?? null, bTot: y?.total ?? null,
      dCur: round((x?.current || 0) - (y?.current || 0)), diffs, differs: !x || !y || diffs.length > 0 || x.current !== y.current || x.total !== y.total };
  }).sort((p, q) => String(p.unit).localeCompare(String(q.unit), 'en', { numeric: true }));
}

export function runCsv(run, rows) {
  if (run.kind === 'demand') {
    // 4.12.0: demand bills: dues and the interest that will be charged if not paid
    const head = ['Unit', 'Name', 'Dues (₹)', 'Months overdue', 'Interest if not paid (₹)'];
    const lines = rows.map((r) => [r.unit, r.name, r.arrears, (r.interest?.months || []).length, r.interest?.total || 0]);
    const t = run.totals || {};
    lines.push(['Total', '', t.arrears, '', t.interest]);
    return [[`Demand bills dated ${dmy(run.billDate)}, pay by ${dmy(run.dueDate)}, version ${run.version} (${STATUS[run.status] || run.status}); interest ${monthLabel(run.interestFrom)} to ${monthLabel(run.interestTo)} shown as a warning, not charged`], head, ...lines]
      .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  }
  const codes = codesOf(rows);
  const head = ['Unit', 'Name', 'Bill no.', 'Arrears', ...codes.map((c) => LABEL[c] || c), 'This month', 'Total due'];
  const lines = rows.map((r) => [r.unit, r.name, r.billNo, r.arrears, ...codes.map((c) => amountOf(r, c)), r.current, r.total]);
  const t = run.totals || {};
  lines.push(['Total', '', '', t.arrears, ...codes.map((c) => (t.byCode || {})[c] || 0), t.current, t.total]);
  return [[`${run.kind === 'lift' ? `${liftLabel(run.lift)} electricity bills dated ${dmy(run.billDate)}, up to ${monthLabel(run.upTo)}` : `${monthLabel(run.month)} bills`}, version ${run.version} (${STATUS[run.status] || run.status})`], head, ...lines]
    .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

/* ---------------- the page ---------------- */

let ctx = null, runs = [], open = null, rows = [], cmpRows = null, cmpLabel = '';
export function initBillRuns(c) {
  ctx = c;
  $('#br-list').addEventListener('click', (e) => { const b = e.target.closest('[data-br-open]'); if (b) openRun(b.dataset.brOpen).catch((err) => alert(ctx.errorText(err))); });
  $('#br-show').addEventListener('change', renderList);
  const v = $('#br-view');
  v.addEventListener('click', (e) => {
    const b = e.target.closest('[data-br]');
    if (!b) return;
    const act = { approve, ret: () => endRun('returned'), discard: () => endRun('discarded'), mail: () => sendMail(b), publish, print: printRun, csv: csvRun, close: closeRun }[b.dataset.br];
    if (act) Promise.resolve(act(b)).catch((err) => alert(ctx.errorText(err)));
  });
  $('#br-compare').addEventListener('change', (e) => compareWith(e.target.value).catch((err) => alert(ctx.errorText(err))));
  $('#br-only').addEventListener('change', renderCompare);
  $('#br-ap-form').addEventListener('submit', saveApprovers);
}

/** Makes a draft from the Generate bills form. */
export async function makeDraft(opts) {
  const required = await requiredNow();
  const res = await makeDraftRun(ctx.fb, { ...opts, required, byName: ctx.me()?.name || '' });
  await loadBillRuns();
  await openRun(res.id);
  return res;
}

/** Who must approve: as set by the committee (settings/billing.billApprovers), else those in office, else all three. */
export async function billApproversNow() { return requiredNow(); }
export async function openBillRun(id) { return openRun(id); }
async function requiredNow() {
  const set = (opts_.settings?.billApprovers || []).filter((k) => APPROVERS.some(([x]) => x === k));
  if (set.length) return set;
  const { F, db } = ctx.fb;
  try {
    const adm = await F.getDocs(F.collection(db, 'admins'));
    return requiredFrom(adm.docs.map((d) => ({ uid: d.id, ...d.data() })));
  } catch { return APPROVERS.map(([k]) => k); }
}
let opts_ = {};
async function saveApprovers(ev) {
  ev.preventDefault();
  const f = ev.currentTarget, keys = APPROVERS.map(([k]) => k).filter((k) => f[k].checked);
  if (!keys.length) return ctx.setMsg(f, 'Choose at least one.');
  await ctx.busy($('button[type=submit]', f), async () => {
    try {
      const { F, db } = ctx.fb;
      await F.setDoc(F.doc(db, 'settings', 'billing'), { billApprovers: keys }, { merge: true });
      await auditNow(ctx.fb, { action: 'settings.billApprovers', detail: `Bills approved by: ${keys.map((k) => APPROVERS.find(([x]) => x === k)[1]).join(', ')} (for drafts made from now on)` }).catch(() => {});
      opts_.settings = { ...(opts_.settings || {}), billApprovers: keys };
      ctx.setMsg(f, 'Saved. Drafts made from now on need these approvals.', true);
    } catch (err) { ctx.setMsg(f, esc(ctx.errorText(err))); }
  });
}
function renderApprovers() {
  const f = $('#br-ap-form');
  const cur = (opts_.settings?.billApprovers || []).length ? opts_.settings.billApprovers : null;
  for (const [k] of APPROVERS) f[k].checked = cur ? cur.includes(k) : true;
  for (const el of f.elements) el.disabled = !ctx.can('committee');
  $('button[type=submit]', f).hidden = !ctx.can('committee');
  $('#br-ap-sum').textContent = cur ? cur.map((k) => APPROVERS.find(([x]) => x === k)[1]).join(', ') : 'the Accountant, Treasurer and Chairman in office';
}

export async function loadBillRuns() {
  const { F: F0, db: db0 } = ctx.fb;
  const bs = await F0.getDoc(F0.doc(db0, 'settings', 'billing')).catch(() => null);
  opts_.settings = bs?.exists() ? bs.data() : {};
  renderApprovers();
  const { F, db } = ctx.fb;
  const snap = await F.getDocs(F.collection(db, 'billRuns'));
  runs = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.month.localeCompare(a.month) || b.version - a.version);
  renderList();
}

function chips(run) {
  return (run.required || []).map((k) => {
    const a = (run.approvals || {})[k], label = APPROVERS.find(([x]) => x === k)?.[1] || k;
    return `<span class="br-chip ${a ? 'ok' : ''}" title="${a ? esc(`${a.name}, ${when(a.at)}: ${a.reason}`) : 'Not yet approved'}">${esc(label)} ${a ? '✓' : '…'}</span>`;
  }).join(' ');
}
function renderList() {
  const show = $('#br-show').value;
  const list = runs.filter((r) => show === 'all' || (show === 'open' ? ['draft', 'approved', 'returned'].includes(r.status) : r.status === show));
  const pending = runs.filter((r) => r.status === 'draft' || r.status === 'approved').length;
  $('#br-count').textContent = pending ? `(${pending} waiting)` : '';
  $('#br-list').innerHTML = list.length ? `<div class="table-scroll"><table class="br-table"><thead><tr><th>Month</th><th>Version</th><th>Made</th><th class="num">Units</th><th class="num">This month (₹)</th><th class="num">Total due (₹)</th><th>Status</th><th>Approvals</th><th></th></tr></thead><tbody>
    ${list.map((r) => `<tr class="br-${esc(r.status)}${open?.id === r.id ? ' on' : ''}"><td>${esc(monthLabel(r.month))}${r.kind === 'demand' ? `<span class="sub">Demand bills, ${dmy(r.billDate)}</span>` : r.kind === 'lift' ? `<span class="sub">${esc(liftLabel(r.lift))} electricity bills, ${dmy(r.billDate)}</span>` : ''}</td><td>v${r.version}${r.note ? `<span class="sub">${esc(r.note)}</span>` : ''}</td>
      <td>${esc(when(r.createdAt))}<span class="sub">${esc(r.createdByName || (r.source === 'scheduler' ? 'Monthly schedule' : ''))}</span></td>
      <td class="num">${r.totals?.units ?? ''}</td><td class="num">${r.kind === 'demand' ? `<span class="sub">interest if unpaid ₹${fmt(r.totals?.interest)}</span>` : fmt(r.totals?.current)}</td><td class="num">${fmt(r.totals?.total)}</td>
      <td>${esc(STATUS[r.status] || r.status)}</td><td>${chips(r)}</td><td><button class="btn btn-small" type="button" data-br-open="${esc(r.id)}">Open</button></td></tr>`).join('')}</tbody></table></div>`
    : '<p class="muted">No bills in this list.</p>';
}

async function openRun(id) {
  const { F, db } = ctx.fb;
  const [snap, rs_] = await Promise.all([F.getDoc(F.doc(db, 'billRuns', id)), F.getDocs(F.collection(db, 'billRuns', id, 'bills'))]);
  open = { id, ...snap.data() };
  rows = rs_.docs.map((d) => d.data()).sort((a, b) => String(a.unit).localeCompare(String(b.unit), 'en', { numeric: true }));
  cmpRows = null; cmpLabel = '';
  runs = runs.map((r) => (r.id === id ? open : r));
  renderList();
  const others = runs.filter((r) => r.month === open.month && r.id !== id && (r.kind || '') === (open.kind || '') && (r.lift || '') === (open.lift || ''));
  const prev = addMonths(open.month, -1);
  $('#br-compare').closest('.filter-row').hidden = Boolean(open.kind);
  $('#br-compare').innerHTML = open.kind ? '' : `<option value="">Compare with…</option>${others.map((r) => `<option value="run:${esc(r.id)}">${esc(monthLabel(r.month))} version ${r.version} (${esc(STATUS[r.status] || r.status)})</option>`).join('')}
    <option value="bills:${prev}">Published bills of ${esc(monthLabel(prev))}</option><option value="bills:${open.month}">Bills of ${esc(monthLabel(open.month))} already published</option>`;
  renderView();
  $('#br-view').hidden = false;
  $('#br-view').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function closeRun() { open = null; $('#br-view').hidden = true; renderList(); }

const mine = () => roleKey(ctx.me()?.role);
const kindTitle = (r) => (r.kind === 'demand' ? `Demand bills dated ${dmy(r.billDate)}` : r.kind === 'lift' ? `${liftLabel(r.lift)} electricity bills dated ${dmy(r.billDate)}` : `${monthLabel(r.month)} bills`);
function renderView() {
  if (open.kind === 'demand') return renderDemandView();
  const r = open, s = r.settings || {}, codes = codesOf(rows), t = r.totals || {};
  const key = mine(), isWA = ctx.me()?.kind === 'webadmin';
  const canApprove = r.status === 'draft' && key && (r.required || []).includes(key) && !(r.approvals || {})[key];
  const canReturn = ['draft', 'approved'].includes(r.status) && ((key && (r.required || []).includes(key)) || ctx.can('generateBills') || isWA);
  const allIn = (r.required || []).every((k) => (r.approvals || {})[k]);
  $('#br-head').innerHTML = `<h3>${esc(kindTitle(r))} · version ${r.version} <span class="br-status br-${esc(r.status)}">${esc(STATUS[r.status] || r.status)}</span></h3>
    <dl class="facts br-facts"><dt>Bill date</dt><dd>${dmy(r.billDate)}</dd><dt>Due date</dt><dd>${dmy(r.dueDate)}</dd><dt>Units</dt><dd>${t.units}${r.already ? ` (${r.already} already billed this month, left out)` : ''}</dd>
      <dt>This month</dt><dd>₹ ${fmt(t.current)}</dd><dt>Total due</dt><dd>₹ ${fmt(t.total)}</dd><dt>Made</dt><dd>${esc(when(r.createdAt))}, ${esc(r.createdByName || (r.source === 'scheduler' ? 'monthly schedule' : ''))}</dd>
      ${r.note ? `<dt>Note</dt><dd>${esc(r.note)}</dd>` : ''}
      ${r.kind === 'lift' ? `<dt>Recovers</dt><dd>${esc(liftLabel(r.lift))} MSEB bills shared equally, up to ${esc(monthLabel(r.upTo))}${r.basis === 'paid' ? ' (as paid, late payment included)' : ' (bill amounts)'}</dd><dt>Resolution</dt><dd>${esc(r.resolution || '')}</dd>`
        : `<dt>Worked out with</dt><dd>${esc(s.method === 'mmc' ? 'Model bye-law heads' : 'AGM rates')}; interest ${esc(String(s.interestRatePA ?? ''))}% p.a.${(r.extras || []).length ? `; extra: ${r.extras.map((x) => `${esc(LABEL[x.code] || x.code)} ₹${fmt(x.amount)}`).join(', ')}` : ''}</dd>`}</dl>
    <div class="br-approvals">${(r.required || []).map((k) => { const a = (r.approvals || {})[k], label = APPROVERS.find(([x]) => x === k)?.[1] || k;
      return `<div class="br-ap ${a ? 'ok' : ''}"><strong>${esc(label)}</strong> ${a ? `approved: ${esc(a.name)}, ${esc(when(a.at))}<span class="sub">“${esc(a.reason)}”</span>` : '<span class="muted">waiting</span>'}</div>`; }).join('')}
      ${r.returned ? `<div class="br-ap bad"><strong>${r.status === 'discarded' ? 'Discarded' : 'Returned'}</strong> by ${esc(r.returned.byName)} (${esc(r.returned.role || '')}), ${esc(when(r.returned.at))}<span class="sub">“${esc(r.returned.reason)}”</span></div>` : ''}
      ${r.notifiedAt ? `<div class="br-ap ok"><strong>Email</strong> sent to the Society’s address, ${esc(when(r.notifiedAt))}</div>` : ''}
      ${r.publishedAt ? `<div class="br-ap ok"><strong>Published</strong> by ${esc(r.publishedByName || '')}, ${esc(when(r.publishedAt))}: ${r.publishResult?.made ?? ''} bills${r.kind === 'lift' ? ` <a class="btn btn-small" href="print.html?liftrun=${esc(r.id)}" target="_blank" rel="noopener">Open all (one PDF to print)</a>` : ''}</div>` : ''}</div>
    <div class="form-actions no-print">
      ${canApprove ? '<button class="btn btn-primary" type="button" data-br="approve">Approve</button>' : ''}
      ${canReturn ? '<button class="btn" type="button" data-br="ret">Return for changes</button>' : ''}
      ${canReturn && (ctx.can('generateBills') || isWA) ? '<button class="btn" type="button" data-br="discard">Discard</button>' : ''}
      ${r.status === 'approved' && !r.notifiedAt && allIn ? '<button class="btn" type="button" data-br="mail">Send the email to the Society</button>' : ''}
      ${r.status === 'approved' && isWA ? `<button class="btn btn-primary" type="button" data-br="publish" ${r.notifiedAt ? '' : 'disabled title="After the email to the Society"'}>Publish to the members</button>` : ''}
      <button class="btn" type="button" data-br="print">Print / save PDF</button><button class="btn" type="button" data-br="csv">Download CSV</button>
      <button class="btn" type="button" data-br="close">Close</button></div>
    ${r.status === 'approved' && !isWA ? '<p class="muted small-note">Approved by all. The Website administrator publishes it to the members.</p>' : ''}
    <p class="form-msg" role="alert" id="br-msg"></p>`;
  $('#br-rows').innerHTML = `<div class="table-scroll"><table class="br-table br-bills"><thead><tr><th>Unit</th><th>Name</th><th class="num">Arrears</th>${codes.map((c) => `<th class="num">${esc(LABEL[c] || c)}</th>`).join('')}<th class="num">This month</th><th class="num">Total due</th></tr></thead><tbody>
    ${rows.map((x) => `<tr><td>${esc(x.unit)}</td><td>${esc(x.name)}</td><td class="num">${fmt(x.arrears)}</td>${codes.map((c) => `<td class="num">${amountOf(x, c) ? fmt(amountOf(x, c)) : ''}</td>`).join('')}<td class="num"><strong>${fmt(x.current)}</strong></td><td class="num">${fmt(x.total)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th colspan="2">Total (${rows.length})</th><th class="num">${fmt(t.arrears)}</th>${codes.map((c) => `<th class="num">${fmt((t.byCode || {})[c])}</th>`).join('')}<th class="num">${fmt(t.current)}</th><th class="num">${fmt(t.total)}</th></tr></tfoot></table></div>`;
  addHelp();
  $('#br-print-head').textContent = `${monthLabel(r.month)} bills, version ${r.version}: ${STATUS[r.status] || r.status} · printed ${new Date().toLocaleDateString('en-IN')}`;
  renderCompare();
}

/** 4.12.0: a draft of demand bills: dues, and the interest that will be charged if they are not paid. */
function renderDemandView() {
  const r = open, t = r.totals || {};
  const key = mine(), isWA = ctx.me()?.kind === 'webadmin';
  const canApprove = r.status === 'draft' && key && (r.required || []).includes(key) && !(r.approvals || {})[key];
  const canReturn = ['draft', 'approved'].includes(r.status) && ((key && (r.required || []).includes(key)) || ctx.can('generateBills') || isWA);
  const allIn = (r.required || []).every((k) => (r.approvals || {})[k]);
  const rates = (r.periods || []).map((p) => `${p.rate}% from ${dmy(p.from)}${p.to ? ` to ${dmy(p.to)}` : ''}`).join(', ');
  $('#br-head').innerHTML = `<h3>${esc(kindTitle(r))} · version ${r.version} <span class="br-status br-${esc(r.status)}">${esc(STATUS[r.status] || r.status)}</span></h3>
    <dl class="facts br-facts"><dt>Bill date</dt><dd>${dmy(r.billDate)}</dd><dt>Pay by</dt><dd>${dmy(r.dueDate)}</dd><dt>Units</dt><dd>${t.units} (dues of at least ₹${fmt(r.minAmount)})</dd>
      <dt>Dues</dt><dd>₹ ${fmt(t.arrears)}</dd><dt>Interest if not paid</dt><dd>₹ ${fmt(t.interest)} <span class="muted">(${esc(monthLabel(r.interestFrom))} to ${esc(monthLabel(r.interestTo))}; a warning on the bill, not charged)</span></dd>
      <dt>Rates</dt><dd>${esc(rates)} simple p.a.</dd><dt>Made</dt><dd>${esc(when(r.createdAt))}, ${esc(r.createdByName || '')}</dd>${r.note ? `<dt>Note</dt><dd>${esc(r.note)}</dd>` : ''}</dl>
    <div class="br-approvals">${(r.required || []).map((k) => { const a = (r.approvals || {})[k], label = APPROVERS.find(([x]) => x === k)?.[1] || k;
      return `<div class="br-ap ${a ? 'ok' : ''}"><strong>${esc(label)}</strong> ${a ? `approved: ${esc(a.name)}, ${esc(when(a.at))}<span class="sub">“${esc(a.reason)}”</span>` : '<span class="muted">waiting</span>'}</div>`; }).join('')}
      ${r.returned ? `<div class="br-ap bad"><strong>${r.status === 'discarded' ? 'Discarded' : 'Returned'}</strong> by ${esc(r.returned.byName)} (${esc(r.returned.role || '')}), ${esc(when(r.returned.at))}<span class="sub">“${esc(r.returned.reason)}”</span></div>` : ''}
      ${r.notifiedAt ? `<div class="br-ap ok"><strong>Email</strong> sent to the Society’s address, ${esc(when(r.notifiedAt))}</div>` : ''}
      ${r.publishedAt ? `<div class="br-ap ok"><strong>Published</strong> by ${esc(r.publishedByName || '')}, ${esc(when(r.publishedAt))}: ${r.publishResult?.made ?? ''} demand bills
        <a class="btn btn-small" href="print.html?demandrun=${esc(r.id)}" target="_blank" rel="noopener">Open all (one PDF to print)</a></div>` : ''}</div>
    <div class="form-actions no-print">
      ${canApprove ? '<button class="btn btn-primary" type="button" data-br="approve">Approve</button>' : ''}
      ${canReturn ? '<button class="btn" type="button" data-br="ret">Return for changes</button>' : ''}
      ${canReturn && (ctx.can('generateBills') || isWA) ? '<button class="btn" type="button" data-br="discard">Discard</button>' : ''}
      ${r.status === 'approved' && !r.notifiedAt && allIn ? '<button class="btn" type="button" data-br="mail">Send the email to the Society</button>' : ''}
      ${r.status === 'approved' && isWA ? `<button class="btn btn-primary" type="button" data-br="publish" ${r.notifiedAt ? '' : 'disabled title="After the email to the Society"'}>Publish to the members</button>` : ''}
      <button class="btn" type="button" data-br="print">Print / save PDF</button><button class="btn" type="button" data-br="csv">Download CSV</button>
      <button class="btn" type="button" data-br="close">Close</button></div>
    ${r.status === 'approved' && !isWA ? '<p class="muted small-note">Approved by all. The Website administrator publishes them to the members.</p>' : ''}
    <p class="form-msg" role="alert" id="br-msg"></p>`;
  $('#br-rows').innerHTML = `<div class="table-scroll"><table class="br-table br-bills"><thead><tr><th>Unit</th><th>Name</th><th class="num">Dues (₹)</th><th class="num">Months overdue</th><th class="num">Interest if not paid (₹)</th><th>Rates</th></tr></thead><tbody>
    ${rows.map((x) => `<tr><td>${esc(x.unit)}</td><td>${esc(x.name)}</td><td class="num">${fmt(x.arrears)}</td><td class="num">${(x.interest?.months || []).length}</td><td class="num"><strong>${fmt(x.interest?.total)}</strong></td>
      <td>${Object.entries(x.interest?.byRate || {}).filter(([, v]) => v).map(([k, v]) => `₹${fmt(v)} at ${esc(k)}%`).join(', ')}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th colspan="2">Total (${rows.length})</th><th class="num">${fmt(t.arrears)}</th><th></th><th class="num">${fmt(t.interest)}</th><th></th></tr></tfoot></table></div>`;
  $('#br-cmp').innerHTML = ''; $('#br-only-wrap').hidden = true;
  addHelp();
  $('#br-print-head').textContent = `${kindTitle(r)}, version ${r.version}: ${STATUS[r.status] || r.status} · printed ${new Date().toLocaleDateString('en-IN')}`;
}

async function compareWith(v) {
  cmpRows = null; cmpLabel = '';
  if (v) {
    const { F, db } = ctx.fb;
    if (v.startsWith('run:')) {
      const id = v.slice(4), r = runs.find((x) => x.id === id);
      const s = await F.getDocs(F.collection(db, 'billRuns', id, 'bills'));
      cmpRows = s.docs.map((d) => d.data()); cmpLabel = `version ${r?.version}`;
    } else {
      const m = v.slice(6);
      const s = await F.getDocs(F.query(F.collection(db, 'bills'), F.where('month', '==', m)));
      cmpRows = s.docs.map((d) => d.data()); cmpLabel = `published ${monthLabel(m)}`;
    }
  }
  renderCompare();
}
function renderCompare() {
  const box = $('#br-cmp');
  if (!cmpRows) { box.innerHTML = ''; $('#br-only-wrap').hidden = true; return; }
  $('#br-only-wrap').hidden = false;
  const list = compareRows(rows, cmpRows), diff = list.filter((x) => x.differs);
  const shown = $('#br-only').checked ? diff : list;
  const sumA = rows.reduce((s, r) => s + r.current, 0), sumB = cmpRows.reduce((s, r) => s + (Number(r.current) || 0), 0);
  box.innerHTML = `<p><strong>${diff.length}</strong> of ${list.length} units differ from ${esc(cmpLabel)}. This month in all: ₹ ${fmt(sumA)} here, ₹ ${fmt(sumB)} in ${esc(cmpLabel)} (difference ₹ ${fmt(sumA - sumB)}).</p>
    <div class="table-scroll"><table class="br-table"><thead><tr><th>Unit</th><th>Name</th><th class="num">This month here</th><th class="num">In ${esc(cmpLabel)}</th><th class="num">Difference</th><th>Charges that differ</th></tr></thead><tbody>
    ${shown.map((x) => `<tr class="${x.differs ? 'br-diff' : ''}"><td>${esc(x.unit)}</td><td>${esc(x.name || '')}</td><td class="num">${x.aCur == null ? '—' : fmt(x.aCur)}</td><td class="num">${x.bCur == null ? '—' : fmt(x.bCur)}</td>
      <td class="num">${x.dCur ? fmt(x.dCur) : ''}</td><td>${x.diffs.map((d) => `${esc(LABEL[d.code] || d.code)}: ${fmt(d.a)} / ${fmt(d.b)}`).join('; ')}</td></tr>`).join('')}</tbody></table></div>`;
}

/* --- decisions --- */
const ref = () => ctx.fb.F.doc(ctx.fb.db, 'billRuns', open.id);
async function approve() {
  const key = mine(), label = APPROVERS.find(([x]) => x === key)?.[1];
  const t = open.totals || {};
  const demand = open.kind === 'demand';
  const why = await ctx.askApproval({ title: `Approve the ${demand ? kindTitle(open).replace('Demand', 'demand') : kindTitle(open)} (version ${open.version})`,
    facts: demand ? [['Units', String(t.units)], ['Dues', `₹ ${fmt(t.arrears)}`], ['Interest if not paid (warning, not charged)', `₹ ${fmt(t.interest)}`], ['Pay by', dmy(open.dueDate)], ['As', label]]
      : [['Units', String(t.units)], ['This month', `₹ ${fmt(t.current)}`], ['Total due', `₹ ${fmt(t.total)}`], ['As', label]],
    action: 'Approve', note: 'Approve only after checking the amounts. The bills are published to the members only after all the approvals.' });
  if (!why) return;
  const { F } = ctx.fb;
  const approvals = { ...(open.approvals || {}), [key]: { uid: ctx.uid(), name: ctx.me()?.name || '', role: label, at: F.serverTimestamp(), reason: why } };
  const all = (open.required || []).every((k) => approvals[k]);
  await F.updateDoc(ref(), { approvals, ...(all ? { status: 'approved', approvedAt: F.serverTimestamp() } : {}), updatedAt: F.serverTimestamp() });
  await auditNow(ctx.fb, { action: 'billrun.approve', refNo: open.month, detail: `${kindTitle(open)} version ${open.version} approved as ${label}: ${why}`.slice(0, 500) }).catch(() => {});
  await openRun(open.id);
  if (all) await sendMail();
}
async function endRun(status) {
  const label = status === 'discarded' ? 'Discard' : 'Return for changes';
  const why = await ctx.askApproval({ title: `${label}: ${kindTitle(open)} (version ${open.version})`, facts: [['Status now', STATUS[open.status]]],
    action: label, note: status === 'discarded' ? 'It stays on record, marked discarded; it can never be published.' : 'It stays on record with your comments; it can no longer be published. Make a new draft with the changes.' });
  if (!why) return;
  const { F } = ctx.fb;
  await F.updateDoc(ref(), { status, returned: { by: ctx.uid(), byName: ctx.me()?.name || '', role: ctx.me()?.role || '', at: F.serverTimestamp(), reason: why }, updatedAt: F.serverTimestamp() });
  await auditNow(ctx.fb, { action: 'billrun.return', refNo: open.month, detail: `${kindTitle(open)} version ${open.version} ${status}: ${why}`.slice(0, 500) }).catch(() => {});
  await openRun(open.id);
}
async function sendMail(btn) {
  const msg = $('#br-msg');
  const go = async () => {
    try {
      if (!driveReady()) await loadDriveCfg(ctx.fb);
      const out = await driveCall(ctx.fb, 'billRunMail', { runId: open.id, csv: runCsv(open, rows) });
      const { F } = ctx.fb;
      await F.updateDoc(ref(), { notifiedAt: F.serverTimestamp(), notifiedBy: ctx.uid(), updatedAt: F.serverTimestamp() });
      await openRun(open.id);
      ctx.setMsg($('#br-msg').parentElement, `Approved by all. The email with the bills went to the Society’s address (${esc(out.sentTo || '')}).`, true);
    } catch (err) {
      ctx.setMsg(msg.parentElement, `Approved by all, but the email to the Society could not be sent: ${esc(ctx.errorText(err))} Press “Send the email to the Society” to try again.`);
    }
  };
  return btn ? ctx.busy(btn, go) : go();
}
async function publish(btn) {
  if (!open.notifiedAt) return;
  if (open.kind === 'demand') return publishDemand(btn);
  if (open.kind === 'lift') return publishLift(btn);
  const check = await checkRun(ctx.fb, open, rows);
  if (check.charges.length) {
    return ctx.setMsg($('#br-msg').parentElement, `Cannot publish: the charges are no longer the same as reviewed for ${check.charges.length} unit(s): ${check.charges.slice(0, 10).map((c) => `${esc(c.unit)} (₹${fmt(c.was)} → ₹${fmt(c.now)})`).join(', ')}. Settings, lift expenses or interest on past arrears changed after the review: make a new draft and have it approved.`);
  }
  const published = runs.find((r) => r.month === open.month && r.status === 'published' && !r.kind);
  if (published) return ctx.setMsg($('#br-msg').parentElement, `Version ${published.version} of ${esc(monthLabel(open.month))} is already published.`);
  const facts = [['Units', String(rows.length - check.gone.length)], ['This month', `₹ ${fmt(open.totals?.current)}`]];
  if (check.arrears.length) facts.push(['Arrears changed since the review', `${check.arrears.length} unit(s), from receipts or corrections recorded since: ${check.arrears.slice(0, 6).map((a) => `${a.unit} ₹${fmt(a.was)} → ₹${fmt(a.now)}`).join(', ')}`]);
  if (check.gone.length) facts.push(['Already billed or no longer active', check.gone.join(', ')]);
  const why = await ctx.askApproval({ title: `Publish the ${monthLabel(open.month)} bills (version ${open.version}) to the members`, facts, action: 'Publish',
    note: 'The bills go into the members’ accounts (ledger and balance) and can be seen and sent. The arrears are as on now; the charges are as approved.' });
  if (!why) return;
  await ctx.busy(btn, async () => {
    const res = await publishRun(ctx.fb, open, rows, { onProgress: (i, n) => { $('#br-msg').textContent = `${i} of ${n} units…`; } });
    const { F } = ctx.fb;
    await F.updateDoc(ref(), { status: 'published', publishedBy: ctx.uid(), publishedByName: ctx.me()?.name || '', publishedAt: F.serverTimestamp(),
      publishResult: { made: res.made.length, skipped: res.skipped.length, failed: res.failed.length, arrearsChanged: res.arrearsChanged.length, reason: why }, updatedAt: F.serverTimestamp() });
    for (const o of runs.filter((x) => x.month === open.month && x.id !== open.id && !x.kind && ['draft', 'approved', 'returned'].includes(x.status))) {
      await F.updateDoc(F.doc(ctx.fb.db, 'billRuns', o.id), { status: 'superseded', supersededBy: open.id, updatedAt: F.serverTimestamp() }).catch(() => {});
    }
    await auditNow(ctx.fb, { action: 'billrun.publish', refNo: open.month, count: res.made.length,
      detail: `${monthLabel(open.month)} version ${open.version} published: ${res.made.length} bills${res.failed.length ? `, ${res.failed.length} failed (${res.failed.slice(0, 8).map((f) => f.unit).join(', ')})` : ''}; ${why}`.slice(0, 500) }).catch(() => {});
    await loadBillRuns();
    await openRun(open.id);
    ctx.setMsg($('#br-msg').parentElement, `${res.made.length} bills published.${res.failed.length ? ` <strong>${res.failed.length} failed:</strong> ${res.failed.map((f) => esc(`${f.unit} – ${f.error}`)).join('; ')}` : ''}`, !res.failed.length);
    await ctx.onPublished(open.month);
  });
}
/** 4.12.0: demand bills to the members (no ledger change); dues as on now; units that have paid up are left out. */
async function publishDemand(btn) {
  const why = await ctx.askApproval({ title: `Publish the ${kindTitle(open).replace('Demand', 'demand')} (version ${open.version}) to the members`,
    facts: [['Units', String(rows.length)], ['Dues as reviewed', `₹ ${fmt(open.totals?.arrears)}`], ['Interest if not paid (warning)', `₹ ${fmt(open.totals?.interest)}`], ['Pay by', dmy(open.dueDate)]],
    action: 'Publish', note: 'Each unit gets a demand bill in its account, with the dues as on now (units that have paid up since are left out). Nothing is added to their accounts.' });
  if (!why) return;
  await ctx.busy(btn, async () => {
    const res = await publishDemandRun(ctx.fb, open, rows, { onProgress: (i, n) => { $('#br-msg').textContent = `${i} of ${n} units…`; } });
    const { F } = ctx.fb;
    await F.updateDoc(ref(), { status: 'published', publishedBy: ctx.uid(), publishedByName: ctx.me()?.name || '', publishedAt: F.serverTimestamp(),
      publishResult: { made: res.made.length, skipped: res.skipped.length, failed: res.failed.length, arrearsChanged: res.changed.length, reason: why }, updatedAt: F.serverTimestamp() });
    await auditNow(ctx.fb, { action: 'billrun.publish', refNo: open.month, count: res.made.length,
      detail: `${kindTitle(open)} version ${open.version} published: ${res.made.length} demand bills${res.skipped.length ? `; paid up, left out: ${res.skipped.join(', ')}` : ''}${res.failed.length ? `; ${res.failed.length} failed` : ''}; ${why}`.slice(0, 500) }).catch(() => {});
    await loadBillRuns();
    await openRun(open.id);
    ctx.setMsg($('#br-msg').parentElement, `${res.made.length} demand bills published.${res.skipped.length ? ` Paid up since, left out: ${esc(res.skipped.join(', '))}.` : ''}${res.failed.length ? ` <strong>${res.failed.length} failed:</strong> ${res.failed.map((f) => esc(`${f.unit} – ${f.error}`)).join('; ')}` : ''}`, !res.failed.length);
  });
}
/** 4.17.0: separate lift electricity bills: added to each unit's account (ledger and balance), numbered LE/FY/nnn. */
async function publishLift(btn) {
  const published = runs.find((r) => r.kind === 'lift' && r.lift === open.lift && r.upTo >= open.upTo && r.status === 'published' && r.id !== open.id);
  if (published) return ctx.setMsg($('#br-msg').parentElement, `Version ${published.version} of these lift electricity bills (up to ${esc(monthLabel(published.upTo))}) is already published.`);
  const why = await ctx.askApproval({ title: `Publish the ${kindTitle(open)} (version ${open.version}) to the members`,
    facts: [['Units', String(rows.length)], ['Lift electricity', `₹ ${fmt(open.totals?.current)}`], ['Up to', monthLabel(open.upTo)], ['Pay by', dmy(open.dueDate)]],
    action: 'Publish', note: 'Each unit gets a lift electricity bill, added to its account (ledger and balance) like a maintenance bill.' });
  if (!why) return;
  await ctx.busy(btn, async () => {
    const res = await publishLiftRun(ctx.fb, open, rows, { onProgress: (i, n) => { $('#br-msg').textContent = `${i} of ${n} units…`; } });
    const { F } = ctx.fb;
    await F.updateDoc(ref(), { status: 'published', publishedBy: ctx.uid(), publishedByName: ctx.me()?.name || '', publishedAt: F.serverTimestamp(),
      publishResult: { made: res.made.length, skipped: res.skipped.length, failed: res.failed.length, reason: why }, updatedAt: F.serverTimestamp() });
    for (const o of runs.filter((x) => x.kind === 'lift' && x.lift === open.lift && x.id !== open.id && ['draft', 'approved', 'returned'].includes(x.status))) {
      await F.updateDoc(F.doc(ctx.fb.db, 'billRuns', o.id), { status: 'superseded', supersededBy: open.id, updatedAt: F.serverTimestamp() }).catch(() => {});
    }
    await auditNow(ctx.fb, { action: 'billrun.publish', refNo: open.month, count: res.made.length,
      detail: `${kindTitle(open)} version ${open.version} published: ${res.made.length} bills${res.skipped.length ? `; already billed, left out: ${res.skipped.join(', ')}` : ''}${res.failed.length ? `; ${res.failed.length} failed` : ''}; ${why}`.slice(0, 500) }).catch(() => {});
    await loadBillRuns();
    await openRun(open.id);
    ctx.setMsg($('#br-msg').parentElement, `${res.made.length} lift electricity bills published.${res.failed.length ? ` <strong>${res.failed.length} failed:</strong> ${res.failed.map((f) => esc(`${f.unit} – ${f.error}`)).join('; ')}` : ''}`, !res.failed.length);
  });
}
function printRun() {
  document.body.classList.add('printing-br');
  window.print();
  setTimeout(() => document.body.classList.remove('printing-br'), 500);
}
function csvRun() {
  ctx.saveBlob(new Blob(['﻿' + runCsv(open, rows)], { type: 'text/csv' }), `${open.kind === 'demand' ? `demand-bills-${open.billDate}` : open.kind === 'lift' ? `lift-electricity-bills-${open.lift}-${open.billDate}` : `bills-${open.month}`}-v${open.version}.csv`).catch((err) => alert(ctx.errorText(err)));
}
