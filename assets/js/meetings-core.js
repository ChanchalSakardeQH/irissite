// 4.13.0: General Body meetings with online (and hybrid) voting. Pure logic, no database: the voter roll, quorum,
// counting and outcomes. Used by the committee's Meetings tab, the members' page and the checks.
//
// The law this follows (Maharashtra Co-operative Societies Act, 1960, Chapter XIII-B, and the MCS (Amendment)
// Rules, 2026, Chapter XI-B):
// - One member, one vote: a member owning two units still has one vote. For joint members, the one whose name
//   stands first in the share certificate votes; an associate member votes only with the member's prior written
//   consent; provisional members do not vote.
// - Members may attend and vote at a general body meeting by video conferencing (Rule 106C-13(3)); those present
//   by video conferencing count among the members present.
// - Quorum: two-thirds of the members or 20, whichever is less.
// - A resolution passes with 51% of the members present (including those on video conferencing).
// - Whether defaulters vote is set per meeting by the committee, as the Society's registered bye-laws say.

export const MEETING_KINDS = { AGM: 'Annual General Body Meeting', SGM: 'Special General Body Meeting' };
export const STATUS = { draft: 'Draft', notified: 'Notice given', open: 'In session', closed: 'Closed' };
export const RESOLUTION_OPTIONS = ['For', 'Against', 'Abstain'];

/** The majority rules an item can use. */
export const MAJORITY = {
  present51: '51% of the members present (Rule 106C-13)',
  votesCast: 'More votes For than Against (votes cast)',
  plurality: 'The option with the most votes'
};

/** Quorum: two-thirds of the members on the roll, or 20, whichever is less. */
export function quorumNeed(members) {
  return Math.min(Math.ceil((2 * members) / 3), 20);
}

/** Roll key of a voter: their portal login (uid), or u-<unitId> for a member with no login (in person only). */
export const rollKeyForUnit = (unitId) => `u-${unitId}`;

/**
 * Suggested voter roll: one entry per membership.
 * users: approved portal registrations [{ uid, name, unit, moreUnits, relation, email }]
 * units: [{ id, unit, name, active }]
 * defaulters: Set of unit ids that are defaulters on the meeting date
 * choice: { [unitId]: uid | '' } the committee's pick of the voter for a unit (overrides the suggestion)
 * opts: { defaultersVote, everyLogin (practice: every approved login votes) }
 * Returns [{ key, uid, name, email, units: [unitId], unitLabels, relation, defaulter, eligible, inPersonOnly }].
 */
export function buildRoll({ users, units, defaulters = new Set(), choice = {}, opts = {} }) {
  const live = units.filter((u) => u.active !== false);
  const label = (id) => live.find((u) => u.id === id)?.unit || id;
  const unitsOf = (p) => [...new Set([p.unit, ...(p.moreUnits || [])].filter(Boolean))];
  const byKey = new Map();
  const add = (key, base, unitId) => {
    const e = byKey.get(key) || { key, uid: base.uid || '', name: base.name || '', email: base.email || '', relation: base.relation || '', units: [], inPersonOnly: !base.uid };
    if (!e.units.includes(unitId)) e.units.push(unitId);
    byKey.set(key, e);
  };
  if (opts.everyLogin) {
    // Practice meetings: every approved login can try voting.
    for (const p of users) for (const id of unitsOf(p)) if (live.some((u) => u.id === id)) add(p.uid, p, id);
  } else {
    for (const u of live) {
      const cands = users.filter((p) => unitsOf(p).includes(u.id));
      let pick;
      if (u.id in choice) pick = choice[u.id] ? cands.find((p) => p.uid === choice[u.id]) : null;
      else pick = cands.find((p) => p.relation === 'owner') || cands.find((p) => p.relation === 'jointOwner') || null;
      if (pick) add(pick.uid, pick, u.id);
      else add(rollKeyForUnit(u.id), { name: u.name || '', relation: 'owner' }, u.id);
    }
  }
  return [...byKey.values()].map((e) => {
    const defaulter = e.units.some((id) => defaulters.has(id));
    return { ...e, unitLabels: e.units.map(label).join(' + '), defaulter, eligible: !defaulter || Boolean(opts.defaultersVote) };
  }).sort((a, b) => a.unitLabels.localeCompare(b.unitLabels, 'en', { numeric: true }));
}

/** Counts of a closed or open item: { counts: {option: n}, cast }. Votes: [{ choice }]. */
export function tally(item, votes) {
  const counts = Object.fromEntries((item.options || RESOLUTION_OPTIONS).map((o) => [o, 0]));
  for (const v of votes) if (v.choice in counts) counts[v.choice]++;
  return { counts, cast: votes.length };
}

/**
 * Outcome of an item.
 * present: members present (online + in person) when voting closed.
 * Returns { passed (resolutions), winner (choices), text, need }.
 */
export function outcome(item, counts, present) {
  const rule = item.majority || (item.type === 'choice' ? 'plurality' : 'present51');
  if (item.type === 'choice') {
    const list = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const top = list[0] || ['', 0], tie = list.length > 1 && list[1][1] === top[1] && top[1] > 0;
    if (!top[1]) return { winner: '', text: 'No votes', need: 0 };
    if (tie) return { winner: '', text: `Tie: ${list.filter((x) => x[1] === top[1]).map((x) => x[0]).join(' and ')} (${top[1]} each)`, need: 0 };
    if (rule === 'present51') {
      const need = Math.ceil((51 * present) / 100);
      return top[1] >= need ? { winner: top[0], text: `${top[0]} (${top[1]} of ${present} present; needed ${need})`, need }
        : { winner: '', text: `No option reached 51% of the members present (needed ${need}; ${top[0]} had ${top[1]})`, need };
    }
    return { winner: top[0], text: `${top[0]} (${top[1]} votes)`, need: 0 };
  }
  const yes = counts.For || 0, no = counts.Against || 0;
  if (rule === 'votesCast') {
    return { passed: yes > no, text: yes > no ? `Passed: ${yes} For, ${no} Against` : `Not passed: ${yes} For, ${no} Against`, need: no + 1 };
  }
  const need = Math.ceil((51 * present) / 100);
  return { passed: present > 0 && yes >= need, need,
    text: present > 0 && yes >= need ? `Passed: ${yes} For of ${present} members present (51% = ${need})` : `Not passed: ${yes} For of ${present} members present (51% = ${need} needed)` };
}

/** A short receipt code for a vote, so a member can find their vote in the published count without their name. */
export function newReceipt() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(10);
  globalThis.crypto.getRandomValues(bytes);
  const s = [...bytes].map((b) => abc[b % abc.length]).join('');
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}

/** The votes of an item as published after it closes: receipt codes and choices, sorted, no names. */
export function publishedReceipts(votes) {
  return votes.map((v) => ({ r: v.receipt, c: v.choice })).sort((a, b) => a.r.localeCompare(b.r));
}

/** CSV helper. */
export function csv(rows) {
  return rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

/* ---------- 4.14.0: ties, the chairman's casting vote, the voting time, the minutes ---------- */

/** Equal votes: a resolution with as many For as Against (some votes cast), or a choice whose top options are level. */
export function isTie(item, counts) {
  if (item.type === 'choice') {
    const v = Object.values(counts).sort((a, b) => b - a);
    return v.length > 1 && v[0] > 0 && v[0] === v[1];
  }
  return (counts.For || 0) > 0 && (counts.For || 0) === (counts.Against || 0);
}

/** The outcome with the chairman's casting vote added (one more vote for that choice). */
export function outcomeWithCasting(item, counts, present, choice) {
  const c = { ...counts, [choice]: (counts[choice] || 0) + 1 };
  const o = outcome(item, c, present);
  return { ...o, counts: c, text: `${o.text} (with the Chairman’s casting vote: ${choice})` };
}

/** When voting on an item closes by the clock (ms), or 0 when it has no time limit. */
export function voteEndsAt(item) {
  const t = item.openedAt?.toDate ? item.openedAt.toDate().getTime() : 0;
  return t && Number(item.durationSec) > 0 ? t + Number(item.durationSec) * 1000 : 0;
}
export function mmss(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const dmy = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(String(iso || '')) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : String(iso || ''));

/**
 * First draft of the minutes, from the meeting's own record. The Secretary edits it; the Chairman approves it.
 * Light markup: '# ' and '## ' headings, '### ' item headings, '- ' bullets, blank lines between paragraphs, **bold**.
 * m: the meeting; items: its items (with results); att: { present, online, inPerson }; roll: { count }; society: name.
 */
export function minutesDraft({ m, items, att, rollCount, society }) {
  const kind = MEETING_KINDS[m.kind] || m.kind;
  const need = m.quorum || quorumNeed(rollCount);
  const L = [];
  if (m.test) L.push('**PRACTICE MEETING: nothing decided here counts.**', '');
  L.push(`# Minutes of the ${kind}`, '', `**${society}**`, '');
  L.push(`The ${kind} of the Society was held on ${dmy(m.date)}${m.time ? ` at ${m.time}` : ''}${m.venue ? ` at ${m.venue}` : ''}, and by video conferencing, as allowed by Rule 106C-13(3) of the Maharashtra Co-operative Societies (Amendment) Rules, 2026.${m.noticeRef ? ` Notice: ${m.noticeRef}.` : ''}`, '');
  L.push('The meeting was chaired by ____________________.', '');
  L.push('## Attendance and quorum', '');
  L.push(`- Members on the voter roll: ${rollCount}.`);
  L.push(`- Members present: ${att.present} (${att.online} by video conferencing, ${att.inPerson} in person). The attendance register, with the time each member joined, is kept with the Society’s records.`);
  L.push(`- Quorum required: ${need}. ${att.present >= need ? 'The quorum was present.' : 'The quorum was NOT present.'}`);
  L.push(`- Defaulters ${m.defaultersVote ? 'could vote' : 'could not vote'} at this meeting.`, '');
  L.push('## Business transacted', '');
  const ordered = items.slice().sort((a, b) => (a.no || 0) - (b.no || 0) || (a.round || 1) - (b.round || 1));
  for (const it of ordered) {
    const r = it.result;
    L.push(`### Item ${it.no}${it.round > 1 ? ` (re-vote ${it.round - 1})` : ''}: ${it.title}`, '');
    if (it.text) L.push(it.text, '');
    if (it.proposer || it.seconder) L.push(`Proposed by ${it.proposer || '____'}${it.seconder ? `, seconded by ${it.seconder}` : ''}.`, '');
    if (!r) { L.push('Not put to the vote.', ''); continue; }
    const counts = Object.entries(r.counts || {}).map(([o, n]) => `${o} ${n}`).join(', ');
    L.push(`Voting: ${counts} (votes cast ${r.cast}: ${r.online || 0} online, ${r.inPerson || 0} in person; members present ${r.present}).`, '');
    if (r.casting) L.push(`The votes being equal, the Chairman gave a casting vote: ${r.casting.choice}.`, '');
    if (it.type === 'choice') L.push(r.winner ? `**Resolved that ${r.winner} be chosen.** ${r.text}.` : `**No option was chosen.** ${r.text}.`, '');
    else L.push(r.passed ? `**${resolvedLine(it.title)}** The resolution was passed: ${r.text.replace(/^Passed: /, '')}.` : `**The resolution was not passed.** ${r.text.replace(/^Not passed: /, '')}.`, '');
    if (r.tie && !r.casting) L.push('The votes were equal.', '');
  }
  L.push('## Close', '');
  L.push(`The meeting ended at ________.${m.recording ? ` The recording of the meeting: ${m.recording}` : ' The recording of the meeting is kept with the Society’s records.'}`, '');
  L.push('Secretary: ____________________          Chairman: ____________________');
  return L.join('\n');
}
/** "To adopt the accounts" → "Resolved to adopt the accounts."; any other title → "Resolved: <title>." */
const resolvedLine = (t) => { const x = String(t).trim().replace(/\.$/, ''); return /^to\s/i.test(x) ? `Resolved ${x.charAt(0).toLowerCase()}${x.slice(1)}.` : `Resolved: ${x}.`; };

/** The light markup of the minutes → safe HTML (everything escaped first). */
export function minutesHTML(text) {
  const e = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const inline = (s) => e(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const out = [];
  let list = false;
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trimEnd();
    if (/^- /.test(line)) { if (!list) { out.push('<ul>'); list = true; } out.push(`<li>${inline(line.slice(2))}</li>`); continue; }
    if (list) { out.push('</ul>'); list = false; }
    if (!line.trim()) continue;
    const h = line.match(/^(#{1,3}) (.*)$/);
    if (h) out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
    else out.push(`<p>${inline(line)}</p>`);
  }
  if (list) out.push('</ul>');
  return out.join('\n');
}
