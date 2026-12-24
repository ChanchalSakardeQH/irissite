// Member access: register (mobile + email) → committee approves in admin.html → member sees own unit's
// balance, bills, receipts and account entries. Enforced by the server's access rules.
import { depositsHTML } from './deposits.js';
import { initFirebase, errorText, inApp, saveBlob, signOutUser } from './firebase.js';
import { memberAudit } from './audit.js';
import { enableTableSort } from './tablesort.js';
import { signInWithGoogle, finishGoogleRedirect, logSignIn, showMsg, setSignInWho } from './signin.js';
import { initOfflineUi, markSaved, saveForOffline } from './offline.js';
import { getDues, fmt, esc, ownerCell, RELATIONS, relationLabel } from './data.js';
import { ddmmyyyy, monthLabel, money, todayIST, ledgerText } from './billing-core.js';
import { mergeLedger } from './accounts.js';
import { SELF_REGISTER_ROLES, rolePolicy, PERM_LABEL } from './staff.js';
import { loadPastReceipts, preLedger } from './pastreceipts.js';
import { loadAuditYears, openArchiveDoc, archiveBlob, yearEndRows } from './archive.js';
import { loadMemberMeetings } from './meetings-member.js';
import { agreementHTML, declarationFor, requiredVersion } from './memberagreement.js';
import { loadMyAgreements, istText, titleOf, KINDS } from './agreementsarchive.js';
import { RATE_HISTORY } from './defaults.js';
import { MEMBER_DOC_KINDS, DOC_STATUS, detailLines } from './memberdocs.js';
import { TRANSFER_TYPES, DEFAULT_CHECKLISTS, caseProgress, openLetter, LETTERS, libraryFor } from './transfers.js';
import { FORMS, formLine, guideOf } from './forms.js';
import { loadDriveCfg, driveReady, driveCall, prepareFile, toBase64, safeName } from './drive.js';
import { guardedDelete } from './recycle.js';
import { autoMonths } from './monthpick.js';
import { registerHTML, filterRows, registerCsv, fyOf } from './expregister.js';
autoMonths();   // 3.47: month fields as drop-downs

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

let fb, dues, profile = null, registering = false, reRegistered = false;
// 4.10.0: the member portal agreement as published (public/memberAgreement), read before signing in so the
// registration tick can name it.
let pubAg = null;

main().catch((err) => console.error('Member module failed to start', err));

async function main() {
  initOfflineUi();
  dues = await getDues();
  fillUnitSelect();
  setSignedInUI(null);
  fb = await initFirebase();
  if (!fb) { $('#member-unavailable').hidden = false; return; }
  wireForms();
  loadPublicAgreement().then(updateDeclare).catch((err) => console.warn('agreement', err));
  fb.A.onAuthStateChanged(fb.auth, (user) => onUser(user).catch(showFatal));
}

/* ---------- helpers ---------- */

function unitLabel(id) {
  const u = dues.units.find((x) => x.id === id);
  if (!u) return id;
  const b = dues.blocks.find((x) => x.id === u.block);
  return `${u.unit} (${b ? b.name : u.block})`;
}

function fillUnitSelect() {
  $('#register-unit').insertAdjacentHTML('beforeend', dues.blocks.map((b) => `<optgroup label="${esc(b.name)}">${
    dues.units.filter((u) => u.block === b.id).map((u) => `<option value="${esc(u.id)}">${esc(u.unit)}</option>`).join('')}</optgroup>`).join(''));
}

/* ---------- 4.10.0: more than one unit; the agreement accepted with the registration ---------- */
const unitOptions = (skip = []) => dues.blocks.map((b) => {
  const opts = dues.units.filter((u) => u.block === b.id && !skip.includes(u.id)).map((u) => `<option value="${esc(u.id)}">${esc(u.unit)}</option>`).join('');
  return opts ? `<optgroup label="${esc(b.name)}">${opts}</optgroup>` : '';
}).join('');
/** Every unit of this registration: the first one, then the others (moreUnits). */
const unitsOf = (p) => [...new Set([p?.homeUnit || p?.unit, ...(p?.moreUnits || [])].filter(Boolean))];
const unitsText = (list) => list.map((u) => unitLabel(u)).join(' + ');
const CUR_KEY = 'ssCurrentUnit';
const readCur = () => { try { return sessionStorage.getItem(CUR_KEY) || ''; } catch { return ''; } };
const saveCur = (u) => { try { sessionStorage.setItem(CUR_KEY, u); } catch { /* private mode */ } };

function addMoreUnitRow(value = '') {
  const box = $('#reg-more');
  if ($$('.reg-more-row', box).length >= 4) return;
  box.insertAdjacentHTML('beforeend', `<div class="reg-more-row"><label>Another unit<select name="moreUnit"><option value="">Choose the unit</option>${unitOptions()}</select></label>
    <button class="btn btn-small" type="button" data-more-del>Remove</button></div>`);
  if (value) $$('.reg-more-row select', box).pop().value = value;
  $('#reg-more-add').hidden = $$('.reg-more-row', box).length >= 4;
}

async function loadPublicAgreement() {
  const s = await fb.F.getDoc(fb.F.doc(fb.db, 'public', 'memberAgreement')).catch(() => null);
  pubAg = s?.exists() ? s.data() : null;
  return pubAg;
}
/** The agreement a new registration accepts: the tenant agreement for tenants once published, else the member agreement. */
function regAg(relation) {
  if (!pubAg?.member?.version) return null;
  return relation === 'tenant' && pubAg.tenant?.version ? pubAg.tenant : pubAg.member;
}
const agName = (ag) => ag?.title || 'Member Portal Use Agreement and Undertaking';
/** The registration tick, word for word as it is recorded with the request. */
function declareText(staff, ag) {
  if (staff) return 'The details above are true. I will use any access only for the Society’s work and keep members’ information confidential.';
  if (!ag) return 'The details above are true. I understand the committee checks them before giving access.';
  return `The details above are true. I have read and agree to the Society’s bye-laws and the ${agName(ag)} (version ${ag.version}), and I understand that the Nyati IRIS committee checks these details before giving access.`;
}
function updateDeclare() {
  const f = $('#register-form');
  if (!f) return;
  const staff = $('[name=kind]:checked', f)?.value === 'staff', ag = staff ? null : regAg(f.relation.value);
  $('#reg-declare-text').textContent = declareText(staff, ag);
  const note = $('#reg-ag-note');
  note.hidden = !ag;
  if (ag) note.innerHTML = `Ticking the box is your acceptance; it is saved with your request. Once the committee approves, a copy is emailed to you and to the Society.
    <button class="btn-link" type="button" data-read-ag>Read the ${esc(agName(ag))} (version ${esc(ag.version)})</button>`;
}

function setMsg(el, text, ok = false) {
  const p = el.matches('.form-msg') ? el : $('.form-msg', el);
  p.textContent = text;
  p.classList.toggle('ok', ok);
}

async function busy(btn, fn) {
  btn.disabled = true;
  try { return await fn(); } finally { btn.disabled = false; }
}

function showFatal(err) {
  console.error(err);
  $('#member-status').hidden = false;
  $('#member-status').innerHTML = `<p>${esc(errorText(err))}</p>`;
}

function showPanel(which) {
  $('#auth-panels').hidden = which !== 'auth';
  $('#member-status').hidden = which !== 'status';
  $('#member-account').hidden = which !== 'account';
  $('#member-agreement').hidden = which !== 'agreement';
  if (which !== 'account') { $('#society-accounts').hidden = true; $('#sa-request').hidden = true; }
}

function setSignedInUI(user) {
  $$('.nav-member').forEach((a) => (a.textContent = user ? 'My account' : 'Member login'));
  $$('[data-signout]').forEach((b) => (b.hidden = !user));
}

/** Signed out: 'start' (Register / Sign in choice), 'signin' or 'register'. */
function authView(name) {
  $('#auth-start').hidden = name !== 'start';
  $('#auth-signin').hidden = name !== 'signin';
  $('#register-form').hidden = name !== 'register';
}

/* Registration details are filled in BEFORE Google is opened, kept for 30 minutes in this tab (they survive
   Google's redirect), and the request is sent as soon as Google returns with the person's Gmail. */
const PENDING_KEY = 'ssPendingRegistration';
const savePending = (d) => { try { sessionStorage.setItem(PENDING_KEY, JSON.stringify({ d, t: Date.now() })); } catch { /* private mode */ } };
const clearPending = () => { try { sessionStorage.removeItem(PENDING_KEY); } catch { /* ignore */ } };
function readPending() {
  try {
    const x = JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null');
    return x && Date.now() - x.t < 30 * 60000 ? x.d : null;
  } catch { return null; }
}

/** Member of a unit, or staff / official: shows the matching fields. */
function setRegisterKind() {
  const staff = $('#register-form [name=kind]:checked')?.value === 'staff';
  $$('#register-form .reg-member').forEach((el) => { el.hidden = staff; const i = $('select, input', el); if (i) i.required = !staff; });
  $$('#register-form .reg-staff').forEach((el) => { el.hidden = !staff; });
  updateDeclare();
}

/** completing = already signed in (e.g. signed in with Google before registering): no Google step left. */
function setRegisterMode(completing, email = '') {
  const btn = $('#register-submit');
  $('#register-title').textContent = completing ? 'Finish your registration' : 'Register';
  $('#register-intro').textContent = completing
    ? `You’re signed in as ${email}, but haven’t sent a request yet. Fill in your details and press Send request.`
    : 'Fill in the form, then confirm with your Gmail. Your request goes to the committee in one step.';
  $('#reg-step3').hidden = completing; $('#reg-gmail-note').hidden = completing;
  $('#register-switch').hidden = completing;
  btn.className = completing ? 'btn btn-primary' : 'btn btn-google';
  btn.innerHTML = completing ? 'Send request' : '<span aria-hidden="true" class="g-logo">G</span> Continue with Google and send request';
}

function fillRegisterForm(d) {
  const f = $('#register-form');
  if (!d) return;
  $(`[name=kind][value=${d.staff ? 'staff' : 'member'}]`, f).checked = true;
  setRegisterKind();
  f.name.value = d.name || ''; f.mobile.value = d.mobile || '';
  if (d.unit) f.unit.value = d.unit;
  $('#reg-more').innerHTML = ''; $('#reg-more-add').hidden = false;
  (d.moreUnits || []).forEach((u) => addMoreUnitRow(u));
  if (d.relation) f.relation.value = d.relation;
  if (d.role) f.role.value = d.role;
  f.org.value = d.org || '';
}

/** Saves the request: users/{uid} for a unit member, staffRequests/{uid} for staff and officials. */
async function sendRequest(user, d) {
  const { F, db } = fb;
  const provider = user.providerData.some((p) => p.providerId === 'google.com') ? 'google' : 'password';
  if (d.staff) {
    await F.setDoc(F.doc(db, 'staffRequests', user.uid), { name: d.name, role: d.role, org: d.org, mobile: d.mobile, email: user.email, status: 'pending', provider, createdAt: F.serverTimestamp() });
    memberAudit(fb, { name: d.name, role: d.role }, { action: 'member.staffRequest', refNo: user.email, detail: `${d.role}${d.org ? `, ${d.org}` : ''} (${provider})` });
    logSignIn(fb, { method: 'register', page: 'member', result: 'ok', email: user.email, detail: `staff request as ${d.role}${d.org ? ` (${d.org})` : ''} (${provider})` });
  } else {
    if (!pubAg) await loadPublicAgreement().catch(() => null);
    const ag = regAg(d.relation), more = (d.moreUnits || []).filter((u) => u && u !== d.unit).slice(0, 4);
    const rec = { name: d.name, unit: d.unit, mobile: d.mobile, relation: d.relation, email: user.email, status: 'pending', provider, createdAt: F.serverTimestamp() };
    if (more.length) rec.moreUnits = more;
    const batch = F.writeBatch(db);
    let agId = '';
    if (ag) {
      // 4.10.0: the registration tick is the acceptance of the agreement: saved with the request, in one batch.
      agId = `${user.uid}_v${ag.version}`;
      Object.assign(rec, { agreementVersion: ag.version, agreementId: agId, agreementAcceptedAt: F.serverTimestamp() });
      batch.set(F.doc(db, 'memberAgreements', agId), {
        uid: user.uid, email: user.email, name: d.name, mobile: d.mobile, relation: d.relation,
        unit: d.unit, unitLabel: plainUnit(d.unit), wing: wingOf(d.unit), unitsLabel: [d.unit, ...more].map(plainUnit).join(', '),
        version: ag.version, title: agName(ag), signedName: d.name, confirmations: [declareText(false, ag)], registration: true,
        acceptedAt: F.serverTimestamp(), device: navigator.userAgent.slice(0, 180)
      });
    }
    batch.set(F.doc(db, 'users', user.uid), rec);
    await batch.commit();
    memberAudit(fb, { name: d.name, role: relationLabel(d.relation), unitId: d.unit, unit: plainUnit(d.unit) }, { action: 'member.register', refNo: user.email,
      detail: `Asked for ${[d.unit, ...more].map(plainUnit).join(' + ')} as ${relationLabel(d.relation)} (${provider})${ag ? `; agreement version ${ag.version} accepted` : ''}`, refs: { agreement: agId } });
    logSignIn(fb, { method: 'register', page: 'member', result: 'ok', email: user.email, detail: `request for ${[d.unit, ...more].join(' + ')} as ${relationLabel(d.relation)} (${provider})${ag ? `, agreement v${ag.version} accepted` : ''}` });
    // The signed copy is kept in the Society's Drive until the committee approves (then emailed). Quiet on failure:
    // the committee's Members tab makes it if it isn't there.
    if (agId) holdAgreement(agId).catch(() => {});
  }
}

/* ---------- auth state ---------- */

async function onUser(user) {
  if (registering) return;
  setSignedInUI(user);
  const { F, db } = fb;

  if (!user) {
    profile = null;
    $('.nav-admin').hidden = true;
    setRegisterMode(false);
    authView(readPending() ? 'register' : 'start');
    showPanel('auth');
    return;
  }

  const [adminSnap, profSnap, staffSnap] = await Promise.all([
    F.getDoc(F.doc(db, 'admins', user.uid)).catch(() => null),
    F.getDoc(F.doc(db, 'users', user.uid)),
    F.getDoc(F.doc(db, 'staffRequests', user.uid)).catch(() => null)
  ]);
  const isAdmin = Boolean(adminSnap?.exists());
  $('.nav-admin').hidden = !isAdmin;
  profile = profSnap.exists() ? profSnap.data() : null;
  if (profile) {
    // 4.10.0: several units with one Gmail: profile.unit is the unit being looked at (switch in My account).
    profile.homeUnit = profile.unit;
    const cur = readCur();
    if (cur && unitsOf(profile).includes(cur)) profile.unit = cur;
  }
  let staffReq = staffSnap?.exists() ? staffSnap.data() : null;

  // 3.22: pre-registered by the committee from the Society's records: confirm the mobile and go straight in.
  if (!profile && !isAdmin && !staffReq && user.emailVerified) {
    const inv = await F.getDoc(F.doc(db, 'memberInvites', String(user.email || '').toLowerCase())).catch(() => null);
    if (inv?.exists() && inv.data().status === 'open') {
      const typed = readPending();
      if (typed) clearPending();
      if (!pubAg) await loadPublicAgreement().catch(() => null);
      showInvite(user, inv.data(), typed?.mobile || '');
      return;
    }
  }

  // Came back from Google while registering: send the request filled in before.
  const pending = readPending();
  if (pending && !profile && !staffReq && !isAdmin) {
    registering = true;
    try {
      await sendRequest(user, pending);
      clearPending();
      return void (registering = false, await onUser(user));
    } catch (err) {
      registering = false;
      clearPending();
      setRegisterMode(true, user.email);
      fillRegisterForm(pending);
      authView('register'); showPanel('auth');
      setMsg($('#register-form'), errorText(err));
      logSignIn(fb, { method: 'register', page: 'member', result: 'failed', code: err?.code || 'unknown', email: user.email, detail: pending.staff ? `staff request as ${pending.role}` : `request for ${pending.unit}` });
      return;
    }
  }
  if (pending) { clearPending(); reRegistered = Boolean(profile); }   // already registered, or a committee / staff account

  if (!profile) {
    if (isAdmin) {
      const a = adminSnap.data();
      showPanel('status');
      $('#member-status').innerHTML = `<p>You’re signed in with a ${a.kind === 'staff' ? `staff account (${esc(a.role || 'staff')})` : 'committee account'}: ${esc(user.email)}.</p>
        <div class="form-actions"><a class="btn btn-primary" href="admin.html">Open Society accounts</a>
        <button class="btn" type="button" data-signout>Sign out</button></div>`;
      return;
    }
    if (staffReq) { renderStaffStatus(user, staffReq); return; }
    // Signed in (e.g. "Sign in with Google") but never registered: finish the registration here.
    setRegisterMode(true, user.email);
    authView('register');
    showPanel('auth');
    const rf = $('#register-form');
    if (!rf.name.value && user.displayName) rf.name.value = user.displayName;
    setMsg(rf, '');
    return;
  }

  if (profile.status === 'approved' && user.emailVerified) {
    noteVisit(user);
    // 4.10.0: no separate agreement step. New members accept it with the registration tick; members registered
    // earlier are taken as accepted (the committee can send them a copy; they can read it under My unit's documents).
    currentAg = await loadMemberAgreement().catch(() => null);
    showPanel('account');
    await loadAccount();
    // In the app: note when this was loaded, and keep the Society documents on the phone too.
    if (navigator.onLine) { markSaved(); if (seesAccounts() || grantedDocIds().length) saveForOffline(fb, { ids: grantedDocIds(), accounts: seesAccounts() }).catch(() => {}); }
    return;
  }
  renderStatus(user);
}

/* ---------- 3.22: pre-registered members ---------- */
function showInvite(user, inv, typedMobile) {
  showPanel('status');
  $('#member-status').innerHTML = `<div class="invite-card">
    <h2>Welcome to the Society portal</h2>
    <p>The Managing Committee has registered <strong>${esc(user.email)}</strong> from the Society’s records:</p>
    <dl class="invite-facts"><dt>Unit</dt><dd>${esc(unitLabel(inv.unit))}</dd><dt>As</dt><dd>${esc(relationLabel(inv.relation))}</dd>
      <dt>Access</dt><dd>${inv.access === 'basic' ? 'The Society’s notices and documents' : 'The unit’s bills, receipts and balance, and the Society’s notices'}</dd></dl>
    <form class="form" id="invite-form" novalidate>
      <label>Your full name<input type="text" name="name" autocomplete="name" maxlength="120" required></label>
      <label>Mobile number<input type="tel" name="mobile" inputmode="tel" autocomplete="tel" maxlength="18" required placeholder="10 digits"></label>
      <p class="small-note">By pressing <strong>Confirm and continue</strong> I declare that I am the ${esc(relationLabel(inv.relation).toLowerCase())} of ${esc(unitLabel(inv.unit))} and that these details are correct. The committee may correct or remove this access if they are not.</p>
      ${regAg(inv.relation) ? `<label class="check"><input type="checkbox" name="declare" required> <span>${esc(declareText(false, regAg(inv.relation)))}</span></label>
      <p class="small-note">A copy is emailed to you and to the Society. <button class="btn-link" type="button" data-read-ag>Read the ${esc(agName(regAg(inv.relation)))} (version ${esc(regAg(inv.relation).version)})</button></p>` : ''}
      <p class="form-msg" role="alert"></p>
      <div class="form-actions"><button class="btn btn-primary" type="submit">Confirm and continue</button><button class="btn" type="button" data-signout>Not me, sign out</button></div>
    </form></div>`;
  const f = $('#invite-form');
  f.name.value = inv.name || user.displayName || '';
  f.mobile.value = typedMobile || inv.mobile || '';
  f.addEventListener('submit', (e) => confirmInvite(e, user, inv));
}
async function confirmInvite(e, user, inv) {
  e.preventDefault();
  const f = e.currentTarget, { F, db } = fb;
  const name = f.name.value.trim().replace(/\s+/g, ' ');
  let mobile = f.mobile.value.replace(/\D/g, '');
  if (/^(91|0)[6-9]\d{9}$/.test(mobile)) mobile = mobile.slice(-10);
  if (name.length < 3) return setMsg(f, 'Write your full name.');
  if (!/^[6-9]\d{9}$/.test(mobile)) return setMsg(f, 'Enter your 10-digit mobile number.');
  const ag = regAg(inv.relation);
  if (ag && !f.declare?.checked) return setMsg(f, 'Tick the box to confirm that you agree to the member portal agreement.');
  const provider = user.providerData?.[0]?.providerId === 'password' ? 'password' : 'google';
  await busy($('button[type=submit]', f), async () => {
    try {
      const batch = F.writeBatch(db);
      const rec = { name, unit: inv.unit, mobile, relation: inv.relation, email: user.email, status: 'approved', access: inv.access,
        provider, invited: true, createdAt: F.serverTimestamp(), decidedAt: F.serverTimestamp(), decidedBy: inv.createdBy, decidedByEmail: inv.createdByEmail || '' };
      const agId = ag ? `${user.uid}_v${ag.version}` : '';
      if (ag) {
        // 4.10.0: the tick is the acceptance of the agreement, saved with the first sign-in.
        Object.assign(rec, { agreementVersion: ag.version, agreementId: agId, agreementAcceptedAt: F.serverTimestamp() });
        batch.set(F.doc(db, 'memberAgreements', agId), { uid: user.uid, email: user.email, name, mobile, relation: inv.relation,
          unit: inv.unit, unitLabel: plainUnit(inv.unit), wing: wingOf(inv.unit), unitsLabel: plainUnit(inv.unit),
          version: ag.version, title: agName(ag), signedName: name, confirmations: [declareText(false, ag)], registration: true,
          acceptedAt: F.serverTimestamp(), device: navigator.userAgent.slice(0, 180) });
      }
      batch.set(F.doc(db, 'users', user.uid), rec);
      batch.update(F.doc(db, 'memberInvites', String(user.email).toLowerCase()), { status: 'used', usedBy: user.uid, usedAt: F.serverTimestamp() });
      await batch.commit();
      logSignIn(fb, { method: 'register', page: 'member', result: 'ok', email: user.email, detail: `pre-registered: ${inv.unit} as ${relationLabel(inv.relation)} (${provider})` });
      if (agId) archiveAgreement(agId).catch(() => {});   // approved already: saved in the unit's folder and emailed
      await onUser(user);
    } catch (err) { setMsg(f, errorText(err)); }
  });
}

function renderStaffStatus(user, req) {
  showPanel('status');
  const role = esc(req.role), verify = user.emailVerified ? '' : `<p>Confirm your email address: open the link we sent to <strong>${esc(user.email)}</strong>.</p>`;
  const body = req.status === 'rejected'
    ? `<h2>Request not approved</h2><p>Your request to work as ${role} wasn’t approved.</p>${req.reason ? `<p><strong>Reason:</strong> ${esc(req.reason)}</p>` : ''}<p>Please contact the Society office if you think this is a mistake.</p>`
    : req.status === 'approved'
      ? `<h2>Access ended</h2><p>Your access as ${role} has ended or was removed. Please contact the Society office if you still need it.</p>`
      : `<h2>Request sent</h2><p>Your request to work as ${role}${req.org ? ` (${esc(req.org)})` : ''} is waiting for the committee. Once approved, open the Society accounts page and sign in with <strong>${esc(user.email)}</strong>.</p>${verify}`;
  $('#member-status').innerHTML = `${body}<div class="form-actions"><a class="btn" href="admin.html">Society accounts page</a><button class="btn" type="button" data-signout>Sign out</button></div>`;
}

function renderStatus(user) {
  showPanel('status');
  const unit = esc(unitsText(unitsOf(profile)));
  const as = profile.relation ? ` as ${esc(relationLabel(profile.relation).toLowerCase())}` : '';
  const verify = user.emailVerified ? '' : `<p>Confirm your email address: open the link we sent to <strong>${esc(user.email)}</strong>. Check your spam folder if it isn’t in your inbox.</p>`;
  const verifyBtns = user.emailVerified ? '' : `<button class="btn" type="button" data-act="resend">Resend link</button>
    <button class="btn btn-primary" type="button" data-act="recheck">I’ve confirmed my email</button>`;
  const sentOn = profile.createdAt?.toDate ? profile.createdAt.toDate().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const agLine = profile.agreementVersion ? `<p>Your acceptance of the member portal agreement (version ${esc(profile.agreementVersion)}) is recorded with your request. Once the committee approves, a copy is emailed to you and to the Society.</p>` : '';
  const again = reRegistered ? `<p class="callout"><strong>You have already registered with ${esc(user.email)}.</strong> There is no need to register again.</p>` : '';
  const body = profile.status === 'pending'
    ? `${again}<h2>Your approval is pending</h2><p>Your request${sentOn ? ` of ${esc(sentOn)}` : ''} for ${unit}${as} is waiting for the committee’s approval. The committee checks each request against the member register before giving access. You can sign in again any time to see where it stands.</p>${agLine}${verify}`
    : profile.status === 'approved'
      ? `<h2>Access approved</h2><p>Your access to ${unit} is approved.</p>${verify}`
      : `<h2>${profile.removed ? 'Access removed' : 'Request not approved'}</h2>
        <p>${profile.removed ? `Your access to ${unit} has been removed by the committee.` : `Your request for ${unit} wasn’t approved.`}
        Contact the Society office with proof of ownership if you think this is a mistake.</p>
        ${profile.reason ? `<p><strong>Reason:</strong> ${esc(profile.reason)}</p>` : ''}`;
  $('#member-status').innerHTML = `${body}<p class="form-msg" role="alert"></p>
    <div class="form-actions">${verifyBtns}<button class="btn" type="button" data-signout>Sign out</button></div>`;
}

/* ---------- forms ---------- */

function wireForms() {
  wireMemberDocs();
  wireMyTransfers();
  wirePayClaims();
  const { A, F, auth, db } = fb;
  $('#auth-panels').hidden = false;
  const sayGoogle = (text, kind, details) => showMsg($('#google-box'), text, kind, details);
  $('#member-google').addEventListener('click', (e) => signInWithGoogle(fb, { page: 'member', button: e.currentTarget, say: sayGoogle }));
  finishGoogleRedirect(fb, sayGoogle);
  $$('[data-go]').forEach((b) => b.addEventListener('click', () => { authView(b.dataset.go); $('#member-title').scrollIntoView({ behavior: 'smooth' }); }));
  const relNote = { owner: 'Owners and their family see the unit’s bills, receipts and balance once approved.',
    tenant: 'Tenants first see the Society’s notices. The committee can also give you the unit’s bills and balance (for example if you pay the maintenance).',
    caretaker: 'Caretakers and agents first see the Society’s notices. The committee can give more access with the owner’s consent.' };
  $('#register-relation').addEventListener('change', (e) => {
    const r = e.currentTarget.value;
    $('#register-relation-note').textContent = relNote[r] || relNote.owner;
    updateDeclare();   // tenants accept the tenant agreement once one is published
  });
  // 4.10.0: more units with the same Gmail; reading the agreement before ticking the box
  $('#reg-more-add').addEventListener('click', () => addMoreUnitRow());
  $('#reg-more').addEventListener('click', (e) => {
    if (!e.target.closest('[data-more-del]')) return;
    e.target.closest('.reg-more-row').remove(); $('#reg-more-add').hidden = false;
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-read-ag]');
    if (!b) return;
    const ag = b.dataset.readAg === 'mine' ? currentAg : regAg($('#register-form').relation.value);
    if (!ag) return;
    $('#reg-ag-doc').innerHTML = agreementHTML(ag, b.dataset.readAg === 'mine' && profile ? person(fb.auth.currentUser) : {});
    $('#reg-ag-dialog').showModal();
  });
  $('#reg-ag-close').addEventListener('click', () => $('#reg-ag-dialog').close());
  $('#unit-switch-sel').addEventListener('change', async (e) => {
    profile.unit = e.currentTarget.value; saveCur(profile.unit);
    await loadAccount();
  });
  $('#more-units-form').addEventListener('submit', askMoreUnit);
  // Staff and officials: role, and what that role usually gets (the committee decides the final access).
  $('#register-role').innerHTML = SELF_REGISTER_ROLES.map((r) => `<option>${esc(r)}</option>`).join('');
  const roleNote = () => {
    const pol = rolePolicy($('#register-role').value);
    const what = pol.perms.map((k) => (PERM_LABEL[k] || k).split(':')[0].toLowerCase());
    $('#register-role-note').textContent = `After approval you sign in on the Society accounts page. ${what.length ? `Usual access for this role: ${what.join('; ')}.` : 'The committee decides your access.'}${
      pol.days ? ` Access lasts ${pol.days} days unless the committee extends it.` : ''} The committee checks every request.`;
  };
  $('#register-role').addEventListener('change', roleNote);
  roleNote();
  $$('#register-form [name=kind]').forEach((r) => r.addEventListener('change', setRegisterKind));

  $('#register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget, fd = new FormData(form);
    const name = String(fd.get('name')).trim().replace(/\s+/g, ' ');
    const unit = String(fd.get('unit'));
    const moreUnits = [...new Set(fd.getAll('moreUnit').map(String).filter((u) => u && u !== unit))];
    const mobile = String(fd.get('mobile')).replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
    const relation = RELATIONS[String(fd.get('relation'))] ? String(fd.get('relation')) : 'owner';
    const staff = fd.get('kind') === 'staff';
    const role = SELF_REGISTER_ROLES.includes(String(fd.get('role'))) ? String(fd.get('role')) : 'Other';
    const org = String(fd.get('org') || '').trim().replace(/\s+/g, ' ').slice(0, 160);
    const completing = Boolean(auth.currentUser);
    if (name.length < 3) return setMsg(form, 'Enter your full name.');
    if (!staff && !unit) return setMsg(form, 'Choose your unit.');
    if (!/^[6-9]\d{9}$/.test(mobile)) return setMsg(form, 'Enter a 10-digit Indian mobile number.');
    if (!fd.get('declare')) return setMsg(form, staff || !regAg(relation) ? 'Tick the box to confirm the details are true.' : 'Tick the box to confirm the details are true and that you agree to the member portal agreement.');
    if (!staff && fd.getAll('moreUnit').some((u) => !u)) return setMsg(form, 'Choose the other unit, or press Remove next to it.');
    const details = { staff, name, unit: staff ? '' : unit, moreUnits: staff ? [] : moreUnits, relation, role, org, mobile };
    setMsg(form, '');
    if (!completing) {
      // Gmail is the login: open Google; the request is sent when it returns (onUser).
      savePending(details);
      // Kept with the attempt in the sign-in history, so the committee can help if Google is closed or fails.
      setSignInWho({ name, unit: staff ? `Staff: ${role}` : unit, mobile });
      const ok = await signInWithGoogle(fb, { page: 'member', button: $('#register-submit'), say: (t, k, d) => showMsg(form, t, k, d) })
        .finally(() => setSignInWho(null));
      if (!ok && !auth.currentUser) {
        const msg = $('.form-msg', form).textContent;
        if (!msg || /Opening Google/.test(msg)) setMsg(form, 'Google sign-in didn’t finish. Press the button again; your details are kept.');
      }
      return;
    }
    await busy($('#register-submit'), async () => {
      registering = true;
      try {
        await sendRequest(auth.currentUser, details);
        form.reset(); $('#reg-more').innerHTML = ''; $('#reg-more-add').hidden = false; setRegisterKind();
      } catch (err) {
        setMsg(form, errorText(err));
        logSignIn(fb, { method: 'register', page: 'member', result: 'failed', code: err?.code || 'unknown', email: auth.currentUser?.email || '', detail: staff ? `staff request as ${role}` : `request for ${unit}` });
      } finally {
        registering = false;
        if (auth.currentUser) await onUser(auth.currentUser).catch(showFatal);
      }
    });
  });

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-signout], #member-status [data-act]');
    if (!btn) return;
    if (btn.hasAttribute('data-signout')) { await signOutUser(fb, inApp ? 'index.html#member' : ''); if (!inApp) location.hash = '#member'; return; }
    const card = $('#member-status'), user = auth.currentUser;
    if (!user) return;
    if (btn.dataset.act === 'resend') {
      await busy(btn, async () => {
        try { await A.sendEmailVerification(user); setMsg(card, `Link sent again to ${user.email}.`, true); }
        catch (err) { setMsg(card, errorText(err)); }
      });
    } else if (btn.dataset.act === 'recheck') {
      await busy(btn, async () => {
        await user.reload();
        await user.getIdToken(true);
        if (!auth.currentUser.emailVerified) { setMsg(card, 'Your email isn’t confirmed yet. Open the link in the email first.'); return; }
        await onUser(auth.currentUser);
      });
    }
  });
}

/* ---------- member account ---------- */

/* ---------- member portal agreement (3.13) ---------- */
let currentAg = null;

async function loadMemberAgreement() {
  const { F, db } = fb;
  const s = await F.getDoc(F.doc(db, 'settings', 'memberAgreement'));
  if (!s.exists() || !s.data().version) return null;
  // 3.38: tenants accept the tenant agreement once one is published; everyone else the member agreement.
  const v = requiredVersion(s.data(), profile);
  if (!v) return null;
  const t = await F.getDoc(F.doc(db, 'memberAgreementVersions', String(v)));
  return t.exists() ? { ...t.data(), version: v } : null;
}

const wingOf = (unitId) => { const u = dues.units.find((x) => x.id === unitId); return dues.blocks.find((b) => b.id === u?.block)?.name || u?.block || ''; };
const plainUnit = (unitId) => dues.units.find((x) => x.id === unitId)?.unit || unitId;
/** 4.20.0: who the member is, for their entries in the Society's activity trail. */
const meAs = () => ({ name: profile?.name || '', role: relationLabel(profile?.relation), unitId: profile?.unit || '', unit: profile?.unit ? plainUnit(profile.unit) : '' });
const person = (user) => ({ name: profile.name, email: user.email, unit: unitLabel(profile.unit), relation: profile.relation, mobile: profile.mobile });

function showAgreement(user) {
  $('#ma-doc').innerHTML = agreementHTML(currentAg, person(user));
  $('#ma-email').textContent = user.email;
  $('#ma-declaration').innerHTML = declarationFor(currentAg).map((t) => `<li>${esc(t)}</li>`).join('');
  const f = $('#ma-form');
  f.reset();
  f.sign.value = profile.name || '';
  setMsg(f, '');
  showPanel('agreement');
}

async function acceptAgreement(e) {
  e.preventDefault();
  const f = e.currentTarget, user = fb.auth.currentUser;
  const signed = f.sign.value.trim().replace(/\s+/g, ' ');
  if (signed.length < 3) return setMsg(f, 'Type your full name as your signature.');
  const { F, db } = fb;
  const v = currentAg.version, id = `${user.uid}_v${v}`;
  await busy($('button[type=submit]', f), async () => {
    try {
      const batch = F.writeBatch(db);
      batch.set(F.doc(db, 'memberAgreements', id), {
        uid: user.uid, email: user.email, name: profile.name || '', mobile: profile.mobile || '', relation: profile.relation || '',
        unit: profile.unit, unitLabel: plainUnit(profile.unit), wing: wingOf(profile.unit),
        version: v, title: currentAg.title, signedName: signed, confirmations: declarationFor(currentAg),
        acceptedAt: F.serverTimestamp(), device: navigator.userAgent.slice(0, 180)
      });
      batch.update(F.doc(db, 'users', user.uid), { agreementVersion: v, agreementAcceptedAt: F.serverTimestamp(), agreementId: id });
      await batch.commit();
      memberAudit(fb, meAs(), { action: 'member.agreement', refNo: `version ${v}`, detail: `${currentAg.title || 'Member portal agreement'}, signed as ${signed}`, refs: { agreement: id } });
      profile.agreementVersion = v; profile.agreementId = id;
      setMsg(f, 'Accepted. Saving your copy and emailing it to you…', true);
      const sent = await archiveAgreement(id);
      showPanel('account');
      await loadAccount();
      setMsg($('#md-msg'), sent?.held ? 'Thank you. Your acceptance is recorded, and a copy is kept in the Society’s records for your unit (My unit’s documents).' : sent?.emailed ? `Thank you. Your copy of the agreement has been emailed to ${user.email}.` : 'Thank you. Your acceptance is recorded; your copy will be emailed to you shortly.', true);
      if (navigator.onLine) { markSaved(); if (seesAccounts() || grantedDocIds().length) saveForOffline(fb, { ids: grantedDocIds(), accounts: seesAccounts() }).catch(() => {}); }
    } catch (err) { setMsg(f, errorText(err)); }
  });
}

/** 4.10.0: ask the committee to add another unit (a second flat, or a shop) to this Gmail. */
function renderMoreUnits() {
  const box = $('#more-units'), asked = profile.askUnits || [];
  box.hidden = false;
  $('#more-units-sel').innerHTML = `<option value="">Choose the unit</option>${unitOptions([...unitsOf(profile), ...asked])}`;
  $('#more-units-note').innerHTML = `Your Gmail is registered for <strong>${esc(unitsText(unitsOf(profile)))}</strong>. If you also own another unit, ask here; the committee checks it against the member register, as for your first unit.`
    + (asked.length ? `<br><strong>Waiting for the committee:</strong> ${esc(unitsText(asked))}.` : '');
  if (asked.length) box.open = true;
}
async function askMoreUnit(e) {
  e.preventDefault();
  const f = e.currentTarget, u = f.unit.value, { F, db } = fb;
  if (!u) return setMsg(f, 'Choose the unit.');
  const asked = [...new Set([...(profile.askUnits || []), u])].slice(0, 5);
  await busy($('button[type=submit]', f), async () => {
    try {
      await F.updateDoc(F.doc(db, 'users', fb.auth.currentUser.uid), { askUnits: asked, askUnitsAt: F.serverTimestamp() });
      memberAudit(fb, meAs(), { action: 'member.units', detail: `Asked for ${unitLabel(u)} too (waiting: ${asked.map(unitLabel).join(', ')})` });
      profile.askUnits = asked;
      renderMoreUnits();
      setMsg(f, `Sent. The committee will check ${unitLabel(u)} and add it to your access.`, true);
    } catch (err) { setMsg(f, errorText(err)); }
  });
}

/** 3.16: the member's last visit, at most once a day, so the committee can remind members who don't visit. */
function noteVisit(user) {
  const last = profile.lastSeenAt?.toDate ? profile.lastSeenAt.toDate() : null;
  if (!navigator.onLine || (last && Date.now() - last.getTime() < 20 * 3600 * 1000)) return;
  const { F, db } = fb;
  F.updateDoc(F.doc(db, 'users', user.uid), { lastSeenAt: F.serverTimestamp() }).catch((err) => console.warn('last visit', err));
}

/** 4.10.0: the agreement accepted with the registration: PDF kept in the Society's Drive until approval (no email yet). */
async function holdAgreement(id) {
  const { F, db } = fb;
  await loadDriveCfg(fb);
  if (!driveReady()) return null;
  const r = await driveCall(fb, 'registrationAgreement', { agreementId: id });
  await F.updateDoc(F.doc(db, 'memberAgreements', id), { pdf: r.pdf, emailed: false, emailNote: r.note || '', archivedAt: F.serverTimestamp() });
  return r;
}

/** PDF in the unit's Drive folder and email (with a copy to the Society). Quiet on failure; tried again on the next visit. */
async function archiveAgreement(id) {
  const { F, db } = fb;
  // The reason is kept on the record so the committee can see why a copy didn't go (Members tab).
  const note = (text) => F.updateDoc(F.doc(db, 'memberAgreements', id), { emailed: false, emailNote: String(text).slice(0, 300) }).catch(() => {});
  try {
    await loadDriveCfg(fb);
    if (!driveReady()) { await note('The Society’s Google Drive isn’t connected yet.'); return null; }
    const r = await driveCall(fb, 'memberAgreement', { agreementId: id });
    await F.updateDoc(F.doc(db, 'memberAgreements', id), { pdf: r.pdf, emailed: Boolean(r.emailed), emailedTo: r.emailedTo || '', cc: r.cc || '', emailNote: r.note || '', archivedAt: F.serverTimestamp() });
    return r;
  } catch (err) {
    console.warn('agreement copy', err);
    const m = errorText(err);
    await note(/unknown request|no access to the society/i.test(m) ? `The Drive script is an older version (${m}). Deploy version 5 or later.` : m);
    return null;
  }
}

/* ---------- interest on late payment (3.15) ---------- */
let interestRefs = [];
async function loadInterestInfo() {
  const { F, db } = fb;
  const s = await F.getDoc(F.doc(db, 'public', 'site'));
  const site = s.exists() ? s.data() : {};
  const periods = site.interestPeriods || [], refs = site.interestRefs || [];
  interestRefs = refs;
  const dd = (iso) => (iso ? ddmmyyyy(iso) : '');
  $('#interest-info').hidden = false;
  $('#ii-history').innerHTML = RATE_HISTORY.map((h) => `<details class="ii-calc"${h.to ? '' : ' open'}><summary><strong>${h.to ? `${dd(h.from)} to ${dd(h.to)}` : `From ${dd(h.from)}`}</strong>: ${esc(h.meeting)}</summary>
      <div class="table-scroll"><table><thead><tr><th>Unit</th><th>Maintenance</th><th>Also</th></tr></thead><tbody>
      ${h.rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('')}</tbody></table></div>
      ${h.notes.map((n) => `<p class="small-note">${esc(n)}</p>`).join('')}</details>`).join('');
  if (!periods.length) $('#ii-periods').innerHTML = '';
  $('#ii-periods').innerHTML = periods.map((p) => `<li><strong>${esc(p.rate)}% simple per year</strong> ${p.to ? `from ${dd(p.from)} to ${dd(p.to)}` : `from ${dd(p.from)} onwards`}${p.ref ? `<span class="sub">${esc(p.ref)}</span>` : ''}</li>`).join('');
  $('#ii-refs').innerHTML = refs.length ? `<p class="small-note"><strong>References:</strong> ${refs.map((r, i) => `<button class="file-link" type="button" data-ii-ref="${i}">📎 ${esc(r.title || r.name)}</button>`).join(' · ')}</p>` : '';
  // Interest on past arrears worked out for this unit (full access only).
  if ((profile.access || 'full') !== 'full') { $('#ii-mine').innerHTML = ''; return; }
  const snap = await F.getDocs(F.query(F.collection(db, 'billAdjustments'), F.where('unitId', '==', profile.unit))).catch(() => ({ docs: [] }));
  const adj = snap.docs.map((d) => d.data()).filter((a) => a.code === 'interest' && !['cancelled', 'reversed'].includes(a.status)).sort((a, b) => String(b.month).localeCompare(String(a.month)));
  $('#ii-mine').innerHTML = adj.map((a) => `<details class="ii-calc"><summary><strong>₹ ${fmt(a.amount)}</strong> interest on arrears ${monthLabel(a.fromMonth)} to ${monthLabel(a.toMonth)} (${esc(a.runNo)}), ${a.status === 'billed' ? `charged on bill ${esc(a.billNo || '')}` : `to be charged on the ${monthLabel(a.month)} bill`}</summary>
      <p class="small-note">${esc(a.detail)}</p>
      <div class="table-scroll"><table><thead><tr><th>Month</th><th class="num">Dues outstanding at the start of the month (₹)</th><th>Rate</th><th class="num">Interest (₹)</th></tr></thead><tbody>
      ${(a.months || []).map((m) => `<tr><td>${monthLabel(m.month)}</td><td class="num">${fmt(m.base)}</td><td>${esc(m.text)}</td><td class="num">${Number(m.amount).toFixed(2)}</td></tr>`).join('')}</tbody></table></div>
      <p class="small-note">For any question about this calculation, please write to the Managing Committee.</p></details>`).join('');
}

/* ---------- my unit's documents (3.13) ---------- */
/** "C 202 Agreement for sale … - agreement-2012.pdf" → "agreement-2012.pdf" */
const shortName = (n) => { const i = String(n).lastIndexOf(' - '); return i > 0 ? n.slice(i + 3) : n; };
let agreementRetried = null;
/** After a finished retry, no other for 10 minutes, also across page reloads (3.21). An interrupted one is tried again. */
function recentlyRetried(id) {
  try { return Date.now() - Number(sessionStorage.getItem(`agreementRetry:${id}`) || 0) < 10 * 60 * 1000; }
  catch { return false; }
}
function markRetried(id) { try { sessionStorage.setItem(`agreementRetry:${id}`, String(Date.now())); } catch { /* private mode */ } }
let myDocs = [], mdKind = null, mdId = null, mdFiles = [], mdNew = [];

async function loadMyDocs() {
  const { F, db } = fb;
  const snap = await F.getDocs(F.collection(db, 'units', profile.unit, 'memberDocs')).catch(() => ({ docs: [] }));
  myDocs = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.submittedAt?.seconds || 0) - (a.submittedAt?.seconds || 0));
  const order = Object.keys(MEMBER_DOC_KINDS);
  myDocs.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  $('#md-list').innerHTML = myDocs.map((d) => {
    const st = DOC_STATUS[d.status] || DOC_STATUS.submitted, mine = d.submittedBy === fb.auth.currentUser.uid, open = d.status !== 'acknowledged';
    return `<tr><td><strong>${esc(MEMBER_DOC_KINDS[d.kind]?.short || d.kind)}</strong><span class="sub">${esc(d.title || '')}</span></td>
      <td>${detailLines(d.kind, d.details).map((l) => esc(l).replace(/\n/g, '<br>')).join('<br>')}</td>
      <td>${(d.files || []).map((x) => `<button class="file-link" type="button" data-md-file="${esc(d.id)}" data-fid="${esc(x.id)}" title="${esc(x.name)}">📎 ${esc(shortName(x.name))}</button>`).join('<br>') || '—'}</td>
      <td><span class="doc-pill ${st.cls}">${esc(st.text)}</span>${d.ack ? `<span class="sub">Ack. ${esc(d.ack.no)}, ${ddmmyyyy(d.ack.date)}</span>` : ''}${d.review?.reason && d.status === 'returned' ? `<span class="sub">${esc(d.review.reason)}</span>` : ''}</td>
      <td>${mine && open ? `<button class="btn btn-small" type="button" data-md-edit="${esc(d.id)}">Edit</button> <button class="btn btn-small" type="button" data-md-del="${esc(d.id)}">Withdraw</button>` : ''}</td></tr>`;
  }).join('') || '<tr><td colspan="5" class="empty">No documents uploaded yet. Start with your sale deed or agreement and its Index II.</td></tr>';
  // The agreement accepted, with a copy to download; send the copy now if it didn't go earlier.
  const id = profile.agreementId;
  if (id) {
    const a = await F.getDoc(F.doc(db, 'memberAgreements', id)).catch(() => null);
    const rec = a?.exists() ? a.data() : null;
    // Not saved or not emailed yet: try again once per visit (the script sends each copy only once).
    if (rec && !rec.emailed && agreementRetried !== id && !recentlyRetried(id)) { agreementRetried = id; archiveAgreement(id).then((r) => { markRetried(id); if (r) loadMyDocs(); }).catch(() => {}); }
    $('#my-agreement').innerHTML = rec ? `Member portal agreement: version ${esc(rec.version)} accepted by ${esc(rec.signedName)}${rec.acceptedAt?.toDate ? ` on ${rec.acceptedAt.toDate().toLocaleDateString('en-IN')}` : ''}.
      ${rec.pdf ? `<button class="file-link" type="button" data-agreement="${esc(id)}">Download your copy</button>` : '<span class="muted">Your copy is being prepared.</span>'}` : '';
  } else if (currentAg) {
    // 4.10.0: registered before the agreement was part of registration: it applies; they can read it here.
    $('#my-agreement').innerHTML = `The ${esc(currentAg.title || 'member portal agreement')} (version ${esc(currentAg.version)}) applies to your use of this portal.
      <button class="file-link" type="button" data-read-ag="mine">Read it</button>`;
  }
  const ready = driveReady();
  $$('#md-add [data-md-add]').forEach((b) => (b.disabled = !ready));
  if (!ready) setMsg($('#md-msg'), 'Uploading documents will be available once the committee connects the Society’s records storage.');
}

function openMd(kind, doc = null) {
  const k = MEMBER_DOC_KINDS[kind];
  mdKind = kind; mdId = doc?.id || null;
  mdFiles = (doc?.files || []).map((f) => ({ ...f, keep: true })); mdNew = [];
  $('#md-title').textContent = `${doc ? 'Edit' : 'Add'}: ${k.label}`;
  $('#md-help').textContent = k.help;
  const d = doc?.details || {};
  $('#md-fields').innerHTML = k.fields.map(([key, label, type, opt]) => {
    const req = opt === true ? ' required' : '', star = opt === true ? ' *' : '', val = d[key] ?? '';
    if (type === 'select') return `<label>${esc(label)}<select name="${key}"><option value=""></option>${opt.map((o) => `<option${o === val ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
    if (type === 'textarea') return `<label class="wide">${esc(label)}${star}<textarea name="${key}" rows="${key === 'people' ? 5 : 3}"${req}>${esc(val)}</textarea></label>`;
    return `<label>${esc(label)}${star}<input type="${type}" name="${key}" value="${esc(val)}"${req}${type === 'number' ? ' min="0" step="1"' : ''}></label>`;
  }).join('');
  renderMdFiles();
  setMsg($('#md-form'), '');
  $('#md-dialog').showModal();
}

function renderMdFiles() {
  $('#md-file-list').innerHTML = mdFiles.map((f, i) => `<li class="${f.keep ? '' : 'removing'}"><span>${esc(f.name)}</span> <button class="btn-link" type="button" data-md-keep="${i}">${f.keep ? 'Remove' : 'Keep'}</button></li>`).join('')
    + mdNew.map((f, i) => `<li><span>${esc(f.name)}</span> <span class="muted">new</span> <button class="btn-link" type="button" data-md-drop="${i}">Remove</button></li>`).join('')
    || '<li class="muted">No files yet.</li>';
}

async function saveMd(e) {
  e.preventDefault();
  const f = e.currentTarget, k = MEMBER_DOC_KINDS[mdKind];
  const details = {};
  for (const [key, label, type, opt] of k.fields) {
    let v = f[key].value.trim();
    if (opt === true && !v) return setMsg(f, `Please fill in “${label}”.`);
    if (type === 'number' && v !== '') v = Number(v);
    if (v !== '') details[key] = v;
  }
  const kept = mdFiles.filter((x) => x.keep).map(({ keep, ...x }) => x);
  if (!kept.length && !mdNew.length && mdKind !== 'occupants') return setMsg(f, 'Add the scanned PDF or photos of the document.');
  const { F, db } = fb;
  await busy($('button[type=submit]', f), async () => {
    try {
      const added = [];
      const unitLabelPlain = plainUnit(profile.unit), title = k.title(details);
      for (let i = 0; i < mdNew.length; i++) {
        setMsg(f, `Uploading file ${i + 1} of ${mdNew.length}… Please keep this page open.`, true);
        const file = await prepareFile(mdNew[i]);
        const ext = (file.name.match(/\.(\w+)$/)?.[1] || (file.type === 'application/pdf' ? 'pdf' : 'jpg')).toLowerCase();
        const r = await driveCall(fb, 'memberUpload', { unitId: profile.unit, unitLabel: unitLabelPlain, wing: wingOf(profile.unit), record: mdKind,
          name: `${unitLabelPlain} ${safeName(title.replace(/→/g, "to"), 80)} - ${safeName(file.name.replace(/\.\w+$/, ''), 40)}.${ext}`,
          mimeType: file.type, data: await toBase64(file), note: `${k.label} uploaded by ${profile.name}` });
        added.push(r.file);
      }
      const files = [...kept, ...added];
      if (mdId) await F.updateDoc(F.doc(db, 'units', profile.unit, 'memberDocs', mdId), { title, details, files, status: 'submitted', updatedAt: F.serverTimestamp() });
      else await F.addDoc(F.collection(db, 'units', profile.unit, 'memberDocs'), { kind: mdKind, title, details, files, status: 'submitted', relation: profile.relation || '',
        submittedBy: fb.auth.currentUser.uid, submittedByName: profile.name || '', submittedAt: F.serverTimestamp() });
      memberAudit(fb, meAs(), { action: 'member.doc', detail: `${title}${files.length ? ` (${files.length} file${files.length === 1 ? '' : 's'})` : ''}${mdId ? ', changed' : ''}` });
      $('#md-dialog').close();
      await loadMyDocs();
      setMsg($('#md-msg'), `Saved. Please hand over a self-attested physical copy at the Society’s office; the committee will record it and give you an acknowledgment number.`, true);
    } catch (err) { setMsg(f, errorText(err)); }
  });
}

async function openMemberFile(payload, name, msgEl = null) {
  const msg = msgEl || $('#md-msg');
  setMsg(msg, 'Opening…', true);
  try {
    const r = await driveCall(fb, 'memberFetch', payload);
    const bin = atob(r.data), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    await saveBlob(new Blob([u8], { type: r.mime }), r.name || name);
    setMsg(msg, '');
  } catch (err) { setMsg(msg, errorText(err)); }
}

function wireMemberDocs() {
  $('#ma-form').addEventListener('submit', (e) => acceptAgreement(e));
  $('#md-add').addEventListener('click', (e) => { const b = e.target.closest('[data-md-add]'); if (b) openMd(b.dataset.mdAdd); });
  $('#md-cancel').addEventListener('click', () => $('#md-dialog').close());
  $('#md-form').addEventListener('submit', (e) => saveMd(e));
  $('#sa-req-form').addEventListener('submit', (e) => sendAccessRequest(e));
  $('#sa-req-form [name=what][value=records]').addEventListener('change', (e) => { $('#sa-records-wrap').hidden = !e.target.checked; });
  wireMemberExpenses();
  $('#md-file-input').addEventListener('change', (e) => {
    for (const file of e.target.files) {
      if (!/^image\/|^application\/pdf$/.test(file.type)) { setMsg($('#md-form'), `${file.name}: only PDF files and photos can be added.`); continue; }
      if (file.type === 'application/pdf' && file.size > 25 * 1024 * 1024) { setMsg($('#md-form'), `${file.name} is larger than 25 MB. Scan it at 200 dpi in grey, or split it into parts.`); continue; }
      mdNew.push(file);
    }
    e.target.value = '';
    renderMdFiles();
  });
  $('#md-file-list').addEventListener('click', (e) => {
    const k = e.target.closest('[data-md-keep]'), d = e.target.closest('[data-md-drop]');
    if (k) { const x = mdFiles[Number(k.dataset.mdKeep)]; x.keep = !x.keep; renderMdFiles(); }
    if (d) { mdNew.splice(Number(d.dataset.mdDrop), 1); renderMdFiles(); }
  });
  $('#interest-info').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ii-ref]');
    if (!b) return;
    const r = interestRefs[Number(b.dataset.iiRef)];
    openMemberFile({ referenceId: r.id, fileId: r.id }, r.name, $('#ii-msg'));
  });
  $('#my-docs').addEventListener('click', async (e) => {
    const ed = e.target.closest('[data-md-edit]'), del = e.target.closest('[data-md-del]'), fl = e.target.closest('[data-md-file]'), ag = e.target.closest('[data-agreement]');
    if (ed) { const d = myDocs.find((x) => x.id === ed.dataset.mdEdit); if (d) openMd(d.kind, d); }
    if (fl) openMemberFile({ unitId: profile.unit, recordId: fl.dataset.mdFile, fileId: fl.dataset.fid }, fl.textContent);
    if (ag) {
      const { F, db } = fb;
      const a = await F.getDoc(F.doc(db, 'memberAgreements', ag.dataset.agreement));
      if (a.exists() && a.data().pdf) openMemberFile({ agreementId: ag.dataset.agreement, fileId: a.data().pdf.id }, a.data().pdf.name);
    }
    if (del) {
      const { F, db } = fb;
      const d = myDocs.find((x) => x.id === del.dataset.mdDel);
      try {
        if (await guardedDelete(fb, { member: true, unitId: profile.unit, kind: 'Member document', title: `${profile.unit} ${d?.title || d?.kind || del.dataset.mdDel}`, data: { id: del.dataset.mdDel, ...(d || {}) },
          question: 'Withdraw this document? The upload is removed from your list (the committee keeps the files already received).' },
          () => F.deleteDoc(F.doc(db, 'units', profile.unit, 'memberDocs', del.dataset.mdDel)))) await loadMyDocs();
      } catch (err) { setMsg($('#md-msg'), errorText(err)); }
    }
  });
}

/* 3.23: the unit's membership transfer (what has been received) and the Society's lists with their formats */
let mtCases = [], mtLib = [];
async function loadMyTransfers() {
  const { F, db } = fb;
  const [lists, cases, lib] = await Promise.all([
    F.getDoc(F.doc(db, 'settings', 'transferChecklists')).then((d) => (d.exists() && d.data().death ? d.data() : DEFAULT_CHECKLISTS)).catch(() => DEFAULT_CHECKLISTS),
    F.getDocs(F.collection(db, 'units', profile.unit, 'transfers')).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))).catch(() => []),
    F.getDocs(F.collection(db, 'libraryDocs')).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((e) => !e.removed && e.file)).catch(() => [])]);
  mtCases = cases.filter((c) => c.status !== 'cancelled').sort((a, b) => String(b.startedOn || '').localeCompare(String(a.startedOn || '')));
  mtLib = lib;
  // 3.24: the blank form of each document (linked, or the bye-law form of the same key) and its guide
  const fmtBtn = (i, caseId = '') => { const le = libraryFor(i, lib);
    return i.letter && LETTERS[i.letter] ? `<button class="btn btn-small" type="button" data-mt-letter="${esc(i.letter)}" data-case="${esc(caseId)}">Print letter</button>`
      : le ? `<button class="btn btn-small" type="button" data-mt-lib="${esc(le.id)}">Blank form</button>` : /form|affidavit|undertaking|appendix|letter|application|resignation/i.test(i.name) ? '<span class="muted">Format from the office</span>' : ''; };
  const guide = (i, full) => { const le = libraryFor(i, lib), g = le ? guideOf(le) : FORMS[i.formKey];
    return g ? `<span class="sub mt-form">${esc(formLine(g))}</span>${full && g.use ? `<span class="sub">${esc(g.use)}</span>` : ''}` : ''; };
  $('#mt-cases').innerHTML = mtCases.map((c) => {
    const p = caseProgress(c), got = c.got || {};
    return `<div class="mt-case"><p><strong>${esc(TRANSFER_TYPES[c.type] || c.type)}</strong> — ${esc(c.from || '…')} → ${esc(c.to || '…')}.
      ${c.status === 'completed' ? `<span class="doc-pill ok">Completed ${ddmmyyyy(c.completedOn)}</span>` : `<span class="doc-pill">In progress: ${p.done} of ${p.total} received</span>`}
      ${c.resolutionOn ? `<span class="sub">Committee resolution ${ddmmyyyy(c.resolutionOn)}${c.resolutionRef ? `, ${esc(c.resolutionRef)}` : ''}${c.endorsedOn ? `; share certificate endorsed ${ddmmyyyy(c.endorsedOn)}` : ''}</span>` : ''}</p>
      <div class="table-scroll"><table><thead><tr><th scope="col">Document</th><th scope="col">Received</th><th scope="col">Scan</th><th scope="col">Format</th></tr></thead><tbody>
      ${(c.items || []).map((i) => { const g = got[i.id] || {}, files = (c.files || []).filter((x) => x.item === i.id);
        return `<tr><td>${esc(i.name)}${i.note ? `<span class="sub">${esc(i.note)}</span>` : ''}${guide(i, false)}</td>
        <td>${g.na ? '<span class="muted">Not needed</span>' : g.on ? `<span class="doc-pill ok">${ddmmyyyy(g.on)}</span>` : '<span class="doc-pill warn">Not yet</span>'}</td>
        <td>${files.map((x) => `<button class="file-link" type="button" data-mt-file="${esc(c.id)}" data-fid="${esc(x.id)}" title="${esc(x.name)}">📎 ${esc(shortName(x.name))}</button>`).join('<br>') || '—'}</td>
        <td>${fmtBtn(i, c.id)}</td></tr>`; }).join('')}
      </tbody></table></div></div>`;
  }).join('') || '<p class="small-note">No transfer is recorded for your unit. If your unit was bought, or inherited on a member’s death, and the share certificate is not yet in your name, please submit the documents in the list that applies below.</p>';
  $('#mt-lists').innerHTML = ['sale', 'death'].map((t) => {
    const L = lists[t] || DEFAULT_CHECKLISTS[t];
    return `<details class="mt-list"><summary>${esc(L.title)} — ${L.items.length} documents</summary>${L.intro ? `<p class="small-note">${esc(L.intro)}</p>` : ''}
      <ol>${L.items.map((i) => `<li><span>${esc(i.name)}${i.note ? ` <span class="muted">(${esc(i.note)})</span>` : ''}</span> ${fmtBtn(i)}${guide(i, true)}</li>`).join('')}</ol>
      <p class="small-note">Hand the signed documents to the Society office; the committee records each one here as it is received. All the bye-law forms, by what you want to do: <a href="#library">Library → Which forms do I need?</a></p></details>`;
  }).join('');
  mtLists = lists;
}
let mtLists = DEFAULT_CHECKLISTS;
function wireMyTransfers() {
  $('#my-transfers').addEventListener('click', async (e) => {
    const L = e.target.closest('[data-mt-letter]'), lb = e.target.closest('[data-mt-lib]'), fl = e.target.closest('[data-mt-file]');
    if (L) {
      const c = mtCases.find((x) => x.id === L.dataset.case);
      const type = c?.type || (Object.keys(mtLists).find((t) => mtLists[t].items?.some((i) => i.letter === L.dataset.mtLetter)) || 'sale');
      if (!openLetter(L.dataset.mtLetter, { unit: unitLabel(profile.unit), from: c?.from, to: c?.to || (type === 'death' ? profile.name : ''), eventDate: c?.eventDate, possessionDate: c?.possessionDate, deedNo: c?.deedNo, cert: c?.cert, items: c?.items || mtLists[type]?.items }))
        setMsg($('#mt-msg'), 'Allow pop-ups for this site to open the letter.');
    }
    if (lb) {
      const ent = mtLib.find((x) => x.id === lb.dataset.mtLib);
      setMsg($('#mt-msg'), 'Opening…', true);
      try {
        const r = await driveCall(fb, 'libraryFetch', { libraryId: ent.id, fileId: ent.file.id });
        const bin = atob(r.data), u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        await saveBlob(new Blob([u8], { type: r.mime }), r.name || ent.file.name);
        setMsg($('#mt-msg'), '');
      } catch (err) { setMsg($('#mt-msg'), errorText(err)); }
    }
    if (fl) openMemberFile({ unitId: profile.unit, record: 'transfers', recordId: fl.dataset.mtFile, fileId: fl.dataset.fid }, fl.textContent, $('#mt-msg'));
  });
}

/* 3.29: payments reported by the unit's members (paymentClaims), verified by the Treasurer / Accountant */
let pcList = [], pcNew = [], pcKeep = [], pcEdit = null;
const PC_STATUS = { submitted: 'Waiting for the Treasurer to check the bank', verified: 'Verified', rejected: 'Not found in the bank', query: 'More details needed', withdrawn: 'Withdrawn' };
async function loadPayClaims() {
  const { F, db } = fb, f = $('#pc-form');
  if (!f.date.value) f.date.value = todayIST();
  if (!f.paidBy.value) f.paidBy.value = profile.name || '';
  // Own reports, and (for those who see the unit's account) everyone's for the unit.
  const own = await F.getDocs(F.query(F.collection(db, 'paymentClaims'), F.where('uid', '==', fb.auth.currentUser.uid))).catch(() => ({ docs: [] }));
  const unit = profile.access !== 'basic' ? await F.getDocs(F.query(F.collection(db, 'paymentClaims'), F.where('unitId', '==', profile.unit))).catch(() => ({ docs: [] })) : { docs: [] };
  const map = new Map([...own.docs, ...unit.docs].map((d) => [d.id, { id: d.id, ...d.data() }]));
  pcList = [...map.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.submittedAt?.seconds || 0) - (a.submittedAt?.seconds || 0));
  if (profile.access !== 'basic' && f.billNo.options.length <= 1) {
    const bills = await F.getDocs(F.query(F.collection(db, 'bills'), F.where('unitId', '==', profile.unit))).catch(() => ({ docs: [] }));
    f.billNo.innerHTML = '<option value="">—</option>' + bills.docs.map((d) => d.data()).sort((a, b) => b.month.localeCompare(a.month)).slice(0, 12)
      .map((b) => `<option value="${esc(b.billNo)}">${esc(b.billNo)} – ${monthLabel(b.month)} (₹${fmt(b.total)})</option>`).join('');
  }
  renderPayClaims();
}
function renderPayClaims() {
  const me = fb.auth.currentUser.uid;
  $('#pc-rows').innerHTML = pcList.map((c) => {
    const mine = c.uid === me, open = mine && ['submitted', 'query'].includes(c.status);
    return `<tr><td>${ddmmyyyy(c.date)}</td><td class="num">${fmt(c.amount)}</td><td>${esc(c.mode)}${c.reference ? `<span class="sub">${esc(c.reference)}</span>` : ''}</td>
      <td>${esc(c.name || '')}${c.relation ? `<span class="sub">${esc(relationLabel(c.relation))}</span>` : ''}</td>
      <td><span class="pc-st ${esc(c.status)}">${esc(PC_STATUS[c.status] || c.status)}</span>${c.status === 'verified' ? `<span class="sub">Receipt ${esc(c.receiptNo || '')}${c.paymentId ? ` · <a href="print.html?receipt=${encodeURIComponent(c.paymentId)}" target="_blank" rel="noopener">View</a>` : ''}</span>` : ''}${c.decisionNote && c.status !== 'verified' ? `<span class="sub">${esc(c.decisionNote)}</span>` : ''}</td>
      <td>${(c.files || []).map((x) => `<button class="file-link" type="button" data-pc-file="${esc(c.id)}" data-fid="${esc(x.id)}" title="${esc(x.name)}">📎 Proof</button>`).join(' ')}
        ${open ? `<button class="btn btn-small" type="button" data-pc-edit="${esc(c.id)}">${c.status === 'query' ? 'Add details' : 'Change'}</button><button class="btn btn-small" type="button" data-pc-withdraw="${esc(c.id)}">Withdraw</button>` : ''}</td></tr>`;
  }).join('') || '<tr><td colspan="6" class="empty">No payments reported yet.</td></tr>';
}
function renderPcFiles() {
  $('#pc-file-list').innerHTML = pcKeep.map((x, i) => `<li class="${x.keep ? '' : 'removing'}"><span>${esc(x.name)}</span> <button class="btn-link" type="button" data-pc-keep="${i}">${x.keep ? 'Remove' : 'Keep'}</button></li>`).join('')
    + pcNew.map((x, i) => `<li><span>${esc(x.name)}</span> <span class="muted">new</span> <button class="btn-link" type="button" data-pc-drop="${i}">Remove</button></li>`).join('');
}
function pcReset() {
  const f = $('#pc-form');
  pcEdit = null; pcNew = []; pcKeep = [];
  f.reset(); f.date.value = todayIST(); f.paidBy.value = profile.name || '';
  $('#pc-save').textContent = 'Send to the Society'; $('#pc-cancel').hidden = true;
  renderPcFiles();
}
function wirePayClaims() {
  const f = $('#pc-form');
  $('#pc-files').addEventListener('change', (e) => {
    for (const x of e.target.files) {
      if (!/^image\/|^application\/pdf$/.test(x.type)) { setMsg(f, `${x.name}: only photos and PDF files.`); continue; }
      if (pcNew.length + pcKeep.filter((k) => k.keep).length >= 3) { setMsg(f, 'Up to 3 files.'); break; }
      pcNew.push(x);
    }
    e.target.value = '';
    renderPcFiles();
  });
  $('#pc-file-list').addEventListener('click', (e) => {
    const k = e.target.closest('[data-pc-keep]'), d = e.target.closest('[data-pc-drop]');
    if (k) { const x = pcKeep[Number(k.dataset.pcKeep)]; x.keep = !x.keep; }
    if (d) pcNew.splice(Number(d.dataset.pcDrop), 1);
    renderPcFiles();
  });
  $('#pc-cancel').addEventListener('click', pcReset);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = (k) => f[k].value.trim(), amount = Math.round(Number(v('amount')));
    if (!v('date') || v('date') > todayIST()) return setMsg(f, 'Give the date you paid (not a future date).');
    if (!(amount > 0)) return setMsg(f, 'Give the amount paid.');
    if (!/Cash/.test(v('mode')) && !v('reference')) return setMsg(f, 'Give the UTR / transaction or cheque number, so the Treasurer can find it in the bank statement.');
    const kept = pcKeep.filter((x) => x.keep).map(({ keep, ...x }) => x);
    if (!kept.length && !pcNew.length) return setMsg(f, 'Attach the proof: a screenshot of the transfer, the bank slip or the statement.');
    const { F, db } = fb;
    await busy($('#pc-save'), async () => {
      try {
        await loadDriveCfg(fb);
        if (pcNew.length && !driveReady()) throw new Error('The Society’s storage is not available just now; please try again later.');
        const added = [], label = plainUnit(profile.unit);
        for (let i = 0; i < pcNew.length; i++) {
          setMsg(f, `Uploading the proof ${i + 1} of ${pcNew.length}…`, true);
          const file = await prepareFile(pcNew[i]);
          const ext = (file.name.match(/\.(\w+)$/)?.[1] || (file.type === 'application/pdf' ? 'pdf' : 'jpg')).toLowerCase();
          const r = await driveCall(fb, 'memberUpload', { unitId: profile.unit, unitLabel: label, wing: wingOf(profile.unit), record: 'payment',
            name: `${label} payment ${v('date')} Rs ${amount} ${safeName(v('reference') || v('mode'), 40)} - ${safeName(file.name.replace(/\.\w+$/, ''), 40)}.${ext}`,
            mimeType: file.type, data: await toBase64(file), note: `Payment of Rs ${amount} on ${v('date')} reported by ${profile.name}` });
          added.push(r.file);
        }
        const data = { date: v('date'), amount, mode: v('mode'), reference: v('reference'), bank: v('bank'), paidBy: v('paidBy'), billNo: v('billNo'), note: v('note'), files: [...kept, ...added] };
        let id = pcEdit?.id;
        if (pcEdit) {
          await F.updateDoc(F.doc(db, 'paymentClaims', id), { ...data, status: 'submitted', round: (pcEdit.round || 1) + (pcEdit.status === 'query' ? 1 : 0), ...(pcEdit.status === 'query' ? { answer: v('note') } : {}), updatedAt: F.serverTimestamp() });
        } else {
          const ref = await F.addDoc(F.collection(db, 'paymentClaims'), { ...data, unitId: profile.unit, unit: label, uid: fb.auth.currentUser.uid, name: profile.name || '',
            relation: profile.relation || '', email: fb.auth.currentUser.email || profile.email || '', status: 'submitted', round: 1, submittedAt: F.serverTimestamp() });
          id = ref.id;
        }
        memberAudit(fb, meAs(), { action: pcEdit ? 'member.claimEdit' : 'member.claim', amount, refs: { claim: id },
          detail: `₹${amount} on ${v('date')} by ${v('mode')}${v('reference') ? `, ref. ${v('reference')}` : ''}${pcEdit?.status === 'query' ? ' (answer to the committee’s question)' : ''}${added.length ? `, ${added.length} file(s)` : ''}` });
        // The Society is told (and you get an acknowledgement); the report is saved either way.
        let mailed = true;
        try { await driveCall(fb, 'paymentClaim', { claimId: id }); } catch (err) { mailed = false; console.warn('payment report email', err); }
        pcReset();
        setMsg($('#pc-msg'), `Sent. The Treasurer will check the Society’s bank account and make the receipt.${mailed ? ' You will get an email.' : ''}`, true);
        await loadPayClaims();
      } catch (err) { setMsg(f, errorText(err)); }
    });
  });
  $('#pc-rows').addEventListener('click', async (e) => {
    const ed = e.target.closest('[data-pc-edit]'), wd = e.target.closest('[data-pc-withdraw]'), fl = e.target.closest('[data-pc-file]');
    if (fl) return openMemberFile({ claimId: fl.dataset.pcFile, fileId: fl.dataset.fid }, 'proof', $('#pc-msg'));
    if (ed) {
      const c = pcList.find((x) => x.id === ed.dataset.pcEdit), f2 = $('#pc-form');
      pcEdit = c; pcNew = []; pcKeep = (c.files || []).map((x) => ({ ...x, keep: true }));
      for (const k of ['date', 'amount', 'mode', 'reference', 'bank', 'paidBy', 'billNo', 'note']) if (f2[k]) f2[k].value = c[k] ?? '';
      if (c.status === 'query') f2.note.value = '';
      $('#pc-save').textContent = c.status === 'query' ? 'Send the details' : 'Save changes'; $('#pc-cancel').hidden = false;
      setMsg(f2, c.status === 'query' ? `The Treasurer asks: ${c.decisionNote || 'more details'}. Add them in the note and attach any proof.` : '', true);
      renderPcFiles(); f2.scrollIntoView({ behavior: 'smooth' });
    }
    if (wd) {
      const c = pcList.find((x) => x.id === wd.dataset.pcWithdraw);
      if (!confirm('Withdraw this payment report?')) return;
      try { await fb.F.updateDoc(fb.F.doc(fb.db, 'paymentClaims', c.id), { status: 'withdrawn', updatedAt: fb.F.serverTimestamp() });
        memberAudit(fb, meAs(), { action: 'member.claimWithdraw', amount: Number(c.amount), refs: { claim: c.id }, detail: `₹${c.amount} on ${c.date}` }); await loadPayClaims(); }
      catch (err) { setMsg($('#pc-msg'), errorText(err)); }
    }
  });
}

/** 3.40: the agreements this person has accepted, each opening as accepted (print.html?agreement=…). */
async function loadMySignedAgreements() {
  const list = await loadMyAgreements(fb, fb.auth.currentUser.uid);
  $('#my-ag-rows').innerHTML = list.map((x) => `<tr><td>${esc(istText(x.rec.acceptedAt))}</td><td>${esc(titleOf(x))}<span class="sub">${esc(KINDS[x.kind])}</span></td>
    <td>${esc(x.rec.version)}</td><td>${esc(x.rec.signedName || '')}</td>
    <td><a class="btn btn-small" href="print.html?agreement=${encodeURIComponent(`${x.kind}/${x.id}`)}" target="_blank" rel="noopener">View / print</a></td></tr>`).join('')
    || '<tr><td colspan="5" class="empty">No agreements accepted on the portal yet.</td></tr>';
}

async function loadAccount() {
  const { F, db } = fb;
  const unitId = profile.unit;
  await loadDriveCfg(fb).catch(() => null);
  loadMyDocs().catch((err) => console.warn('unit documents', err));
  loadMyTransfers().catch((err) => console.warn('transfers', err));
  loadPayClaims().catch((err) => console.warn('payment reports', err));
  loadMySignedAgreements().catch((err) => console.warn('signed agreements', err));
  loadInterestInfo().catch((err) => console.warn('interest info', err));
  $('#account-unit').textContent = unitLabel(unitId);
  // 4.10.0: one Gmail, several units: choose which unit's account to see; ask for another unit.
  const mine = unitsOf(profile);
  $('#unit-switch').hidden = mine.length < 2;
  $('#unit-switch-sel').innerHTML = mine.map((u) => `<option value="${esc(u)}">${esc(unitLabel(u))}</option>`).join('');
  $('#unit-switch-sel').value = unitId;
  renderMoreUnits();
  loadMemberMeetings({ fb, user: fb.auth.currentUser, box: $('#member-meetings'), who: meAs }).catch((err) => console.warn('meetings', err));   // 4.13.0
  $('#account-name').textContent = `${profile.name} · ${relationLabel(profile.relation)}`;
  $('#account-email').textContent = (fb.auth.currentUser?.email || profile.email) ? `Signed in as ${fb.auth.currentUser?.email || profile.email}` : '';   // 4.0.6
  // Access 'basic' (set by the committee, e.g. for a caretaker): Society accounts and documents only.
  const basic = profile.access === 'basic';
  $('#account-money').hidden = basic;
  $('#account-basic').hidden = !basic;
  if (basic) {
    $('#account-basic').textContent = `The bills, receipts and balance of ${unitLabel(unitId)} are shown to the owner’s side; if you need them (for example to pay maintenance), ask the committee to give you access to the unit account. The Society’s accounts and documents are shown on application, below.`;
    audits = seesAccounts() ? await loadAuditYears(fb).catch(() => []) : [];
    await loadSocietyAccounts().catch((err) => console.warn('Society accounts unavailable', err));
    return;
  }

  const [unitSnap, billSnap, paySnap, ledgerSnap, histSnap] = await Promise.all([
    F.getDoc(F.doc(db, 'units', unitId)).catch(() => null),
    F.getDocs(F.query(F.collection(db, 'bills'), F.where('unitId', '==', unitId))),
    F.getDocs(F.query(F.collection(db, 'payments'), F.where('unitId', '==', unitId))),
    F.getDocs(F.collection(db, 'units', unitId, 'ledger')),
    F.getDoc(F.doc(db, 'units', unitId, 'history', 'tally')).catch(() => null)
  ]);
  const unit = unitSnap?.exists() ? unitSnap.data() : dues.units.find((u) => u.id === unitId);
  const balance = unit?.balance ?? unit?.owner ?? null;

  $('#account-summary').innerHTML = `
    <div><dt>Balance today (₹)</dt><dd>${ownerCell(balance)}</dd></div>
    <div><dt>Builder pending maintenance (₹)</dt><dd>${unit?.bpm ? fmt(unit.bpm) : '—'}</dd></div>`;

  const bills = billSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.month.localeCompare(a.month));
  // 4.12.0: demand bills from the committee (dues, and the penal interest that will be charged if not paid)
  const dSnap = await F.getDocs(F.query(F.collection(db, 'demandBills'), F.where('unitId', '==', unitId))).catch(() => ({ docs: [] }));
  const demands = dSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.billDate).localeCompare(String(a.billDate)));
  // 4.17.0: separate lift electricity bills (in the unit's account like a maintenance bill)
  const lSnap = await F.getDocs(F.query(F.collection(db, 'liftBills'), F.where('unitId', '==', unitId))).catch(() => ({ docs: [] }));
  const liftBills = lSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.billDate).localeCompare(String(a.billDate)));
  $('#account-bills').innerHTML = liftBills.map((b) => `<tr>
    <td>${esc(b.billNo)}<span class="flag"> Lift electricity</span></td><td>${ddmmyyyy(b.billDate)}</td><td>${ddmmyyyy(b.payBy)}</td>
    <td class="num">${money(b.amount, { slash: false })}</td>
    <td><a href="print.html?liftbill=${encodeURIComponent(b.id)}" target="_blank" rel="noopener">View / download</a></td></tr>`).join('') + demands.map((d) => `<tr class="demand-row">
    <td>${esc(d.billNo)}<span class="flag"> Demand bill</span></td><td>${ddmmyyyy(d.billDate)}</td><td>${ddmmyyyy(d.payBy)}</td>
    <td class="num">${money(d.dues, { slash: false })}${d.interest?.total ? `<br><small class="flag">+ ₹${money(d.interest.total, { slash: false })} interest if not paid by ${ddmmyyyy(d.payBy)}</small>` : ''}</td>
    <td><a href="print.html?demand=${encodeURIComponent(d.id)}" target="_blank" rel="noopener">View / download</a></td></tr>`).join('') + bills.map((b) => `<tr>
    <td>${esc(b.billNo)}</td><td>${monthLabel(b.month)}</td><td>${ddmmyyyy(b.dueDate)}</td>
    <td class="num">${money(b.total, { slash: false })}</td>
    <td><a href="print.html?bill=${encodeURIComponent(b.id)}" target="_blank" rel="noopener">View / download</a></td></tr>`).join('')
    || '<tr><td colspan="5" class="empty">No bills yet.</td></tr>';

  const pays = paySnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.date.localeCompare(a.date));
  $('#account-receipts').innerHTML = pays.map((p) => `<tr>
    <td>${esc(p.receiptNo)}${p.status === 'cancelled' ? ' <span class="flag">Cancelled</span>' : ''}</td><td>${ddmmyyyy(p.date)}</td><td>${esc(p.mode)}</td>
    <td class="num">${fmt(p.amount)}</td>
    <td><a href="print.html?receipt=${p.id}" target="_blank" rel="noopener">View / download</a></td></tr>`).join('')
    || '<tr><td colspan="5" class="empty">No payments recorded yet.</td></tr>';

  const liveEntries = ledgerSnap.docs.map((d) => d.data())
    .sort((a, b) => a.date.localeCompare(b.date) || ((a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0)));
  // Full history: 2011-12 to 2017-18 (past committee's receipts, balanced to the audited figures each 31 March),
  // then the Society's Tally ledger up to 30 Sep 2026, then these accounts.
  // 3.18: the full audit file (every unit's year-end dues) only with the committee's permission; otherwise this unit's
  // own audited year-end figures, prepared by the committee from the same file.
  audits = seesAccounts() ? await loadAuditYears(fb).catch(() => []) : [];
  if (!audits.length) audits = await ownAuditHistory(unitId).catch(() => []);
  const oldReceipts = await loadPastReceipts(fb, unitId).catch(() => []);
  const entries = mergeLedger(liveEntries, histSnap?.exists() ? histSnap.data() : null, preLedger(unitId, audits, oldReceipts));
  const cr = (v) => (v < 0 ? `<span class="amt-credit">${fmt(-v)} Cr</span>` : fmt(v));
  $('#account-years').innerHTML = yearEndRows(unitId, audits, entries, todayIST()).map((r) => `<tr>
    <td>${esc(r.fy)}</td><td>${ddmmyyyy(r.asOn)}</td><td>${esc(r.name)}</td><td>${esc(r.source)}${r.note ? ` <small class="muted">${esc(r.note)}</small>` : ''}</td>
    <td class="num">${r.amount == null ? '—' : cr(r.amount)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No year-end figures yet.</td></tr>';
  loadSocietyAccounts().catch((err) => console.warn('Society accounts unavailable', err));
  let bal = 0;
  $('#account-ledger').innerHTML = entries.map((e) => {
    bal += (e.debit || 0) - (e.credit || 0);
    return `<tr${e.kind === 'memo' ? ' class="muted"' : ''}><td>${ddmmyyyy(e.date)}</td><td>${esc(ledgerText(e))}</td><td>${esc(e.receipt || '')}</td>
      <td class="num">${e.debit ? fmt(e.debit) : ''}</td><td class="num">${e.credit ? fmt(e.credit) : ''}</td>
      <td class="num">${bal < 0 ? `<span class="amt-credit">${fmt(-bal)} Cr</span>` : fmt(bal)}</td></tr>`;
  }).join('') || '<tr><td colspan="6" class="empty">No account entries yet.</td></tr>';
}

/* ---------- Society accounts (audited years) and documents, for approved members ---------- */

let audits = [], docs = [];
const inr = (n) => (n == null ? '—' : fmt(n));

function stmt(title, groups, totalLabel, total) {
  return `<div class="table-scroll"><table class="stmt"><thead><tr><th scope="col">${esc(title)}</th><th scope="col" class="num">₹</th></tr></thead><tbody>
    ${groups.map((g) => `<tr class="grp"><td>${esc(g.group)}</td><td class="num">${inr(g.total)}</td></tr>
      ${g.items.filter((i) => i.amount).map((i) => `<tr class="item"><td>${esc(i.name)}</td><td class="num">${inr(i.amount)}</td></tr>`).join('')}`).join('')}
    </tbody><tfoot><tr><td>${esc(totalLabel)}</td><td class="num">${inr(total)}</td></tr></tfoot></table></div>`;
}

function renderYear(fy) {
  const a = audits.find((x) => x.fy === fy);
  if (!a) return;
  const ie = a.incomeExpenditure, bs = a.balanceSheet;
  const doc = docs.find((d) => d.fy === fy && /audit/i.test(`${d.category} ${d.title}`));
  $('#sa-body').innerHTML = `
    <dl class="dues-summary">
      <div><dt>Audit class</dt><dd>${esc(a.auditClass)}</dd></div>
      <div><dt>Income (₹)</dt><dd>${inr(a.income)}</dd></div>
      <div><dt>Expenditure (₹)</dt><dd>${inr(a.expenditure)}</dd></div>
      <div><dt>Surplus (₹)</dt><dd class="credit">${inr(a.surplus)}</dd></div>
      <div><dt>Members’ dues on 31 March (₹)</dt><dd class="due">${inr(a.debtors.members)}</dd></div>
      <div><dt>Builder pending (₹)</dt><dd>${inr(a.debtors.builderPending)}</dd></div>
    </dl>
    <p class="muted small-note">Audited by ${esc(a.auditor.name)}, ${esc(a.auditor.role)}; report dated ${ddmmyyyy(a.reportDate)}. Annual general meeting ${ddmmyyyy(a.agmDate)}; ${a.committeeMeetings} committee meetings in the year.
      ${doc ? `<button class="btn-link" type="button" data-sa-doc="${esc(doc.id)}">Open the full audit report</button>` : ''}</p>
    ${a.notes.length ? `<details class="glossary"><summary>Notes on this year’s file</summary><ul>${a.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></details>` : ''}
    <div class="stmt-pair">
      ${ie ? stmt('Expenditure', ie.expenditure, 'Surplus', a.surplus) + stmt('Income', ie.income, 'Total income', a.income)
        : `<p class="muted">The income &amp; expenditure statement is not in this year’s file; the surplus of ₹ ${inr(a.surplus)} is from the balance sheet.</p><div></div>`}
    </div>
    <details class="glossary mt-sm"><summary>Balance sheet on ${ddmmyyyy(a.to)} (total ₹ ${inr(bs.total)})</summary>
      <div class="stmt-pair">${stmt('Liabilities', bs.liabilities, 'Total', bs.total)}${stmt('Assets', bs.assets, 'Total', bs.total)}</div></details>
    <details class="glossary"><summary>Auditor’s remarks</summary><p>${esc(a.overall)}</p><ul>${[...a.compliance, ...a.suggestions].map((c) => `<li>${esc(c)}</li>`).join('')}</ul></details>
    ${siteShow.auditCommittee === true && a.committee?.length ? `<details class="glossary"><summary>Managing committee</summary><ul>${a.committee.map((c) => `<li>${esc(c.role)}: ${esc(c.name)} (${esc(c.unitId.replace('-', ' '))})</li>`).join('')}</ul></details>` : ''}`;
}

/** 3.18: may this member see the Society's accounts and documents (given by the committee, until a date if set)? */
function seesAccounts() {
  const until = profile?.accountsUntil?.toDate ? profile.accountsUntil.toDate() : null;
  return profile?.societyAccounts === true && (!until || until > new Date());
}

/** This unit's audited year-end figures (units/{id}/history/audited), shaped like the audit years the ledger uses. */
async function ownAuditHistory(unitId) {
  const { F, db } = fb;
  const snap = await F.getDoc(F.doc(db, 'units', unitId, 'history', 'audited'));
  if (!snap.exists()) return [];
  return (snap.data().years || []).map((y) => ({ fy: y.fy, to: y.to, duesComplete: Boolean(y.complete),
    dues: y.listed ? [{ unitId, name: y.name || '', amount: y.amount }] : [] }));
}

/* ---------- applications to view the Society's accounts (3.18) ---------- */
const WHAT_TEXT = { accounts: 'The Society’s audited accounts, and expenses with their vouchers', allDues: 'Maintenance amounts of all units',
  records: 'Copies of the Society’s records (Section 32(2) of the MCS Act, 1960)' };
// 4.2.0: requests for copies of records go through the fee before the copies are given
const OPEN = ['pending', 'feeAsked', 'feePaid'];
const isRecords = (r) => (r.what || []).includes('records');
const inr0 = (n) => `₹ ${Number(n || 0).toLocaleString('en-IN')}`;
const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
let myRequests = [];
/** 3.42: what the committee shows on member pages (public/site.show; hidden until ticked in Accounts → Website). */
let siteShow = {};
async function loadSiteShow() {
  const s = await fb.F.getDoc(fb.F.doc(fb.db, 'public', 'site')).catch(() => null);
  siteShow = s?.exists() ? s.data().show || {} : {};
}
async function loadAccessRequests() {
  const { F, db } = fb;
  const box = $('#sa-request'), form = $('#sa-req-form');
  // 4.2.2: the applications box is shown only when the committee turns it on (Website → Show on the website)
  if (siteShow.applications !== true) { box.hidden = true; return; }
  // without the option, “all units” counts as given: it can't be asked for (a member already given it keeps it)
  const optAll = siteShow.allDuesOption === true, hasAll = profile.seeAllDues === true || !optAll, hasAcc = seesAccounts();
  $('#sa-intro-alldues').hidden = !optAll;
  const snap = await F.getDocs(F.query(F.collection(db, 'accessRequests'), F.where('uid', '==', fb.auth.currentUser.uid))).catch(() => ({ docs: [] }));
  myRequests = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.id.localeCompare(a.id));
  const waiting = myRequests.find((r) => r.status === 'pending' && !isRecords(r));
  const recOpen = myRequests.find((r) => isRecords(r) && OPEN.includes(r.status));
  box.hidden = false;
  $('#sa-request-intro').hidden = hasAcc;
  $('#sa-request-title').textContent = hasAcc ? 'Applications for more access' : 'Society accounts';
  const when = (t) => (t?.toDate ? t.toDate().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'just now');
  $('#sa-req-list-wrap').hidden = !myRequests.length;
  $('#sa-req-list').innerHTML = myRequests.map((r) => {
    const st = isRecords(r) ? recordsStatus(r, when) : r.status === 'approved' ? `<span class="sa-status ok">Approved</span> by ${esc(r.decidedByName || '')}${r.decidedRole ? `, ${esc(r.decidedRole)}` : ''}, ${when(r.decidedAt)}${r.until ? `<br><small class="muted">Until ${when(r.until)}</small>` : ''}${r.granted && r.granted.length < r.what.length ? `<br><small class="muted">Given: ${esc(r.granted.map((w) => WHAT_TEXT[w]).join('; '))}</small>` : ''}`
      : r.status === 'rejected' ? `<span class="sa-status no">Not approved</span> by ${esc(r.decidedByName || '')}${r.decidedRole ? `, ${esc(r.decidedRole)}` : ''}, ${when(r.decidedAt)}${r.reason ? `<br><small>${esc(r.reason)}</small>` : ''}`
      : r.status === 'withdrawn' ? '<span class="sa-status wait">Withdrawn</span>'
      : '<span class="sa-status wait">Waiting for the decision</span>';
    return `<tr><td>${when(r.at)}</td><td>${esc(r.what.map((w) => WHAT_TEXT[w]).join('; '))}${r.records ? `<br><small>${esc(r.records)}</small>` : ''}<br><small class="muted">${esc(r.purpose)}</small></td><td>${st}</td>
      <td>${r.status === 'pending' || (isRecords(r) && r.status === 'feeAsked') ? `<button class="btn btn-small" type="button" data-sa-withdraw="${esc(r.id)}">Withdraw</button>` : ''}</td></tr>`;
  }).join('');
  // Only what isn't given yet can be asked for, one application of each kind at a time; copies of records may be
  // asked for again once the last request is finished.
  const accOff = hasAcc || Boolean(waiting), allOff = hasAll || Boolean(waiting), recOff = Boolean(recOpen);
  form.hidden = accOff && allOff && recOff;
  $('[name=what][value=accounts]', form).closest('label').hidden = accOff;
  $('[name=what][value=allDues]', form).closest('label').hidden = allOff;
  $('[name=what][value=records]', form).closest('label').hidden = recOff;
  $('[name=what][value=accounts]', form).checked = !accOff;
  $('[name=what][value=allDues]', form).checked = false;
  $('[name=what][value=records]', form).checked = false;
  $('#sa-records-wrap').hidden = true;
}
/** 4.2.0: where a request for copies of records stands, for the member. */
function recordsStatus(r, when) {
  const by = r.stepByName || r.decidedByName ? ` by ${esc(r.stepByName || r.decidedByName)}${r.stepRole || r.decidedRole ? `, ${esc(r.stepRole || r.decidedRole)}` : ''}` : '';
  if (r.status === 'pending') return '<span class="sa-status wait">Waiting for the committee to tell the fee</span>';
  if (r.status === 'feeAsked') return `<span class="sa-status wait">Fee to pay: ${inr0(r.feeAmount)}</span>${r.feeNote ? `<br><small>${esc(r.feeNote)}</small>` : ''}<br><small class="muted">Copies are given within one month of paying the fee${by ? `; asked${by}` : ''}.</small>`;
  if (r.status === 'feePaid') return `<span class="sa-status wait">Fee paid on ${ddmm(r.feePaidOn)}${r.feeReceipt ? ` (receipt ${esc(r.feeReceipt)})` : ''}</span><br><small>Copies due by ${ddmm(r.furnishBy)}</small>`;
  if (r.status === 'approved') {
    const n = (r.grantedDocs || []).length;
    return `<span class="sa-status ok">Copies given</span>${by}, ${when(r.decidedAt)}${n ? `<br><small>${n} document${n === 1 ? '' : 's'} on this page${r.until ? `, until ${when(r.until)}` : ''}</small>` : ''}${r.paperNote ? `<br><small>${esc(r.paperNote)}</small>` : ''}`;
  }
  if (r.status === 'rejected') return `<span class="sa-status no">Not approved</span>${by}, ${when(r.decidedAt)}${r.reason ? `<br><small>${esc(r.reason)}</small>` : ''}`;
  return '<span class="sa-status wait">Withdrawn</span>';
}
async function sendAccessRequest(e) {
  e.preventDefault();
  const form = e.currentTarget, { F, db } = fb, user = fb.auth.currentUser;
  const what = $$('[name=what]:checked', form).filter((c) => !c.closest('label').hidden).map((c) => c.value);
  const purpose = form.purpose.value.trim(), records = form.records.value.trim();
  if (!what.length) return setMsg(form, 'Tick what you would like to see.');
  if (what.includes('records') && records.length < 5) return setMsg(form, 'Write which records you need copies of.');
  if (purpose.length < 10) return setMsg(form, 'Write the purpose in a few words (at least 10 letters).');
  if (!form.declare.checked) return setMsg(form, 'Please tick the confidentiality line.');
  const btn = $('button[type=submit]', form);
  btn.disabled = true;
  // copies of records are a request of their own (it goes through the fee); the rest one application
  const groups = [what.filter((w) => w !== 'records'), what.filter((w) => w === 'records')].filter((g) => g.length);
  const ids = groups.map((g, i) => `${user.uid}_${Date.now() + i}`);
  try {
    for (let i = 0; i < groups.length; i++) {
      await F.setDoc(F.doc(db, 'accessRequests', ids[i]), { uid: user.uid, unit: profile.unit, name: profile.name, email: profile.email, mobile: profile.mobile,
        relation: profile.relation || '', what: groups[i], purpose, ...(groups[i][0] === 'records' ? { records } : {}), status: 'pending', at: F.serverTimestamp() });
    }
    memberAudit(fb, meAs(), { action: 'member.access', refs: { request: ids.join(' ') }, detail: `${what.join(', ')}${purpose ? `: ${purpose}` : ''}` });
    form.reset();
    setMsg(form, '');
    await loadAccessRequests();
    const note = $('#sa-request .sa-sent') || Object.assign(document.createElement('p'), { className: 'form-msg ok sa-sent' });
    note.textContent = 'Application sent. The Chairman, Treasurer or Accountant will decide it; you will get an email.';
    $('#sa-req-list-wrap').after(note);
    // Email to the Society with an acknowledgement to the member (Drive script version 7); noted on the application.
    try {
      await loadDriveCfg(fb);
      if (driveReady()) {
        for (const id of ids) {
          const r = await driveCall(fb, 'accessRequest', { requestId: id });
          await F.updateDoc(F.doc(db, 'accessRequests', id), { mailed: Boolean(r.emailed), mailNote: '' });
        }
      }
    } catch (err) {
      console.warn('access request email', err);
      ids.forEach((id) => F.updateDoc(F.doc(db, 'accessRequests', id), { mailed: false, mailNote: String(errorText(err)).slice(0, 300) }).catch(() => {}));
    }
  } catch (err) { setMsg(form, errorText(err)); }
  finally { btn.disabled = false; }
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-sa-withdraw]');
  if (!b || !confirm('Withdraw this application?')) return;
  const { F, db } = fb;
  try { await F.updateDoc(F.doc(db, 'accessRequests', b.dataset.saWithdraw), { status: 'withdrawn', decidedAt: F.serverTimestamp() });
    memberAudit(fb, meAs(), { action: 'member.accessWithdraw', refs: { request: b.dataset.saWithdraw } }); await loadAccessRequests(); await loadMyRecords(); }
  catch (err) { alert(errorText(err)); }
});

/* ---------- 4.1.0: the Society's expenses (register), for members given the Society's accounts ---------- */
let mxRows = [], mxState = {};
async function loadMemberExpenses() {
  const { F, db } = fb;
  mxRows = (await F.getDocs(F.query(F.collection(db, 'expenses'), F.where('status', '==', 'approved')))).docs.map((d) => ({ id: d.id, ...d.data() }));
  $('#mx-wrap').hidden = !mxRows.length;
  if (!mxRows.length) return;
  const heads = [...new Set(mxRows.map((e) => e.category).filter(Boolean))].sort();
  $('#mx-head').innerHTML = `<option value="">All heads</option>${heads.map((h) => `<option>${esc(h)}</option>`).join('')}`;
  renderMx();
}
const mxFilters = () => ({ head: $('#mx-head').value, mode: $('#mx-mode').value, q: $('#mx-q').value });
function renderMx() {
  $('#mx-body').innerHTML = registerHTML(filterRows(mxRows, mxFilters()), mxState, { today: todayIST(), canOpen: 'files' });
}
function wireMemberExpenses() {
  ['#mx-head', '#mx-mode'].forEach((s) => $(s).addEventListener('change', renderMx));
  $('#mx-q').addEventListener('input', renderMx);
  $('#mx-body').addEventListener('click', async (ev) => {
    const go = ev.target.closest('[data-reg-go]');
    if (go) {
      const [k, v] = go.dataset.regGo.split(':');
      mxState = k === 'all' ? {} : k === 'fy' ? { fy: v } : k === 'month' ? { fy: fyOf(`${v}-01`), month: v } : { fy: fyOf(v), month: v.slice(0, 7), day: v };
      renderMx();
      return;
    }
    const o = ev.target.closest('[data-reg-open]');
    if (!o) return;
    const e = mxRows.find((x) => x.id === o.dataset.regOpen);
    for (const f of [...(e?.files || []), ...(e?.payFiles || [])]) await openMemberFile({ expenseId: e.id, fileId: f.id }, f.name, $('#mx-msg'));
  });
  $('#mx-csv').addEventListener('click', () => {
    const s = mxState;
    const list = filterRows(mxRows, mxFilters()).filter((e) => (!s.fy || fyOf(e.date) === s.fy) && (!s.month || e.date.startsWith(s.month)) && (!s.day || e.date === s.day));
    saveBlob(new Blob(['\uFEFF' + registerCsv(list)], { type: 'text/csv' }), `society-expenses-${s.day || s.month || (s.fy ? `FY${s.fy}` : 'all-years')}.csv`).catch((err) => setMsg($('#mx-msg'), errorText(err)));
  });
}

/* ---------- 4.2.0: copies of the Society's records given to the member (Section 32(2)) ---------- */
function grantedDocIds() {
  const g = profile?.docGrants || {}, now = new Date();
  return Object.keys(g).filter((id) => g[id] === true || (g[id]?.toDate && g[id].toDate() > now));
}
async function loadMyRecords() {
  const { F, db } = fb, ids = grantedDocIds(), g = profile?.docGrants || {};
  const got = await Promise.all(ids.map((id) => F.getDoc(F.doc(db, 'archiveDocs', id)).then((s) => (s.exists() ? { id, ...s.data() } : null)).catch(() => null)));
  docs = got.filter(Boolean);
  $('#my-records').hidden = !docs.length;
  const until = (id) => (g[id] === true ? 'No end date' : g[id]?.toDate ? g[id].toDate().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
  $('#my-records-rows').innerHTML = docs.map((d) => `<tr><td>${esc(d.title)}${d.note ? `<br><small class="muted">${esc(d.note)}</small>` : ''}</td><td>${esc(d.fy || '')}</td><td class="num">${d.pages || ''}</td>
    <td>${esc(until(d.id))}</td><td><button class="btn btn-small" type="button" data-sa-doc="${esc(d.id)}">Open</button></td></tr>`).join('');
}

async function loadSocietyAccounts() {
  await loadSiteShow();
  loadAccessRequests().catch((err) => console.warn('access requests', err));
  await loadMyRecords().catch((err) => console.warn('records', err));
  if (!seesAccounts()) { $('#society-accounts').hidden = true; return; }
  await loadMemberExpenses().catch((err) => console.warn('expenses', err));
  // 4.19.0: the Society's fixed deposits
  const dps = await fb.F.getDocs(fb.F.collection(fb.db, 'deposits')).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))).catch(() => []);
  $('#dp-wrap').hidden = !dps.length;
  if (dps.length) $('#dp-member').innerHTML = depositsHTML(dps, { masked: true, today: todayIST() });
  if (!audits.length && !mxRows.length && !dps.length) return;
  $('#society-accounts').hidden = false;
  if (audits.length) {
    const sel = $('#sa-year');
    sel.innerHTML = [...audits].reverse().map((a) => `<option value="${esc(a.fy)}">${esc(a.fy)}</option>`).join('');
    sel.onchange = () => renderYear(sel.value);
    renderYear(sel.value);
    $('#sa-trend').innerHTML = audits.map((a) => `<tr><td>${esc(a.fy)}</td><td>${esc(a.auditClass)}</td><td class="num">${inr(a.income)}</td><td class="num">${inr(a.expenditure)}</td>
      <td class="num">${inr(a.surplus)}</td><td class="num">${inr(a.debtors.members)}</td></tr>`).join('');
  } else {
    $('#sa-year').closest('label').hidden = true;
  }
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-sa-doc]');
  if (!b) return;
  const d = docs.find((x) => x.id === b.dataset.saDoc);
  if (!d) return;
  const msg = $('#my-records-msg');
  if (inApp) {
    try { await saveBlob(await archiveBlob(fb, d), `${d.title}.pdf`); msg.textContent = ''; }
    catch (err) { msg.className = 'form-msg'; msg.textContent = errorText(err); }
    return;
  }
  const win = window.open('', '_blank');
  if (win) win.document.write(`<p style="font:16px system-ui;padding:2rem">Opening ${esc(d.title)}…</p>`);
  try {
    const url = await openArchiveDoc(fb, d);
    if (win) win.location.href = url;
    else { const a = document.createElement('a'); a.href = url; a.download = `${d.title}.pdf`; a.click(); }
    setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
    msg.textContent = '';
  } catch (err) { if (win) win.close(); msg.className = 'form-msg'; msg.textContent = errorText(err); }
});

// 3.36: sortable tables (click a column heading)
enableTableSort(document.getElementById('main') || document.body);
