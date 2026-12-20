// 4.13.0: Accounts → Meetings. The committee sets up a General Body meeting (AGM / SGM), or a practice meeting,
// builds the voter roll (one vote per membership), gives notice, opens the session, opens and closes voting on each
// agenda item, records members present in person (hybrid) and their votes, and closes the meeting. Everything is
// kept: who was present and when, every vote with its time, the counts and outcomes, and the activity trail.
import { esc } from './data.js';
import { auditNow } from './audit.js';
import { todayIST, ddmmyyyy } from './billing-core.js';
import { defaulterUnits } from './defaulters.js';
import { MEETING_KINDS, STATUS, RESOLUTION_OPTIONS, MAJORITY, quorumNeed, buildRoll, tally, outcome, newReceipt, publishedReceipts, csv,
  isTie, outcomeWithCasting, voteEndsAt, mmss, minutesDraft } from './meetings-core.js';
import { loadDriveCfg, driveReady, driveCall } from './drive.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
let ctx = null, meetings = [], cur = null, items = [], roll = [], attendance = [], votes = [], users = [], draftRoll = null, unsub = [], minutes = null, mailed = [];
// 4.14.0: the countdown of the item open for voting, ticking once a second
setInterval(() => {
  for (const el of document.querySelectorAll('[data-countdown]')) {
    const left = Number(el.dataset.countdown) - Date.now();
    el.textContent = left > 0 ? `Time left ${mmss(left)}` : 'Time is up: close and count';
    el.classList.toggle('mt-timeup', left <= 0);
  }
}, 1000);
const when = (ts) => (ts?.toDate ? ts.toDate().toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const timeOf = (ts) => (ts?.toDate ? ts.toDate().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '');
const ref = (...p) => ctx.fb.F.doc(ctx.fb.db, 'meetings', ...p);
const col = (...p) => ctx.fb.F.collection(ctx.fb.db, 'meetings', ...p);
const canRun = () => ctx.can('committeeView');
const kindName = (m) => `${m.test ? 'Practice: ' : ''}${MEETING_KINDS[m.kind] || m.kind}`;

export function initMeetings(c) {
  ctx = c;
  $('#mt-new').addEventListener('click', () => editMeeting(null, false));
  $('#mt-new-test').addEventListener('click', () => editMeeting(null, true));
  $('#mt-list').addEventListener('click', (e) => { const b = e.target.closest('[data-mt-open]'); if (b) openMeeting(b.dataset.mtOpen).catch(fail); });
  $('#mt-form').addEventListener('submit', saveMeeting);
  $('#mt-cancel').addEventListener('click', () => $('#mt-dialog').close());
  $('#it-form').addEventListener('submit', saveItem);
  $('#it-cancel').addEventListener('click', () => $('#it-dialog').close());
  $('#it-form').type.addEventListener('change', itTypeChanged);
  $('#mt-view').addEventListener('click', onViewClick);
  $('#mt-view').addEventListener('change', onViewChange);
}
const fail = (err) => { console.error(err); alert(ctx.errorText(err)); };

export async function loadMeetings() {
  const { F } = ctx.fb;
  const snap = await F.getDocs(col());
  meetings = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  $('#mt-new').hidden = $('#mt-new-test').hidden = !canRun();
  $('#mt-list').innerHTML = meetings.length ? `<div class="table-scroll"><table><thead><tr><th>Date</th><th>Meeting</th><th>Status</th><th class="num">Voters</th><th></th></tr></thead><tbody>
    ${meetings.map((m) => `<tr class="${cur?.id === m.id ? 'on' : ''}"><td>${ddmmyyyy(m.date)} ${esc(m.time || '')}</td><td>${m.test ? '<span class="status-pill test">Practice</span> ' : ''}${esc(m.title)}<span class="sub">${esc(MEETING_KINDS[m.kind] || '')}</span></td>
      <td><span class="mt-st mt-${esc(m.status)}">${esc(STATUS[m.status] || m.status)}</span></td><td class="num">${m.rollCount ?? ''}</td>
      <td><button class="btn btn-small" type="button" data-mt-open="${esc(m.id)}">Open</button></td></tr>`).join('')}</tbody></table></div>`
    : '<p class="muted">No meetings yet. Start with a practice meeting, so members can try voting before the real one.</p>';
  if (cur) await openMeeting(cur.id);
}

/* ---------- the meeting form ---------- */
function editMeeting(m, test) {
  const f = $('#mt-form');
  f.reset();
  f.dataset.id = m?.id || '';
  f.dataset.test = m ? (m.test ? '1' : '') : (test ? '1' : '');
  $('#mt-dialog-title').textContent = m ? 'Change the meeting' : test ? 'New practice meeting' : 'New general body meeting';
  f.kind.value = m?.kind || 'AGM';
  f.title.value = m?.title || (test ? 'Practice meeting: try online voting' : `Annual General Body Meeting ${new Date().getFullYear()}`);
  f.date.value = m?.date || todayIST(); f.time.value = m?.time || '11:00';
  f.venue.value = m?.venue || ''; f.vcLink.value = m?.vcLink || ''; f.noticeRef.value = m?.noticeRef || '';
  f.defaultersVote.checked = m ? m.defaultersVote === true : true;
  f.castingVote.checked = m ? m.castingVote === true : false;
  f.voteMinutes.value = m?.voteMinutes ?? 3;
  $('#mt-test-note').hidden = !(f.dataset.test);
  setMsg(f, '');
  $('#mt-dialog').showModal();
}
async function saveMeeting(e) {
  e.preventDefault();
  const f = e.currentTarget, { F } = ctx.fb, id = f.dataset.id, test = f.dataset.test === '1';
  const title = f.title.value.trim(), date = f.date.value;
  if (!title || !date) return setMsg(f, 'Give the title and the date.');
  if (f.vcLink.value && !/^https:\/\//.test(f.vcLink.value.trim())) return setMsg(f, 'The video conferencing link starts with https://');
  const rec = { kind: f.kind.value, title, date, time: f.time.value, venue: f.venue.value.trim(), vcLink: f.vcLink.value.trim(),
    noticeRef: f.noticeRef.value.trim(), defaultersVote: f.defaultersVote.checked, test,
    castingVote: f.castingVote.checked, voteMinutes: Math.max(0, Math.min(60, Number(f.voteMinutes.value) || 0)), updatedAt: F.serverTimestamp(), updatedBy: ctx.uid() };
  await ctx.busy($('button[type=submit]', f), async () => {
    try {
      let mid = id;
      if (id) await F.updateDoc(ref(id), rec);
      else {
        const r = F.doc(col());
        mid = r.id;
        await F.setDoc(r, { ...rec, status: 'draft', rollCount: 0, eligibleCount: 0, present: 0, openItem: '', createdBy: ctx.uid(), createdByName: ctx.me()?.name || '', createdAt: F.serverTimestamp() });
      }
      await auditNow(ctx.fb, { action: 'meeting.save', refNo: mid, detail: `${test ? 'Practice meeting' : rec.kind} “${title}” on ${ddmmyyyy(date)}${id ? ' changed' : ' set up'}${rec.defaultersVote ? '' : '; defaulters do not vote'}` });
      $('#mt-dialog').close();
      cur = { id: mid };
      await loadMeetings();
    } catch (err) { setMsg(f, esc(ctx.errorText(err))); }
  });
}
function setMsg(form, text, ok = false) { const p = $('.form-msg', form); if (p) { p.innerHTML = text; p.className = `form-msg${ok ? ' ok' : ''}`; } }

/* ---------- one meeting ---------- */
async function openMeeting(id) {
  unsub.forEach((u) => u()); unsub = [];
  const { F } = ctx.fb;
  const s = await F.getDoc(ref(id));
  if (!s.exists()) { cur = null; $('#mt-view').innerHTML = ''; return; }
  cur = { id, ...s.data() };
  const [it, rl, at, vt, mn, ml] = await Promise.all([F.getDocs(col(id, 'items')), F.getDocs(col(id, 'roll')), F.getDocs(col(id, 'attendance')), F.getDocs(col(id, 'votes')),
    F.getDoc(ref(id, 'minutes', 'final')).catch(() => null), F.getDocs(col(id, 'mail')).catch(() => ({ docs: [] }))]);
  minutes = mn?.exists() ? mn.data() : null;
  mailed = ml.docs.map((d) => d.id);
  items = it.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.no || 0) - (b.no || 0) || (a.round || 1) - (b.round || 1));
  roll = rl.docs.map((d) => ({ key: d.id, ...d.data() }));
  attendance = at.docs.map((d) => ({ key: d.id, ...d.data() }));
  votes = vt.docs.map((d) => ({ id: d.id, ...d.data() }));
  draftRoll = null;
  render();
  if (cur.status === 'open') live();
}
/** While in session: attendance and votes as they come in. */
function live() {
  const { F } = ctx.fb;
  unsub.push(F.onSnapshot(col(cur.id, 'attendance'), (snap) => {
    attendance = snap.docs.map((d) => ({ key: d.id, ...d.data() }));
    if (attendance.length !== cur.present) { cur.present = attendance.length; F.updateDoc(ref(cur.id), { present: attendance.length }).catch(() => {}); }
    render();
  }));
  unsub.push(F.onSnapshot(col(cur.id, 'votes'), (snap) => { votes = snap.docs.map((d) => ({ id: d.id, ...d.data() })); render(); }));
}

function render() {
  const m = cur, run = canRun();
  const eligible = roll.filter((r) => r.eligible).length, need = quorumNeed(roll.length);
  const present = attendance.length, presentElig = attendance.filter((a) => roll.find((r) => r.key === a.key)?.eligible).length;
  const quorumMet = present >= need && roll.length > 0;
  const btn = (act, label, cls = '') => `<button class="btn btn-small ${cls}" type="button" data-mt="${act}">${label}</button>`;
  const head = `<div class="mt-head ${m.test ? 'mt-test' : ''}">
    ${m.test ? '<p class="mt-banner">PRACTICE MEETING: for members to try the voting. Nothing decided here counts.</p>' : ''}
    <h2>${esc(m.title)} <span class="mt-st mt-${esc(m.status)}">${esc(STATUS[m.status])}</span></h2>
    <dl class="facts"><dt>Meeting</dt><dd>${esc(kindName(m))}</dd><dt>Date</dt><dd>${ddmmyyyy(m.date)} ${esc(m.time || '')}</dd>
      ${m.venue ? `<dt>Venue</dt><dd>${esc(m.venue)}</dd>` : ''}<dt>Video conferencing</dt><dd>${m.vcLink ? `<a href="${esc(m.vcLink)}" target="_blank" rel="noopener">${esc(m.vcLink)}</a>` : '<span class="muted">no link yet</span>'}</dd>
      ${m.noticeRef ? `<dt>Notice</dt><dd>${esc(m.noticeRef)}</dd>` : ''}<dt>Defaulters</dt><dd>${m.defaultersVote ? 'may vote' : 'do not vote (bye-laws / committee decision)'}</dd>
      <dt>Voting time</dt><dd>${m.voteMinutes ? `${m.voteMinutes} minutes an item (the chair can change it when opening)` : 'until the chair closes it'}</dd>
      <dt>Equal votes</dt><dd>${m.castingVote ? 'the Chairman has a casting vote (bye-laws)' : 'a re-vote can be held; no casting vote'}</dd>
      <dt>Voter roll</dt><dd>${roll.length} members (${eligible} may vote) · quorum ${need}</dd>
      ${m.status !== 'draft' ? `<dt>Present</dt><dd><strong>${present}</strong> (${attendance.filter((a) => a.mode === 'online').length} online, ${attendance.filter((a) => a.mode === 'in person').length} in person) · <span class="${quorumMet ? 'ok-text' : 'cr-overdue'}">${quorumMet ? 'quorum present' : `quorum not yet: ${need} needed`}</span></dd>` : ''}
      ${m.recording ? `<dt>Recording</dt><dd><a href="${esc(m.recording)}" target="_blank" rel="noopener">${esc(m.recording)}</a></dd>` : ''}</dl>
    <div class="form-actions no-print">
      ${run && m.status !== 'closed' ? btn('edit', 'Change details') : ''}
      ${run && m.status === 'draft' ? btn('notice', 'Give notice to members', 'btn-primary') + btn('delete', 'Delete', 'btn-danger') : ''}
      ${run && m.status === 'notified' ? btn('open', 'Open the session', 'btn-primary') : ''}
      ${run && m.status === 'open' ? btn('close', 'Close the meeting', 'btn-primary') : ''}
      ${run && m.status === 'closed' ? btn('recording', m.recording ? 'Change the recording link' : 'Add the recording link') : ''}
      ${btn('csv-att', 'Attendance (CSV)')}${btn('csv-votes', 'Votes register (CSV)')}${btn('print', 'Print the record')}</div>
    <p class="form-msg" id="mt-msg" role="status"></p></div>`;
  $('#mt-view').innerHTML = head + itemsHTML(present, run) + (m.status === 'closed' ? minutesHTMLBox(run) : '') + rollHTML(run) + attendanceHTML(run);
  $('#mt-print-head').textContent = `${m.title} · ${kindName(m)} · ${ddmmyyyy(m.date)} · printed ${new Date().toLocaleString('en-IN')}`;
}

/* ---------- agenda items ---------- */
function itemsHTML(present, run) {
  const m = cur;
  const rows = items.map((it) => {
    const v = votes.filter((x) => x.itemId === it.id), t = tally(it, v);
    const counts = Object.entries(t.counts).map(([o, n]) => `${esc(o)}: <strong>${n}</strong>`).join(' · ');
    const res = it.result;
    const inPerson = it.status === 'open' && run ? inPersonVoting(it, v) : '';
    const ends = it.status === 'open' ? voteEndsAt(it) : 0;
    const tie = res && res.tie && !res.casting && m.status === 'open' && run;
    return `<div class="mt-item mt-${esc(it.status)}"><div class="mt-item-head"><span class="mt-no">${esc(it.no)}${it.round > 1 ? `<span class="sub">re-vote ${it.round - 1}</span>` : ''}</span>
      <div><strong>${esc(it.title)}</strong> <span class="mt-st mt-${esc(it.status)}">${it.status === 'open' ? 'Voting open' : it.status === 'closed' ? 'Voting closed' : 'Not yet voted'}</span>
        ${it.text ? `<p class="small-note">${esc(it.text).replace(/\n/g, '<br>')}</p>` : ''}
        <p class="small-note">${it.type === 'choice' ? `Choose one of: ${it.options.map(esc).join(', ')}` : 'For / Against / Abstain'} · ${esc(MAJORITY[it.majority] || '')}${it.proposer ? ` · proposed by ${esc(it.proposer)}${it.seconder ? `, seconded by ${esc(it.seconder)}` : ''}` : ''}</p></div>
      <div class="form-actions no-print">
        ${run && m.status !== 'closed' && it.status === 'pending' ? `<button class="btn btn-small" type="button" data-mt="item-edit" data-id="${esc(it.id)}">Change</button><button class="btn btn-small btn-danger" type="button" data-mt="item-del" data-id="${esc(it.id)}">Remove</button>` : ''}
        ${run && m.status === 'open' && it.status === 'pending' && !m.openItem ? `<button class="btn btn-small btn-primary" type="button" data-mt="item-open" data-id="${esc(it.id)}">Open voting</button>` : ''}
        ${run && m.status === 'open' && it.status === 'open' ? `<button class="btn btn-small btn-primary" type="button" data-mt="item-close" data-id="${esc(it.id)}">Close voting and count</button>` : ''}
      </div></div>
      ${it.status === 'open' ? `<p class="mt-live">Votes so far: <strong>${t.cast}</strong> of ${present} present · ${counts}${ends ? ` · <span class="mt-countdown" data-countdown="${ends}">Time left ${mmss(ends - Date.now())}</span>` : ''}</p>${inPerson}` : ''}
      ${res ? `<div class="mt-result ${res.passed === false || (it.type === 'choice' && !res.winner) ? 'no' : 'yes'}"><strong>${esc(res.text)}</strong>
        <span class="small-note">Present ${res.present} · votes cast ${res.cast} · ${Object.entries(res.counts).map(([o, n]) => `${esc(o)} ${n}`).join(', ')} · counted ${when(it.closedAt)}${res.casting ? ` · casting vote recorded by ${esc(res.casting.byName || '')}` : ''}</span></div>` : ''}
      ${tie ? `<div class="mt-tie no-print"><strong>The votes are equal.</strong>
        ${!items.some((x) => x.revoteOf === it.id) && !cur.openItem ? `<button class="btn btn-small" type="button" data-mt="revote" data-id="${esc(it.id)}">Hold a re-vote</button>` : ''}
        ${cur.castingVote ? `<span class="small-note">Chairman’s casting vote:</span> ${it.options.filter((o) => o !== 'Abstain').map((o) => `<button class="btn btn-small" type="button" data-mt="casting" data-id="${esc(it.id)}" data-choice="${esc(o)}">${esc(o)}</button>`).join(' ')}` : ''}</div>` : ''}
    </div>`;
  }).join('');
  return `<section class="mt-sec"><h3>Agenda and voting</h3>${rows || '<p class="muted">No items yet.</p>'}
    ${run && cur.status !== 'closed' ? '<div class="form-actions no-print"><button class="btn" type="button" data-mt="item-add">Add an item</button></div>' : ''}</section>`;
}
function inPersonVoting(it, v) {
  const voted = new Set(v.map((x) => x.key));
  const list = attendance.filter((a) => a.mode === 'in person' && !voted.has(a.key)).map((a) => roll.find((r) => r.key === a.key)).filter((r) => r && r.eligible);
  if (!list.length) return '';
  return `<details class="mt-inperson no-print"><summary>Record votes of members present in person (${list.length} not yet)</summary>
    <table><tbody>${list.map((r) => `<tr><td>${esc(r.unitLabels)}</td><td>${esc(r.name)}</td><td>${it.options.map((o) => `<button class="btn btn-small" type="button" data-mt="ip-vote" data-key="${esc(r.key)}" data-item="${esc(it.id)}" data-choice="${esc(o)}">${esc(o)}</button>`).join(' ')}</td></tr>`).join('')}</tbody></table></details>`;
}
function itTypeChanged() {
  const f = $('#it-form'), choice = f.type.value === 'choice';
  $('#it-options-wrap').hidden = !choice;
  if (choice && f.majority.value === 'present51' && !f.dataset.touched) f.majority.value = 'plurality';
  if (!choice && f.majority.value === 'plurality') f.majority.value = 'present51';
}
function editItem(it) {
  const f = $('#it-form');
  f.reset(); f.dataset.id = it?.id || ''; delete f.dataset.touched;
  f.no.value = it?.no ?? (items.length + 1);
  f.title.value = it?.title || ''; f.text.value = it?.text || '';
  f.type.value = it?.type || 'resolution';
  f.options.value = it?.type === 'choice' ? it.options.join('\n') : '';
  f.majority.value = it?.majority || 'present51';
  f.proposer.value = it?.proposer || ''; f.seconder.value = it?.seconder || '';
  itTypeChanged();
  setMsg(f, '');
  $('#it-dialog').showModal();
}
async function saveItem(e) {
  e.preventDefault();
  const f = e.currentTarget, { F } = ctx.fb;
  const type = f.type.value;
  const options = type === 'choice' ? [...new Set(f.options.value.split('\n').map((x) => x.trim()).filter(Boolean))] : RESOLUTION_OPTIONS;
  if (!f.title.value.trim()) return setMsg(f, 'Give the item a title.');
  if (type === 'choice' && (options.length < 2 || options.length > 12)) return setMsg(f, 'Give 2 to 12 options, one per line.');
  const rec = { no: Number(f.no.value) || items.length + 1, title: f.title.value.trim(), text: f.text.value.trim(), type, options,
    majority: f.majority.value, proposer: f.proposer.value.trim(), seconder: f.seconder.value.trim(), updatedAt: F.serverTimestamp() };
  await ctx.busy($('button[type=submit]', f), async () => {
    try {
      if (f.dataset.id) await F.updateDoc(ref(cur.id, 'items', f.dataset.id), rec);
      else await F.setDoc(F.doc(col(cur.id, 'items')), { ...rec, status: 'pending', createdAt: F.serverTimestamp() });
      await auditNow(ctx.fb, { action: 'meeting.save', refNo: cur.id, detail: `“${cur.title}”: item ${rec.no} “${rec.title}” ${f.dataset.id ? 'changed' : 'added'}` });
      $('#it-dialog').close();
      await openMeeting(cur.id);
    } catch (err) { setMsg(f, esc(ctx.errorText(err))); }
  });
}

/* ---------- voter roll ---------- */
function rollHTML(run) {
  const m = cur, editable = run && ['draft', 'notified'].includes(m.status);
  const shown = draftRoll || roll;
  const saved = !draftRoll;
  const intro = m.test ? 'Practice meeting: every approved login can be put on the roll, so everyone can try.'
    : 'One vote per membership: for each unit, the member whose name stands first in the share certificate (or an associate member with the member’s written consent). A member with two units has one vote. Units with no portal login are on the roll for attending and voting in person.';
  return `<section class="mt-sec"><h3>Voter roll <span class="muted">(${shown.length} members, ${shown.filter((r) => r.eligible).length} may vote${saved ? '' : ' · not saved yet'})</span></h3>
    <p class="small-note">${esc(intro)} Defaulters on the meeting date are marked${m.defaultersVote ? ' and may vote' : ' and do not vote'}. The roll is fixed when the session opens.</p>
    ${editable ? `<div class="form-actions no-print"><button class="btn" type="button" data-mt="roll-build">${roll.length ? 'Rebuild the roll' : 'Build the roll'}</button>
      ${draftRoll ? '<button class="btn btn-primary" type="button" data-mt="roll-save">Save the roll</button>' : ''}<span class="muted" id="mt-roll-progress"></span></div>` : ''}
    ${shown.length ? `<details class="mt-roll" ${draftRoll ? 'open' : ''}><summary>Show the roll</summary><div class="table-scroll"><table><thead><tr><th>Unit(s)</th><th>Voter</th><th>As</th><th>Defaulter</th><th>Votes</th>${draftRoll && !m.test ? '<th>Choose the voter</th>' : ''}</tr></thead><tbody>
      ${shown.map((r, i) => `<tr class="${r.eligible ? '' : 'mt-noelig'}"><td>${esc(r.unitLabels)}</td><td>${esc(r.name || '—')}${r.inPersonOnly ? '<span class="sub">no portal login: in person only</span>' : `<span class="sub">${esc(r.email || '')}</span>`}</td>
        <td>${esc(relLabel(r.relation))}${r.consent ? '<span class="sub">written consent</span>' : ''}</td><td>${r.defaulter ? '<span class="cr-overdue">Yes</span>' : ''}</td><td>${r.eligible ? 'Yes' : 'No'}</td>
        ${draftRoll && !m.test ? `<td>${r.units.map((u) => voterPick(u)).join('')}</td>` : ''}</tr>`).join('')}</tbody></table></div></details>` : ''}</section>`;
}
const REL = { owner: 'Member (owner)', jointOwner: 'Joint member', family: 'Associate member', tenant: 'Tenant', caretaker: 'Caretaker' };
const relLabel = (r) => REL[r] || r || '';
let rollInputs = { users: [], defaulters: new Set(), choice: {}, consent: {} };
function voterPick(unitId) {
  const cands = rollInputs.users.filter((p) => [p.unit, ...(p.moreUnits || [])].includes(unitId));
  if (!cands.length) return '';
  const label = ctx.units().find((u) => u.id === unitId)?.unit || unitId;
  const val = unitId in rollInputs.choice ? rollInputs.choice[unitId] : (draftRoll.find((r) => r.units.includes(unitId))?.uid || '');
  const pick = cands.find((p) => p.uid === val);
  return `<label class="mt-pick">${esc(label)} <select data-pick="${esc(unitId)}"><option value="">No login (in person)</option>
    ${cands.map((p) => `<option value="${esc(p.uid)}" ${p.uid === val ? 'selected' : ''}>${esc(p.name)} – ${esc(relLabel(p.relation))}</option>`).join('')}</select>
    ${pick && !['owner', 'jointOwner'].includes(pick.relation) ? `<label class="check small-note"><input type="checkbox" data-consent="${esc(unitId)}" ${rollInputs.consent[unitId] ? 'checked' : ''}> member’s written consent received</label>` : ''}</label>`;
}
async function buildRollDraft() {
  const { F, db } = ctx.fb;
  $('#mt-roll-progress').textContent = 'Reading the members and the Defaulters page…';
  const units = ctx.units();
  const [us, def] = await Promise.all([
    F.getDocs(F.query(F.collection(db, 'users'), F.where('status', '==', 'approved'))),
    defaulterUnits(ctx.fb, units, cur.date).catch(() => new Set())
  ]);
  rollInputs.users = us.docs.map((d) => ({ uid: d.id, ...d.data() })).filter((p) => !p.removed && p.access !== 'basic');
  rollInputs.defaulters = def;
  if (!draftRoll) { rollInputs.choice = {}; rollInputs.consent = {}; for (const r of roll) for (const u of r.units || []) { rollInputs.choice[u] = r.uid || ''; if (r.consent) rollInputs.consent[u] = true; } }
  recompute();
}
function recompute() {
  draftRoll = buildRoll({ users: rollInputs.users, units: ctx.units(), defaulters: rollInputs.defaulters, choice: cur.test ? {} : rollInputs.choice,
    opts: { defaultersVote: cur.defaultersVote, everyLogin: cur.test } });
  for (const r of draftRoll) {
    const assoc = r.uid && !['owner', 'jointOwner'].includes(r.relation);
    r.consent = assoc && r.units.every((u) => rollInputs.consent[u]);
    if (assoc && !cur.test && !r.consent) r.eligible = false;   // an associate member votes only with written consent
  }
  render();
}
async function saveRoll(btn) {
  const { F, db } = ctx.fb;
  const missing = draftRoll.filter((r) => r.uid && !['owner', 'jointOwner'].includes(r.relation) && !r.consent && !cur.test);
  if (missing.length && !confirm(`${missing.length} associate member(s) without the member’s written consent will not vote: ${missing.map((r) => r.unitLabels).join(', ')}. Save the roll?`)) return;
  await ctx.busy(btn, async () => {
    const keep = new Set(draftRoll.map((r) => r.key));
    const old = roll.filter((r) => !keep.has(r.key));
    for (let i = 0; i < Math.max(draftRoll.length, old.length); i += 400) {
      const batch = F.writeBatch(db);
      for (const r of draftRoll.slice(i, i + 400)) batch.set(ref(cur.id, 'roll', r.key), { uid: r.uid || '', name: r.name || '', email: r.email || '', relation: r.relation || '', units: r.units, unitLabels: r.unitLabels,
        defaulter: r.defaulter, eligible: r.eligible, consent: Boolean(r.consent), inPersonOnly: Boolean(r.inPersonOnly) });
      for (const r of old.slice(i, i + 400)) batch.delete(ref(cur.id, 'roll', r.key));
      await batch.commit();
    }
    const eligible = draftRoll.filter((r) => r.eligible).length;
    await F.updateDoc(ref(cur.id), { rollCount: draftRoll.length, eligibleCount: eligible, quorum: quorumNeed(draftRoll.length), rollSavedAt: F.serverTimestamp(), rollSavedBy: ctx.uid(),
      rollUnits: draftRoll.map((r) => r.unitLabels) });
    await auditNow(ctx.fb, { action: 'meeting.roll', refNo: cur.id, count: draftRoll.length,
      detail: `“${cur.title}”: voter roll of ${draftRoll.length} members, ${eligible} may vote; ${draftRoll.filter((r) => r.defaulter).length} defaulters (${cur.defaultersVote ? 'may vote' : 'do not vote'}); quorum ${quorumNeed(draftRoll.length)}` });
    await openMeeting(cur.id);
    $('#mt-msg').textContent = 'Voter roll saved.';
  });
}

/* ---------- attendance ---------- */
function attendanceHTML(run) {
  if (cur.status === 'draft' || cur.status === 'notified') return '';
  const byKey = Object.fromEntries(attendance.map((a) => [a.key, a]));
  const rows = roll.slice().sort((a, b) => (byKey[b.key] ? 1 : 0) - (byKey[a.key] ? 1 : 0) || a.unitLabels.localeCompare(b.unitLabels, 'en', { numeric: true }));
  return `<section class="mt-sec"><h3>Attendance <span class="muted">(${attendance.length} of ${roll.length} present)</span></h3>
    <p class="small-note">Members on video conferencing mark themselves present on their page (time noted from the server). Mark those present in person here.</p>
    <details class="mt-att" open><summary>Show the attendance</summary><div class="table-scroll"><table><thead><tr><th>Unit(s)</th><th>Member</th><th>Present</th><th>Since</th><th></th></tr></thead><tbody>
    ${rows.map((r) => { const a = byKey[r.key]; return `<tr><td>${esc(r.unitLabels)}</td><td>${esc(r.name || '—')}${r.eligible ? '' : '<span class="sub">does not vote</span>'}</td>
      <td>${a ? `<strong>${esc(a.mode === 'online' ? 'Online' : 'In person')}</strong>` : '<span class="muted">—</span>'}</td><td>${a ? timeOf(a.at) : ''}</td>
      <td class="no-print">${run && cur.status === 'open' ? (a ? (a.mode === 'in person' ? `<button class="btn btn-small" type="button" data-mt="att-del" data-key="${esc(r.key)}">Undo</button>` : '')
        : `<button class="btn btn-small" type="button" data-mt="att-in" data-key="${esc(r.key)}">Present in person</button>`) : ''}</td></tr>`; }).join('')}</tbody></table></div></details></section>`;
}

/* ---------- actions ---------- */
async function onViewClick(e) {
  const b = e.target.closest('[data-mt]');
  if (!b) return;
  const act = b.dataset.mt, { F } = ctx.fb;
  try {
    if (act === 'edit') return editMeeting(cur, cur.test);
    if (act === 'item-add') return editItem(null);
    if (act === 'item-edit') return editItem(items.find((x) => x.id === b.dataset.id));
    if (act === 'roll-build') return await ctx.busy(b, buildRollDraft);
    if (act === 'roll-save') return await saveRoll(b);
    if (act === 'print') { document.body.classList.add('printing-mt'); window.print(); setTimeout(() => document.body.classList.remove('printing-mt'), 500); return; }
    if (act === 'csv-att') return download(`attendance-${cur.date}.csv`, attendanceCsv());
    if (act === 'csv-votes') return download(`votes-${cur.date}.csv`, votesCsv());
    if (act === 'item-del') {
      if (!confirm('Remove this item from the agenda?')) return;
      await F.deleteDoc(ref(cur.id, 'items', b.dataset.id));
      await auditNow(ctx.fb, { action: 'meeting.save', refNo: cur.id, detail: `“${cur.title}”: item removed` });
      return await openMeeting(cur.id);
    }
    if (act === 'delete') {
      if (!confirm('Delete this draft meeting? (Its items and roll stay in the database but are no longer shown.)')) return;
      await F.deleteDoc(ref(cur.id));
      await auditNow(ctx.fb, { action: 'meeting.save', refNo: cur.id, detail: `Draft meeting “${cur.title}” deleted` });
      cur = null; $('#mt-view').innerHTML = '';
      return await loadMeetings();
    }
    if (act === 'notice') return await setStatus(b, 'notified');
    if (act === 'open') return await setStatus(b, 'open');
    if (act === 'close') return await setStatus(b, 'closed');
    if (act === 'recording') {
      const url = prompt('Link to the meeting recording (kept with the Society’s records):', cur.recording || 'https://');
      if (url === null) return;
      if (url && !/^https:\/\//.test(url)) return alert('The link starts with https://');
      // a closed meeting: only the recording link can still be added (rules)
      await F.updateDoc(ref(cur.id), { recording: url, recordingAt: F.serverTimestamp(), recordingBy: ctx.uid() });
      await auditNow(ctx.fb, { action: 'meeting.save', refNo: cur.id, detail: `“${cur.title}”: recording ${url || 'removed'}` });
      return await openMeeting(cur.id);
    }
    if (act === 'item-open') return await itemOpen(b, b.dataset.id);
    if (act === 'revote') return await revote(b, b.dataset.id);
    if (act === 'casting') return await casting(b, b.dataset.id, b.dataset.choice);
    if (act === 'min-draft') return await minutesMake(b);
    if (act === 'min-save') return await minutesSave(b);
    if (act === 'min-approve') return await minutesApprove(b);
    if (act === 'min-back') return await minutesBack(b);
    if (act === 'min-publish') return await minutesPublish(b);
    if (act === 'mail-voters') return await mailVoters(b);
    if (act === 'item-close') return await itemClose(b, b.dataset.id);
    if (act === 'att-in') {
      const r = roll.find((x) => x.key === b.dataset.key);
      await ctx.busy(b, async () => {
        await F.setDoc(ref(cur.id, 'attendance', r.key), { mode: 'in person', at: F.serverTimestamp(), by: ctx.uid() });
        await auditNow(ctx.fb, { action: 'meeting.inperson', refNo: cur.id, detail: `“${cur.title}”: ${r.unitLabels} ${r.name} present in person` });
      });
      if (!unsub.length) await openMeeting(cur.id);
      return;
    }
    if (act === 'att-del') {
      const r = roll.find((x) => x.key === b.dataset.key);
      if (votes.some((v) => v.key === r.key)) return alert('This member has voted already; their attendance stays.');
      await F.deleteDoc(ref(cur.id, 'attendance', r.key));
      await auditNow(ctx.fb, { action: 'meeting.inperson', refNo: cur.id, detail: `“${cur.title}”: ${r.unitLabels} not present (undone)` });
      if (!unsub.length) await openMeeting(cur.id);
      return;
    }
    if (act === 'ip-vote') {
      const r = roll.find((x) => x.key === b.dataset.key), it = items.find((x) => x.id === b.dataset.item), choice = b.dataset.choice;
      if (!confirm(`Record the vote of ${r.unitLabels} ${r.name} on item ${it.no}: ${choice}?`)) return;
      await ctx.busy(b, async () => {
        await F.setDoc(ref(cur.id, 'votes', `${it.id}_${r.key}`), { itemId: it.id, key: r.key, uid: r.uid || '', choice, at: F.serverTimestamp(), receipt: newReceipt(), mode: 'in person', recordedBy: ctx.uid() });
        await auditNow(ctx.fb, { action: 'meeting.inperson', refNo: cur.id, detail: `“${cur.title}”: in-person vote of ${r.unitLabels} recorded on item ${it.no}` });
      });
      if (!unsub.length) await openMeeting(cur.id);
    }
  } catch (err) { fail(err); }
}
function onViewChange(e) {
  const p = e.target.closest('[data-pick]'), c = e.target.closest('[data-consent]');
  if (p) { rollInputs.choice[p.dataset.pick] = p.value; recompute(); }
  if (c) { rollInputs.consent[c.dataset.consent] = c.checked; recompute(); }
}

async function setStatus(btn, status) {
  const { F } = ctx.fb, m = cur;
  if (status === 'notified' && !roll.length) return alert('Build and save the voter roll first.');
  if (status === 'notified' && !items.length) return alert('Add the agenda items first.');
  if (status === 'open' && !m.vcLink && !confirm('There is no video conferencing link. Open the session anyway (in person only)?')) return;
  const titles = { notified: 'Give notice: members see the meeting, its agenda and the video conferencing link', open: 'Open the session: members can mark themselves present; the voter roll is fixed', closed: 'Close the meeting: no more attendance or votes' };
  const facts = [['Meeting', `${kindName(m)}: ${m.title}`], ['Date', `${ddmmyyyy(m.date)} ${m.time || ''}`], ['Voter roll', `${roll.length} (${roll.filter((r) => r.eligible).length} may vote)`]];
  if (status === 'closed') {
    if (items.some((i) => i.status === 'open')) return alert('Close the voting on the open item first.');
    facts.push(['Present', String(attendance.length)], ['Items voted', `${items.filter((i) => i.status === 'closed').length} of ${items.length}`]);
  }
  const why = await ctx.askApproval({ title: titles[status], facts, action: status === 'closed' ? 'Close' : status === 'open' ? 'Open' : 'Give notice',
    note: status === 'notified' && !m.test ? 'Give the written notice as the bye-laws require too (14 clear days for an AGM, 5 for a special meeting), with the link.' : '' });
  if (!why) return;
  await ctx.busy(btn, async () => {
    const patch = { status, [`${status === 'notified' ? 'notified' : status === 'open' ? 'opened' : 'closed'}At`]: F.serverTimestamp(), [`${status}By`]: ctx.uid() };
    if (status === 'closed') patch.present = attendance.length;
    await F.updateDoc(ref(m.id), patch);
    await auditNow(ctx.fb, { action: 'meeting.status', refNo: m.id, reason: why, detail: `“${m.title}”: ${STATUS[status]}${status === 'closed' ? `; ${attendance.length} present` : ''}` });
    await loadMeetings();
  });
}
async function itemOpen(btn, id) {
  const { F } = ctx.fb, it = items.find((x) => x.id === id);
  if (cur.openItem) return alert('Another item is open for voting. Close it first.');
  const need = quorumNeed(roll.length);
  if (attendance.length < need && !cur.test && !confirm(`Only ${attendance.length} present; the quorum is ${need}. Open voting anyway?`)) return;
  const ans = prompt(`Item ${it.no}: minutes for voting (0 = until you close it). Votes after the time are not accepted.`, String(cur.voteMinutes ?? 3));
  if (ans === null) return;
  const mins = Math.max(0, Math.min(60, Number(ans) || 0));
  await ctx.busy(btn, async () => {
    await F.updateDoc(ref(cur.id, 'items', id), { status: 'open', openedAt: F.serverTimestamp(), openedBy: ctx.uid(), durationSec: Math.round(mins * 60) });
    await F.updateDoc(ref(cur.id), { openItem: id });
    cur.openItem = id;
    await auditNow(ctx.fb, { action: 'meeting.item', refNo: cur.id, detail: `“${cur.title}”: voting opened on item ${it.no} “${it.title}” (${attendance.length} present; ${mins ? `${mins} minutes` : 'no time limit'})` });
    await openMeeting(cur.id);
  });
}
async function itemClose(btn, id) {
  const { F } = ctx.fb, it = items.find((x) => x.id === id);
  if (!confirm(`Close the voting on item ${it.no} and count the votes? Members can no longer vote on it.`)) return;
  await ctx.busy(btn, async () => {
    // Close first, then count every vote saved (no vote can arrive once the item is closed).
    await F.updateDoc(ref(cur.id, 'items', id), { status: 'closed', closedAt: F.serverTimestamp(), closedBy: ctx.uid() });
    await F.updateDoc(ref(cur.id), { openItem: '' });
    const [vs, at] = await Promise.all([F.getDocs(F.query(col(cur.id, 'votes'), F.where('itemId', '==', id))), F.getDocs(col(cur.id, 'attendance'))]);
    const v = vs.docs.map((d) => d.data()), present = at.size;
    const t = tally(it, v), o = outcome(it, t.counts, present);
    const result = { counts: t.counts, cast: t.cast, present, eligiblePresent: at.docs.filter((d) => roll.find((r) => r.key === d.id)?.eligible).length,
      online: v.filter((x) => x.mode === 'online').length, inPerson: v.filter((x) => x.mode === 'in person').length,
      text: o.text, need: o.need, ...(it.type === 'choice' ? { winner: o.winner } : { passed: o.passed }), receipts: publishedReceipts(v), tie: isTie(it, t.counts) };
    await F.updateDoc(ref(cur.id, 'items', id), { result });
    cur.openItem = '';
    await auditNow(ctx.fb, { action: 'meeting.item', refNo: cur.id, count: t.cast, detail: `“${cur.title}”: item ${it.no} “${it.title}” closed: ${o.text} (${Object.entries(t.counts).map(([k, n]) => `${k} ${n}`).join(', ')})` });
    await openMeeting(cur.id);
  });
}

/* ---------- 4.14.0: equal votes ---------- */
async function revote(btn, id) {
  const { F } = ctx.fb, it = items.find((x) => x.id === id);
  if (!confirm(`Hold a re-vote on item ${it.no} “${it.title}”? The first count stays on record; members vote again on a new copy of the item.`)) return;
  await ctx.busy(btn, async () => {
    const { result, status, openedAt, openedBy, closedAt, closedBy, durationSec, ...base } = it;
    delete base.id;
    await F.setDoc(F.doc(col(cur.id, 'items')), { ...base, status: 'pending', round: (it.round || 1) + 1, revoteOf: it.id, createdAt: F.serverTimestamp() });
    await auditNow(ctx.fb, { action: 'meeting.item', refNo: cur.id, detail: `“${cur.title}”: re-vote added for item ${it.no} “${it.title}” (votes were equal)` });
    await openMeeting(cur.id);
  });
}
async function casting(btn, id, choice) {
  const { F } = ctx.fb, it = items.find((x) => x.id === id), r = it.result;
  const o = outcomeWithCasting(it, r.counts, r.present, choice);
  const why = await ctx.askApproval({ title: `Record the Chairman’s casting vote on item ${it.no}: ${choice}`,
    facts: [['Item', it.title], ['Votes', Object.entries(r.counts).map(([k, n]) => `${k} ${n}`).join(', ')], ['Result with it', o.text]],
    action: 'Record', note: 'Only where the Society’s bye-laws give the Chairman a casting vote when votes are equal. It cannot be undone.' });
  if (!why) return;
  await ctx.busy(btn, async () => {
    const res = { ...r, counts: o.counts, text: o.text, ...(it.type === 'choice' ? { winner: o.winner } : { passed: o.passed }),
      casting: { choice, by: ctx.uid(), byName: ctx.me()?.name || '', reason: why, at: new Date().toISOString() } };
    await F.updateDoc(ref(cur.id, 'items', id), { result: res });
    await auditNow(ctx.fb, { action: 'meeting.item', refNo: cur.id, reason: why, detail: `“${cur.title}”: Chairman’s casting vote on item ${it.no}: ${choice}. ${o.text}` });
    await openMeeting(cur.id);
  });
}

/* ---------- 4.14.0: the minutes ---------- */
const MIN_ST = { draft: 'Draft (being prepared)', approved: 'Approved by the Chairman', published: 'Published to the members' };
function minutesHTMLBox(run) {
  const mn = minutes, isChair = ctx.me()?.role === 'Chairman';
  const head = `<section class="mt-sec mt-minutes"><h3>Minutes${mn ? ` <span class="mt-st mt-${mn.status === 'published' ? 'closed' : 'notified'}">${esc(MIN_ST[mn.status] || mn.status)}</span>` : ''}</h3>`;
  if (!mn) return `${head}<p class="small-note">Make the first draft from this meeting’s record: attendance, quorum, and each item with its votes and result. The Secretary completes it (who chaired, the time it ended); the Chairman approves it; then it is published to the members and emailed to the Society as a PDF.</p>
    ${run ? '<div class="form-actions no-print"><button class="btn btn-primary" type="button" data-mt="min-draft">Draft the minutes</button></div>' : ''}</section>`;
  const meta = `<p class="small-note">Drafted by ${esc(mn.draftedByName || '')}${mn.updatedByName ? `, last changed by ${esc(mn.updatedByName)}` : ''}${mn.approval ? ` · approved by ${esc(mn.approval.name)} (${esc(mn.approval.role)}), ${when(mn.approval.at)}: “${esc(mn.approval.reason)}”` : ''}${mn.publishedAt ? ` · published ${when(mn.publishedAt)}${mn.emailedTo ? `, emailed to ${esc(mn.emailedTo)}` : ''}` : ''}</p>`;
  const open = `<a class="btn btn-small" href="print.html?minutes=${esc(cur.id)}" target="_blank" rel="noopener">Open / print the minutes</a>`;
  if (mn.status === 'draft') return `${head}${meta}<textarea id="mt-min-text" class="mt-min-text" rows="22" ${run ? '' : 'readonly'}>${esc(mn.text)}</textarea>
    <p class="small-note">Headings start with #, ## or ###; a line starting with “- ” is a bullet; **words** are bold.</p>
    <div class="form-actions no-print">${run ? '<button class="btn" type="button" data-mt="min-save">Save the draft</button>' : ''}${open}
      ${isChair ? '<button class="btn btn-primary" type="button" data-mt="min-approve">Approve the minutes (Chairman)</button>' : '<span class="small-note">The Chairman approves the minutes from his own sign-in.</span>'}</div></section>`;
  return `${head}${meta}<div class="form-actions no-print">${open}
    ${mn.status === 'approved' && run ? '<button class="btn" type="button" data-mt="min-back">Send back for changes</button><button class="btn btn-primary" type="button" data-mt="min-publish">Publish to members and email the Society (PDF)</button>' : ''}
    ${mn.status === 'published' && run ? `<button class="btn" type="button" data-mt="mail-voters">Email each voter their votes and the results</button><span class="small-note">${mailed.length ? `${mailed.length} emailed so far` : ''}</span>` : ''}</div></section>`;
}
async function minutesMake(btn) {
  const { F } = ctx.fb;
  const att = { present: attendance.length, online: attendance.filter((a) => a.mode === 'online').length, inPerson: attendance.filter((a) => a.mode === 'in person').length };
  const text = minutesDraft({ m: cur, items, att, rollCount: roll.length, society: ctx.societyName?.() || '' });
  await ctx.busy(btn, async () => {
    await F.setDoc(ref(cur.id, 'minutes', 'final'), { status: 'draft', text, draftedBy: ctx.uid(), draftedByName: ctx.me()?.name || '', draftedAt: F.serverTimestamp(), updatedAt: F.serverTimestamp() });
    await auditNow(ctx.fb, { action: 'meeting.minutes', refNo: cur.id, detail: `“${cur.title}”: minutes drafted` });
    await openMeeting(cur.id);
  });
}
async function minutesSave(btn) {
  const { F } = ctx.fb, text = $('#mt-min-text').value;
  if (text.length > 60000) return alert('The minutes are too long (60,000 characters at most).');
  await ctx.busy(btn, async () => {
    await F.updateDoc(ref(cur.id, 'minutes', 'final'), { status: 'draft', text, updatedBy: ctx.uid(), updatedByName: ctx.me()?.name || '', updatedAt: F.serverTimestamp() });
    await auditNow(ctx.fb, { action: 'meeting.minutes', refNo: cur.id, detail: `“${cur.title}”: minutes draft saved` });
    await openMeeting(cur.id);
    $('#mt-msg').textContent = 'Draft saved.';
  });
}
async function minutesApprove(btn) {
  const { F } = ctx.fb, text = $('#mt-min-text').value;
  if (text !== minutes.text) return alert('Save the draft first, then approve.');
  if (/_{6,}/.test(text) && !confirm('The minutes still have blanks (______). Approve anyway?')) return;
  const why = await ctx.askApproval({ title: `Approve the minutes of “${cur.title}”`, facts: [['Meeting', `${kindName(cur)}, ${ddmmyyyy(cur.date)}`], ['Drafted by', minutes.draftedByName || '']],
    action: 'Approve', note: 'After approval the text can’t be changed unless it is sent back. Then it can be published to the members.' });
  if (!why) return;
  await ctx.busy(btn, async () => {
    await F.updateDoc(ref(cur.id, 'minutes', 'final'), { status: 'approved', approval: { by: ctx.uid(), name: ctx.me()?.name || '', role: ctx.me()?.role || '', reason: why, at: F.serverTimestamp() } });
    await auditNow(ctx.fb, { action: 'meeting.minutes', refNo: cur.id, reason: why, detail: `“${cur.title}”: minutes approved by the Chairman` });
    await openMeeting(cur.id);
  });
}
async function minutesBack(btn) {
  const { F } = ctx.fb;
  const why = await ctx.askApproval({ title: 'Send the minutes back for changes', facts: [['Meeting', cur.title]], action: 'Send back', note: 'They will need the Chairman’s approval again.' });
  if (!why) return;
  await ctx.busy(btn, async () => {
    await F.updateDoc(ref(cur.id, 'minutes', 'final'), { status: 'draft', approval: null, sentBack: { by: ctx.uid(), name: ctx.me()?.name || '', reason: why, at: F.serverTimestamp() } });
    await auditNow(ctx.fb, { action: 'meeting.minutes', refNo: cur.id, reason: why, detail: `“${cur.title}”: minutes sent back for changes` });
    await openMeeting(cur.id);
  });
}
async function minutesPublish(btn) {
  const { F } = ctx.fb;
  const why = await ctx.askApproval({ title: `Publish the minutes of “${cur.title}” to the members`, facts: [['Approved by', minutes.approval?.name || '']],
    action: 'Publish', note: 'Members see them on their page. A PDF is saved in the Society’s Google Drive (Meetings) and emailed to the Society’s address.' });
  if (!why) return;
  await ctx.busy(btn, async () => {
    let r = {}, note = '';
    try {
      await loadDriveCfg(ctx.fb);
      if (driveReady()) r = await driveCall(ctx.fb, 'meetingMinutes', { meetingId: cur.id }); else note = 'The Society’s Google Drive isn’t connected: no PDF or email.';
    } catch (err) { note = `No PDF or email: ${ctx.errorText(err)}`; }
    await F.updateDoc(ref(cur.id, 'minutes', 'final'), { status: 'published', publishedAt: F.serverTimestamp(), publishedBy: ctx.uid(), publishedByName: ctx.me()?.name || '',
      pdf: r.pdf || null, emailedTo: r.sentTo || '', publishNote: note });
    await auditNow(ctx.fb, { action: 'meeting.minutes', refNo: cur.id, reason: why, detail: `“${cur.title}”: minutes published${r.sentTo ? `; PDF emailed to ${r.sentTo}` : ''}${note ? `; ${note}` : ''}` });
    await openMeeting(cur.id);
    $('#mt-msg').textContent = note || 'Published. The PDF is in the Society’s Drive and was emailed to the Society.';
  });
}

/* ---------- 4.14.0: email each voter their votes and the results ---------- */
async function mailVoters(btn) {
  const { F } = ctx.fb;
  const todo = roll.filter((r) => r.email && votes.some((v) => v.key === r.key) && !mailed.includes(r.key));
  if (!todo.length) return alert('Every voter with an email address has been emailed.');
  if (!confirm(`Email ${todo.length} voter(s) their own votes, receipt codes and the results? (Google allows the Society’s Gmail about 100 emails a day; the rest can be sent the next day with this button.)`)) return;
  await ctx.busy(btn, async () => {
    await loadDriveCfg(ctx.fb);
    if (!driveReady()) { $('#mt-msg').textContent = 'Connect the Society’s Google Drive first (Expenses → Set-up).'; return; }
    const r = await driveCall(ctx.fb, 'meetingVoterMail', { meetingId: cur.id, skip: mailed });
    for (let i = 0; i < (r.sent || []).length; i += 400) {
      const batch = F.writeBatch(ctx.fb.db);
      for (const k of r.sent.slice(i, i + 400)) batch.set(ref(cur.id, 'mail', k), { sentAt: F.serverTimestamp(), by: ctx.uid() });
      await batch.commit();
    }
    await auditNow(ctx.fb, { action: 'meeting.minutes', refNo: cur.id, count: (r.sent || []).length, detail: `“${cur.title}”: ${(r.sent || []).length} voters emailed their votes${r.left ? `; ${r.left} left (daily limit)` : ''}` });
    await openMeeting(cur.id);
    $('#mt-msg').textContent = `${(r.sent || []).length} emailed.${r.left ? ` ${r.left} left: Google’s daily limit was reached; press the button again tomorrow.` : ''}`;
  });
}

/* ---------- records ---------- */
function attendanceCsv() {
  const byKey = Object.fromEntries(attendance.map((a) => [a.key, a]));
  return csv([[`${cur.title} (${kindName(cur)}), ${ddmmyyyy(cur.date)}: attendance`], ['Unit(s)', 'Member', 'Email', 'As', 'Defaulter', 'May vote', 'Present', 'Time'],
    ...roll.map((r) => { const a = byKey[r.key]; return [r.unitLabels, r.name, r.email, relLabel(r.relation), r.defaulter ? 'Yes' : '', r.eligible ? 'Yes' : 'No', a ? a.mode : 'Absent', a ? when(a.at) : '']; })]);
}
function votesCsv() {
  const rows = [];
  for (const it of items) for (const v of votes.filter((x) => x.itemId === it.id).sort((a, b) => (a.at?.seconds || 0) - (b.at?.seconds || 0))) {
    const r = roll.find((x) => x.key === v.key) || {};
    rows.push([it.no, it.title, r.unitLabels || '', r.name || '', v.choice, v.mode, when(v.at), v.receipt]);
  }
  const res = items.filter((i) => i.result).map((i) => [i.no, i.title, '', 'RESULT', i.result.text, '', when(i.closedAt), '']);
  return csv([[`${cur.title} (${kindName(cur)}), ${ddmmyyyy(cur.date)}: votes register`], ['Item', 'Title', 'Unit(s)', 'Member', 'Vote', 'How', 'Time', 'Receipt'], ...rows, [], ...res]);
}
function download(name, text) { ctx.saveBlob(new Blob(['\ufeff' + text], { type: 'text/csv' }), name).catch(fail); }
