// 4.13.0: General Body meetings on the member's page. A member on the voter roll sees the notice and agenda, joins
// the video call, marks themselves present while the session is open, and votes once on each item while the chair
// keeps voting open. Each vote gets a receipt code; after the count, the receipts and choices are published (no
// names), so every member can check that their vote was counted as cast. Practice meetings look and work the same,
// marked PRACTICE, and count for nothing.
import { memberAudit } from './audit.js';
import { esc } from './data.js';
import { ddmmyyyy } from './billing-core.js';
import { MEETING_KINDS, STATUS, newReceipt, quorumNeed, voteEndsAt, mmss } from './meetings-core.js';

// 4.14.0: the time left to vote on the open item, ticking once a second
setInterval(() => {
  for (const el of document.querySelectorAll('[data-mm-countdown]')) {
    const left = Number(el.dataset.mmCountdown) - Date.now();
    el.textContent = left > 0 ? `Time left to vote: ${mmss(left)}` : 'Voting time is over';
    el.classList.toggle('mm-timeup', left <= 0);
  }
}, 1000);

const $ = (s, r = document) => r.querySelector(s);
let ctx = null, list = [], state = {}, unsub = [];
const timeOf = (ts) => (ts?.toDate ? ts.toDate().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '');
const atTime = (ts) => (timeOf(ts) ? ` at ${timeOf(ts)}` : '');

/** ctx: { fb, user, box (element) } */
export async function loadMemberMeetings(c) {
  ctx = c;
  unsub.forEach((u) => u()); unsub = [];
  const { F, db } = ctx.fb;
  const snap = await F.getDocs(F.query(F.collection(db, 'meetings'), F.where('status', 'in', ['notified', 'open', 'closed']))).catch(() => ({ docs: [] }));
  const cutoff = new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10);
  list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((m) => m.status !== 'closed' || m.date >= cutoff)
    .sort((a, b) => (a.status === 'open' ? -1 : 0) - (b.status === 'open' ? -1 : 0) || String(b.date).localeCompare(String(a.date)));
  state = {};
  await Promise.all(list.map((m) => loadOne(m)));
  render();
  for (const m of list) if (m.status !== 'closed') watch(m);
  if (!ctx.wired) {
    ctx.box.addEventListener('click', onClick);
    ctx.wired = true;
  }
}

async function loadOne(m) {
  const { F, db } = ctx.fb, uid = ctx.user.uid;
  const [rl, at, it, vt, mn] = await Promise.all([
    F.getDoc(F.doc(db, 'meetings', m.id, 'roll', uid)).catch(() => null),
    F.getDoc(F.doc(db, 'meetings', m.id, 'attendance', uid)).catch(() => null),
    F.getDocs(F.collection(db, 'meetings', m.id, 'items')).catch(() => ({ docs: [] })),
    F.getDocs(F.query(F.collection(db, 'meetings', m.id, 'votes'), F.where('uid', '==', uid))).catch(() => ({ docs: [] })),
    m.status === 'closed' ? F.getDoc(F.doc(db, 'meetings', m.id, 'minutes', 'final')).catch(() => null) : null
  ]);
  state[m.id] = { m, roll: rl?.exists() ? rl.data() : null, present: at?.exists() ? at.data() : null,
    items: it.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.no || 0) - (b.no || 0)),
    votes: Object.fromEntries(vt.docs.map((d) => [d.data().itemId, d.data()])),
    minutes: mn?.exists?.() && mn.data().status === 'published' };
}
/** Live while the meeting is on: the chair opening and closing items, the session opening and closing. */
function watch(m) {
  const { F, db } = ctx.fb;
  unsub.push(F.onSnapshot(F.doc(db, 'meetings', m.id), (s) => { if (!s.exists?.()) return; const was = state[m.id]?.m?.status; state[m.id].m = { id: m.id, ...s.data() }; if (was !== state[m.id].m.status) loadOne(state[m.id].m).then(render); else render(); }));
  unsub.push(F.onSnapshot(F.collection(db, 'meetings', m.id, 'items'), (snap) => {
    if (!snap.docs) return;
    state[m.id].items = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.no || 0) - (b.no || 0));
    render();
  }));
}

function render() {
  const box = ctx.box;
  if (!list.length) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  const real = list.filter((m) => !m.test), test = list.filter((m) => m.test);
  box.innerHTML = `<h3>General body meetings</h3>${real.map((m) => card(state[m.id])).join('') || '<p class="muted small-note">No meetings announced.</p>'}
    ${test.length ? `<h3 class="mt-sm">Practice voting</h3><p class="small-note">Try the online voting here before the real meeting. Nothing decided in a practice counts.</p>${test.map((m) => card(state[m.id])).join('')}` : ''}`;
}

function card(st) {
  const { m, roll, present, items, votes, minutes } = st;
  const open = m.status === 'open';
  const may = roll?.eligible === true;
  const rollLine = !roll ? '<p class="small-note muted">You are not on the voter roll of this meeting (one vote per membership; ask the committee if you think you should be).</p>'
    : `<p class="small-note">You are on the voter roll for <strong>${esc(roll.unitLabels)}</strong>${may ? '' : roll.defaulter ? ' as a defaulter: you may attend but not vote at this meeting' : ' but do not vote at this meeting (ask the committee)'}.</p>`;
  const join = m.vcLink ? `<a class="btn ${open ? 'btn-primary' : ''}" href="${esc(m.vcLink)}" target="_blank" rel="noopener">Join the video call</a>` : '';
  const presentBtn = open && roll && !present ? `<button class="btn btn-primary" type="button" data-mm="present" data-id="${esc(m.id)}">I am present (online)</button>` : '';
  const presentLine = present ? `<p class="mm-ok">✓ You are marked present (${esc(present.mode === 'online' ? 'online' : 'in person')})${atTime(present.at)}.</p>` : '';
  const quorum = m.quorum || quorumNeed(m.rollCount || 0);
  return `<article class="mm-card ${m.test ? 'mm-test' : ''} mm-${esc(m.status)}">
    ${m.test ? '<p class="mm-banner">PRACTICE MEETING — nothing decided here counts</p>' : ''}
    <h4>${esc(m.title)} <span class="mm-st">${esc(STATUS[m.status])}</span></h4>
    <p class="small-note">${esc(MEETING_KINDS[m.kind] || '')} · ${ddmmyyyy(m.date)} ${esc(m.time || '')}${m.venue ? ` · ${esc(m.venue)}` : ''}${m.noticeRef ? ` · notice ${esc(m.noticeRef)}` : ''}
      · voter roll ${m.rollCount || 0}, quorum ${quorum}${m.status !== 'notified' ? ` · present ${m.present || 0}` : ''}</p>
    ${rollLine}${presentLine}
    ${m.status !== 'closed' ? `<div class="form-actions">${presentBtn}${join}</div>` : ''}
    ${m.status === 'notified' ? '<p class="small-note">On the day: open this page, press <strong>I am present</strong> once the session opens, join the video call, and vote on each item when the chair opens the voting.</p>' : ''}
    <ol class="mm-items">${items.map((it) => itemHTML(m, it, votes[it.id], may && Boolean(present))).join('')}</ol>
    ${minutes ? `<p><a class="btn" href="print.html?minutes=${esc(m.id)}" target="_blank" rel="noopener">Read the minutes</a></p>` : ''}
    <p class="form-msg" role="status" id="mm-msg-${esc(m.id)}"></p></article>`;
}

function itemHTML(m, it, mine, canVote) {
  const r = it.result;
  let body = '';
  if (it.status === 'open') {
    const ends = voteEndsAt(it);
    if (ends) body += `<p class="mm-countdown" data-mm-countdown="${ends}">Time left to vote: ${mmss(ends - Date.now())}</p>`;
    if (mine) body += `<p class="mm-ok">✓ Your vote: <strong>${esc(mine.choice)}</strong>${atTime(mine.at)}. Receipt <code>${esc(mine.receipt)}</code> (keep it to check the count).</p>`;
    else if (canVote) body += `<p class="mm-vopen">Voting is open.</p><div class="mm-choices">${it.options.map((o) => `<button class="btn" type="button" data-mm="vote" data-id="${esc(m.id)}" data-item="${esc(it.id)}" data-choice="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
    else body += '<p class="mm-vopen">Voting is open. <span class="muted">Mark yourself present to vote (if you are on the roll and may vote).</span></p>';
  } else if (it.status === 'closed' && r) {
    const found = mine ? (r.receipts || []).find((x) => x.r === mine.receipt) : null;
    body = `<p class="mm-res ${r.passed === false || (it.type === 'choice' && !r.winner) ? 'no' : 'yes'}"><strong>${esc(r.text)}</strong> <span class="small-note">(${Object.entries(r.counts || {}).map(([o, n]) => `${esc(o)} ${n}`).join(', ')}; ${r.present} present)</span></p>
      ${mine ? `<p class="small-note">${found && found.c === mine.choice ? `✓ Your vote (<code>${esc(mine.receipt)}</code>: ${esc(mine.choice)}) is in the count.` : `<strong>Your vote (<code>${esc(mine.receipt)}</code>) is not in the published count as ${esc(mine.choice)}. Tell the committee at once.</strong>`}</p>` : ''}
      <details class="small-note"><summary>All ${(r.receipts || []).length} votes counted (receipt codes, no names)</summary><p class="mm-receipts">${(r.receipts || []).map((x) => `<code>${esc(x.r)}</code> ${esc(x.c)}`).join(' · ')}</p></details>`;
  } else if (it.status === 'closed') {
    body = '<p class="small-note">Voting closed; the count follows.</p>';
  }
  return `<li class="mm-item mm-${esc(it.status)}"><strong>${esc(it.title)}</strong>${it.round > 1 ? ' <span class="mm-st">re-vote</span>' : ''}${it.text ? `<p class="small-note">${esc(it.text).replace(/\n/g, '<br>')}</p>` : ''}
    ${it.type === 'choice' ? `<p class="small-note">Options: ${it.options.map(esc).join(' · ')}</p>` : ''}${body}</li>`;
}

async function onClick(e) {
  const b = e.target.closest('[data-mm]');
  if (!b) return;
  const { F, db } = ctx.fb, uid = ctx.user.uid, id = b.dataset.id, st = state[id], msg = $(`#mm-msg-${id}`);
  b.disabled = true;
  try {
    if (b.dataset.mm === 'present') {
      await F.setDoc(F.doc(db, 'meetings', id, 'attendance', uid), { mode: 'online', at: F.serverTimestamp(), uid, device: navigator.userAgent.slice(0, 160) });
      memberAudit(ctx.fb, ctx.who?.() || {}, { action: 'member.present', refNo: `${st.m.test ? 'PRACTICE ' : ''}${st.m.title || st.m.kind}`, refs: { meeting: id } });
      await loadOne(st.m); render();
      return;
    }
    if (b.dataset.mm === 'vote') {
      const it = st.items.find((x) => x.id === b.dataset.item), choice = b.dataset.choice;
      if (!confirm(`${st.m.test ? 'PRACTICE: ' : ''}Your vote on “${it.title}”: ${choice}\n\nA vote can't be changed once given. Give this vote?`)) { b.disabled = false; return; }
      await F.setDoc(F.doc(db, 'meetings', id, 'votes', `${it.id}_${uid}`), { itemId: it.id, key: uid, uid, choice, at: F.serverTimestamp(), receipt: newReceipt(), mode: 'online' });
      // the choice itself is not written to the trail: the vote stays secret
      memberAudit(ctx.fb, ctx.who?.() || {}, { action: 'member.vote', refNo: `${st.m.test ? 'PRACTICE ' : ''}${st.m.title || st.m.kind}`, refs: { meeting: id }, detail: `Item ${it.no}: ${it.title}` });
      await loadOne(st.m); render();
    }
  } catch (err) {
    b.disabled = false;
    if (msg) msg.textContent = /permission/i.test(err.message || '') ? 'Not accepted: voting on this item may have closed, or you are not on the roll. Refresh the page; ask the committee if this is wrong.' : (err.message || String(err));
  }
}
