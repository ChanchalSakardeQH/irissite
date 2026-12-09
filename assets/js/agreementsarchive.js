// 3.40: signed agreements — each person can see and print what they signed; the committee keeps a permanent,
// downloadable archive of every acceptance (members, tenants, staff, committee), also of people whose access was later
// suspended or removed. Acceptances are never changed or deleted (database rules); the text of every version is kept.

import { esc } from './data.js';
import { agreementHTML as memberAgreementHTML, SOCIETY } from './memberagreement.js';
import { PERMS, COMMITTEE_ONLY } from './staff.js';
import { makeZip } from './zip.js';

export const KINDS = { member: 'Member agreement', tenant: 'Tenant agreement', staff: 'Staff agreement', committee: 'Committee undertaking' };
const COLL = { member: 'memberAgreements', tenant: 'memberAgreements', staff: 'staffAgreements', committee: 'committeeUndertakings' };

export const msOf = (t) => (t?.toMillis ? t.toMillis() : t?.seconds ? t.seconds * 1000 : typeof t === 'string' ? Date.parse(t) || 0 : 0);
export const istText = (t) => {
  const m = msOf(t);
  return m ? new Date(m).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) + ' IST' : '';
};
const isoIST = (t) => { const m = msOf(t); return m ? new Date(m + 5.5 * 3600000).toISOString().replace('Z', '+05:30') : ''; };

/* ---------- reading ---------- */

async function getText(fb, kind, rec, cache = {}) {
  const { F, db } = fb;
  if (kind === 'committee') return rec;                                          // the undertaking keeps its own text
  if (kind === 'staff' && Array.isArray(rec.common)) return rec;                  // 3.40: the text is kept with the acceptance
  const key = `${kind === 'staff' ? 'staffAgreementVersions' : 'memberAgreementVersions'}/${rec.version}`;
  if (!(key in cache)) {
    const s = await F.getDoc(F.doc(db, ...key.split('/'))).catch(() => null);
    cache[key] = s?.exists() ? s.data() : null;
    if (!cache[key] && kind === 'staff') {                                         // older acceptances: the current text, if the same version
      const cur = await F.getDoc(F.doc(db, 'settings', 'staffAgreement')).catch(() => null);
      cache[key] = cur?.exists() && Number(cur.data().version) === Number(rec.version) ? cur.data() : null;
    }
  }
  return cache[key];
}
const kindOf = (coll, rec, text) => (coll === 'memberAgreements' ? (text?.audience === 'tenant' ? 'tenant' : 'member') : coll === 'staffAgreements' ? 'staff' : 'committee');

/** What one person has signed (newest first): their member / tenant agreements, and as staff or committee their own. */
export async function loadMyAgreements(fb, uid, { team = false, committee = false } = {}) {
  const { F, db } = fb, cache = {}, out = [];
  const pull = async (coll) => {
    const snap = await F.getDocs(F.query(F.collection(db, coll), F.where('uid', '==', uid))).catch(() => null);
    for (const d of snap?.docs || []) {
      const rec = { id: d.id, ...d.data() };
      const pre = coll === 'memberAgreements' ? 'member' : coll === 'staffAgreements' ? 'staff' : 'committee';
      const text = await getText(fb, pre, rec, cache);
      out.push({ kind: kindOf(coll, rec, text), id: d.id, rec, text });
    }
  };
  await pull('memberAgreements');
  if (team) await pull('staffAgreements');
  if (committee) await pull('committeeUndertakings');
  return out.sort((a, b) => msOf(b.rec.acceptedAt) - msOf(a.rec.acceptedAt));
}

/** One signed agreement, for viewing or printing (print.html?agreement=kind/id). */
export async function loadAgreement(fb, kind, id) {
  const { F, db } = fb;
  const s = await F.getDoc(F.doc(db, COLL[kind] || 'memberAgreements', id));
  if (!s.exists()) return null;
  const rec = { id, ...s.data() };
  const text = await getText(fb, kind === 'tenant' ? 'member' : kind, rec);
  return { kind: kindOf(COLL[kind], rec, text), id, rec, text };
}

/** Every acceptance and every version text (committee). */
export async function loadArchive(fb) {
  const { F, db } = fb, cache = {}, all = [];
  for (const coll of ['memberAgreements', 'staffAgreements', 'committeeUndertakings']) {
    const snap = await F.getDocs(F.collection(db, coll));
    for (const d of snap.docs) {
      const rec = { id: d.id, ...d.data() };
      const pre = coll === 'memberAgreements' ? 'member' : coll === 'staffAgreements' ? 'staff' : 'committee';
      const text = await getText(fb, pre, rec, cache);
      all.push({ kind: kindOf(coll, rec, text), id: d.id, rec, text });
    }
  }
  const versions = {};
  for (const coll of ['memberAgreementVersions', 'staffAgreementVersions']) {
    const snap = await F.getDocs(F.collection(db, coll)).catch(() => null);
    versions[coll] = (snap?.docs || []).map((d) => ({ id: d.id, ...d.data() }));
  }
  const cur = await F.getDoc(F.doc(db, 'settings', 'staffAgreement')).catch(() => null);
  if (cur?.exists()) versions.currentStaffAgreement = cur.data();
  return { all: all.sort((a, b) => msOf(b.rec.acceptedAt) - msOf(a.rec.acceptedAt)), versions };
}

/** The account's state today: still active, or suspended / removed (the agreement stays either way). */
export function accountState(x, users, admins) {
  if (x.kind === 'member' || x.kind === 'tenant') {
    const u = users.get(x.rec.uid);
    if (!u) return 'Account removed';
    if (u.status && u.status !== 'approved') return u.status === 'rejected' ? 'Rejected / removed' : u.status === 'suspended' ? 'Suspended' : `Account ${u.status}`;
    if (u.unit && x.rec.unit && u.unit !== x.rec.unit) return `Now linked to ${u.unit.replace(/-/g, ' ')}`;
    return 'Active';
  }
  const a = admins.get(x.rec.uid);
  if (!a) return 'Access removed';
  if (a.active === false) return 'Suspended';
  if (a.validUntil && new Date(a.validUntil) <= new Date()) return 'Access ended';
  return 'Active';
}

/* ---------- showing ---------- */

const who = (x) => x.rec.signedName || x.rec.name || '';
export const unitOf = (x) => x.rec.unitLabel || (x.rec.unit || '').replace(/-/g, ' ');
export const roleOf = (x) => (x.kind === 'member' || x.kind === 'tenant' ? ({ owner: 'Owner', jointOwner: 'Joint owner', family: 'Family member', tenant: 'Tenant', caretaker: 'Caretaker' }[x.rec.relation] || x.rec.relation || '') : x.rec.role || '');
export const titleOf = (x) => x.text?.title || x.rec.title || KINDS[x.kind];

function staffText(t, rec) {
  const roleLines = Array.isArray(rec.roleLines) ? rec.roleLines : t.roles?.[rec.role] || [];
  const perms = rec.perms || {};
  return `<h1>${esc(t.title || rec.title || 'Staff agreement')}</h1>
    <p class="meta-line">${esc(SOCIETY.name)}, ${esc(SOCIETY.reg)}. Version ${esc(rec.version)}.</p>
    ${t.intro ? `<p>${esc(t.intro)}</p>` : ''}
    <h2>Staff member</h2><p><strong>${esc(rec.name || '')}</strong>, ${esc(rec.role || '')}<br>${esc(rec.email || '')}</p>
    <h2>Access given at the time of signing</h2>
    <table class="ag-perms"><tbody>${PERMS.map(([k, label]) => `<tr><td>${esc(label)}</td><td>${perms[k] === true ? 'Yes' : 'No'}</td></tr>`).join('')}
      ${COMMITTEE_ONLY.map((c) => `<tr><td>${esc(c)}</td><td>Committee only</td></tr>`).join('')}</tbody></table>
    ${roleLines.length ? `<h2>Responsibilities as ${esc(rec.role || '')}</h2><ol>${roleLines.map((l) => `<li>${esc(l)}</li>`).join('')}</ol>` : ''}
    <h2>Commitments</h2><ol>${(t.common || []).map((l) => `<li>${esc(l)}</li>`).join('')}</ol>
    ${t.closing ? `<p>${esc(t.closing)}</p>` : ''}`;
}
function undertakingText(u) {
  return `<h1>${esc(u.title || 'Committee undertaking')}</h1>
    <p class="meta-line">${esc(SOCIETY.name)}, ${esc(SOCIETY.reg)}. Version ${esc(u.version)}.</p>
    ${(Array.isArray(u.intro) ? u.intro : [u.intro]).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join('')}
    <h2>Committee member</h2><p><strong>${esc(u.name || '')}</strong>, ${esc(u.role || '')}${u.unitLabel ? `, ${esc(u.unitLabel)}` : ''}${u.tookOfficeOn ? `, in office from ${esc(u.tookOfficeOn)}` : ''}<br>${esc(u.email || '')}</p>
    ${(u.roleLines || []).length ? `<h2>Duties as ${esc(u.role || '')}</h2><ol>${u.roleLines.map((l) => `<li>${esc(l)}</li>`).join('')}</ol>` : ''}
    ${(u.common || []).length ? `<h2>Undertaking</h2><ol>${u.common.map((l) => `<li>${esc(l)}</li>`).join('')}</ol>` : ''}
    ${u.closing ? `<p>${esc(u.closing)}</p>` : ''}`;
}

/** The record of acceptance printed under the text. */
export function acceptanceHTML(x) {
  const r = x.rec;
  const rows = [
    ['Signed (typed name)', r.signedName], ['Name on the account', r.name], ['Email (Google sign-in)', r.email], ['Unit', unitOf(x)], ['As', roleOf(x)],
    ['Agreement', `${titleOf(x)}, version ${r.version}`], ['Accepted on', istText(r.acceptedAt)], ['Recorded by', 'the Society’s database, at the time of acceptance (server time)'],
    ['Device', r.device], ['Reference', `${COLL[x.kind]}/${x.id}`],
    ['PDF copy', r.pdf?.name ? `${r.pdf.name} (Society’s Google Drive)` : ''], ['Emailed', r.emailed ? `to ${r.emailedTo || r.email}${r.cc ? `, copy to ${r.cc}` : ''}` : r.emailNote || '']
  ].filter(([, v]) => v);
  return `<div class="ag-accept"><h2>Record of acceptance</h2>
    ${(r.confirmations || []).length ? `<p><strong>Declared by the signatory:</strong></p><ol>${r.confirmations.map((c) => `<li>${esc(c)}</li>`).join('')}</ol>` : ''}
    <table><tbody>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table></div>`;
}

/** The whole signed agreement: its text as accepted, then the record of acceptance. */
export function signedAgreementHTML(x) {
  if (!x.text) return `<h1>${esc(titleOf(x))}</h1><p class="meta-line">Version ${esc(x.rec.version)}. The full text of this version was not kept by the website at the time it was signed (before 3.40); the Society’s office holds the paper copy.</p>${acceptanceHTML(x)}`;
  const body = x.kind === 'committee' ? undertakingText(x.rec) : x.kind === 'staff' ? staffText(x.text, x.rec)
    : memberAgreementHTML({ ...x.text, version: x.rec.version }, { name: x.rec.name, unit: unitOf(x), relation: x.rec.relation, email: x.rec.email, mobile: x.rec.mobile });
  return body + acceptanceHTML(x);
}

const CSS = `body{font-family:Segoe UI,Arial,sans-serif;font-size:11pt;line-height:1.45;color:#111;max-width:190mm;margin:12mm auto;padding:0 6mm}
h1{font-size:17pt;margin:0 0 2mm}h2{font-size:12.5pt;margin:5mm 0 1.5mm}.meta-line{color:#555;font-size:9.5pt}.clause{margin:1.2mm 0}.clause-no{display:inline-block;min-width:9mm;font-weight:600}
table{border-collapse:collapse;width:100%;font-size:10pt}th,td{border:1px solid #bbb;padding:1.2mm 2mm;text-align:left;vertical-align:top}th{width:34%;background:#f3f3f3}
.ag-accept{border:2px solid #333;padding:2mm 4mm;margin-top:6mm;break-inside:avoid}.ag-head{font-size:9pt;color:#555;border-bottom:1px solid #ccc;padding-bottom:2mm;margin-bottom:4mm}`;

/** A file that opens on its own in any browser (for the zip). */
export function standaloneHTML(x, generated) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(titleOf(x))} – ${esc(who(x))}</title><style>${CSS}</style></head><body>
<p class="ag-head">${esc(SOCIETY.name)} · signed agreements archive · ${esc(KINDS[x.kind])} · ${esc(unitOf(x) || x.rec.role || '')} · copy made ${esc(generated)}</p>
${signedAgreementHTML(x)}</body></html>`;
}

/* ---------- the archive (.zip) ---------- */

const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const fileSafe = (s) => String(s || '').replace(/[\\/:*?"<>|#%]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70);
export function fileNameOf(x) {
  return `${x.kind === 'member' || x.kind === 'tenant' ? 'members-and-tenants' : x.kind === 'staff' ? 'staff' : 'committee'}/${fileSafe(`${unitOf(x) || x.rec.role || ''} ${KINDS[x.kind]} v${x.rec.version} - ${who(x)} - ${(isoIST(x.rec.acceptedAt) || '').slice(0, 10)} - ${x.id.slice(-6)}`)}.html`;
}

/**
 * The archive: index.csv and index.json (every acceptance with its details and the account's state today), each signed
 * agreement as a page that opens in any browser, the text of every version, and README.txt. Name carries the time.
 */
export function buildArchive(arch, { users, admins, by, now = new Date() }) {
  const stamp = new Date(now.getTime() + 5.5 * 3600000).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  const generated = istText({ seconds: now.getTime() / 1000 });
  const rows = arch.all.map((x) => ({
    kind: KINDS[x.kind], unit: unitOf(x), as: roleOf(x), signedName: x.rec.signedName || '', accountName: x.rec.name || '', email: x.rec.email || '',
    agreement: titleOf(x), version: x.rec.version, acceptedIST: istText(x.rec.acceptedAt), acceptedISO: isoIST(x.rec.acceptedAt), accountToday: accountState(x, users, admins),
    textKept: x.text ? 'yes' : 'no', declarations: (x.rec.confirmations || []).length, pdf: x.rec.pdf?.name || '', emailed: x.rec.emailed ? 'yes' : x.rec.emailNote ? `no: ${x.rec.emailNote}` : '',
    device: x.rec.device || '', reference: `${COLL[x.kind]}/${x.id}`, file: fileNameOf(x), uid: x.rec.uid || ''
  }));
  const head = Object.keys(rows[0] || { kind: '' });
  const files = [
    { name: 'README.txt', data: [`${SOCIETY.name}`, `Signed agreements archive, made ${generated} by ${by}.`, '',
      `${rows.length} acceptances: ${Object.entries(KINDS).map(([k, l]) => `${arch.all.filter((x) => x.kind === k).length} ${l.toLowerCase()}${arch.all.filter((x) => x.kind === k).length === 1 ? '' : 's'}`).join(', ')}.`,
      '', 'index.csv / index.json – every acceptance: who, unit, as what, which agreement and version, when (India time and ISO), the account\'s state when this archive was made, the PDF copy and email, the device, the database reference.',
      'members-and-tenants/, staff/, committee/ – each signed agreement as accepted (its full text and the record of acceptance); open in any browser, print or save as PDF.',
      'versions/ – the text of every published version.', '',
      'Acceptances are permanent: the Society\'s database does not allow them to be changed or deleted, also when a person\'s access is later suspended or removed.'].join('\r\n') },
    { name: 'index.csv', data: '﻿' + [head.map(csvCell).join(','), ...rows.map((r) => head.map((k) => csvCell(r[k])).join(','))].join('\r\n') },
    { name: 'index.json', data: JSON.stringify({ society: SOCIETY.name, generated, generatedISO: isoIST({ seconds: now.getTime() / 1000 }), by, count: rows.length, acceptances: rows.map((r, i) => ({ ...r, record: arch.all[i].rec })) }, (k, v) => (v && typeof v === 'object' && 'seconds' in v && Object.keys(v).length <= 2 ? isoIST(v) : v), 2) },
    ...arch.all.map((x) => ({ name: fileNameOf(x), data: standaloneHTML(x, generated) })),
    ...(arch.versions.memberAgreementVersions || []).map((v) => ({ name: `versions/${v.audience === 'tenant' ? 'tenant' : 'member'}-agreement-v${v.id}.json`, data: JSON.stringify(v, (k, val) => (val && typeof val === 'object' && 'seconds' in val ? isoIST(val) : val), 2) })),
    ...(arch.versions.staffAgreementVersions || []).map((v) => ({ name: `versions/staff-agreement-v${v.id}.json`, data: JSON.stringify(v, (k, val) => (val && typeof val === 'object' && 'seconds' in val ? isoIST(val) : val), 2) })),
    ...(arch.versions.currentStaffAgreement ? [{ name: `versions/staff-agreement-current-v${arch.versions.currentStaffAgreement.version}.json`, data: JSON.stringify(arch.versions.currentStaffAgreement, (k, val) => (val && typeof val === 'object' && 'seconds' in val ? isoIST(val) : val), 2) }] : [])
  ];
  return { name: `signed-agreements-archive-${stamp}-IST.zip`, bytes: makeZip(files), count: rows.length, files: files.length, rows };
}
