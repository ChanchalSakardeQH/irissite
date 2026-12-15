// 4.2.1: a small "?" beside the buttons that change the Society's accounts and money records, explaining what each
// does, what it changes and whether it can be undone; and the confirmation (with the reason) asked before approving.
const $ = (s, el = document) => el.querySelector(s);

/** Selector of a button → [title, what it does]. Only buttons found on the page get a "?". */
export const HELP = {
  // Bills
  '#gen-form button[type=submit]': ['Make draft bills for review', 'Works out the month’s maintenance bill for every unit that has none yet (the charges in Settings, the arrears brought forward, interest, the extra charge) and keeps it as a draft for review. Members see nothing until the Accountant, Treasurer and Chairman approve it and the Website administrator publishes it. Make another version to compare different ways of working it out.'],
  '[data-br=approve]': ['Approve', 'Approves this draft as your post (Accountant, Treasurer or Chairman), with a reason. When all have approved, an email with the bills goes to the Society’s address.'],
  '[data-br=ret]': ['Return for changes', 'Sends the draft back with your comments. It stays on record but can no longer be published; make a new version with the changes.'],
  '[data-br=discard]': ['Discard', 'Marks the draft as not to be used, with a reason. It stays on record.'],
  '[data-br=mail]': ['Send the email to the Society', 'Emails the approved bills (with a CSV of every unit) to the Society’s own address, from the Society’s Google account. Publishing is possible after it.'],
  '[data-br=publish]': ['Publish to the members', 'Website administrator only, after all the approvals and the email: the bills go into each unit’s account (ledger and balance) as approved; the arrears are as on now. Other versions of the month are marked not used.'],
  '#br-compare': ['Compare', 'Shows, unit by unit, how this version differs from another version of the month or from the bills already published (e.g. last month’s).'],
  '#pi-form button[type=submit]': ['Work out interest', 'Calculates interest on each unit’s arrears for the months chosen, at the rates in Settings → Interest (as the bye-laws set). Nothing is charged yet: review the list, download it if needed, then “Add to the bills”.'],
  '#pi-add': ['Add to the bills', 'Puts the interest just worked out on the next bills, as an interest line for each unit, and keeps the calculation with a number (INT/year/no.) and a copy in the Society’s records. Unpaid interest of each unit goes up when the bills are made.'],
  '#pi-recount': ['Check unpaid interest', 'Works out each unit’s unpaid interest again from its ledger (interest billed less interest paid) and shows where the stored figure differs, to correct.'],
  '#ch-save': ['Add the charges', 'Adds a one-off charge (for example a legal fee or a repair recovery) to the units chosen. The charges wait as “to recover” and go on each unit’s next bill; until then they can be cancelled.'],
  '#nt-save': ['Prepare the notices', 'Prepares demand notices for the units with dues above the amount chosen, with the arrears and interest on the date chosen, to print or send. Nothing in the accounts changes.'],
  '#wd-check': ['Withdraw the latest month’s bills', 'Only for bills made but not yet sent to members. Lists what would be removed; withdrawing then removes the bills, their ledger entries and the month’s interest, puts balances back, keeps a full copy in the Recycle Bin and records it with your reason. Not possible after a receipt dated on or after the bills.'],
  // Payments and bank
  '#pay-form button[type=submit]': ['Save payment and create receipt', 'Records money received from a unit and makes its receipt with the next receipt number. The unit’s balance goes down (unpaid interest is settled first, then the dues). A receipt is never deleted: a wrong one is cancelled with a reason and the balance is put back.'],
  '#pcl-verify': ['Verify and make the receipt', 'For a payment a member reported: check it against the bank (the amount, date and reference), then this makes the receipt as if recorded at the office and tells the member. Asks for your confirmation.'],
  '#bank-read': ['Read the SMS', 'Reads the bank’s SMS pasted here (or a statement) into the bank book: each credit or debit with its date, amount and particulars. Nothing in the units’ accounts changes until an entry is linked to a receipt or an expense.'],
  '#bank-linkall': ['Link all ✓', 'Links each bank entry that has exactly one sure match (marked ✓: the cheque or reference number agrees) with its receipt or expense. Entries in doubt are left for you to link by hand.'],
  // Units and unit file
  '#uf-pay': ['Record a payment', 'Records money received from this unit and makes its receipt. The balance goes down; the receipt can later be cancelled with a reason, never deleted.'],
  '#uf-edit': ['Edit unit details / add correction', 'Changes the unit’s details, or adds a correction to its account (an amount owed or credited, with the reason). Each correction is a ledger entry with who made it and why, in the activity trail.'],
  '#adj-form button[type=submit]': ['Add correction', 'Adds an entry to this unit’s ledger: a debit (more owed) or a credit (less owed) with the reason. The balance changes at once; the entry stays in the ledger and the activity trail.'],
  '#pr-add': ['Add a receipt from the book', 'For a receipt written in the receipt book but not yet in the accounts: records it with its original number and date. The balance goes down.'],
  '#dup-print': ['Print duplicate receipts', 'Prints copies of receipts already made, marked DUPLICATE. Nothing in the accounts changes.'],
  // Expenses
  '#exd-approve': ['Approve', 'Accepts this expense into the Society’s accounts: it gets a voucher number (EXP/year/no.), its bill files move to the Approved folder, and it counts in reports. You are asked to confirm and give the reason. The person who submitted it cannot approve it.'],
  '#exd-approve-all': ['Approve all on this sheet', 'Approves every waiting line of this bill sheet at once, with consecutive voucher numbers. You are asked to confirm and give the reason.'],
  '#exd-reject': ['Reject', 'Returns the expense with your reason; it does not count in the accounts. Its bill files move to the Rejected folder.'],
  '#exd-pay': ['Record payment', 'Records how and when the Society paid this approved expense (cash, cheque, UPI or bank), with a proof if you have one. Shown in “Payments made” and matched with the bank book.'],
  '#exd-lift-go': ['Add to members’ bills', 'Recovers this lift expense from the members of the lift or wing chosen: each unit’s share waits as a charge and goes on their next bill.'],
  '#exs-new-advance': ['Give an advance', 'Records cash given in advance to a staff member or committee member for Society work. It is settled later against the bills they submit.'],
  '#exr-drive': ['Save to Society records', 'Saves this monthly report as a PDF in the Society’s records (Reports folder of that month).'],
  '#cb-save': ['Save this page', 'Records each line of this cash book page as an approved expense marked “cash book”, with the page scan and each voucher’s scan. Missing vouchers go to “Vouchers to collect”. One entry for the page goes in the activity trail; lines can be corrected or deleted later with a reason.'],
  '#pf-find': ['Find payments', 'Looks through the Tally books and the bank book for payments not yet in the register, and loads them into the grid to check. Nothing is saved until you press “Save this page”.'],
  '#df-print': ['Print / save PDF', 'Prints the defaulters and the committee eligibility check as on the date chosen, e.g. for the meeting record or the notice board.'],
  '#df-csv': ['Download CSV', 'Downloads every unit’s position on the date chosen (defaulter or not, the written demand, what is unpaid of it) and the eligibility check.'],
  '#df-add': ['Check this person', 'Adds a proposed committee member (by unit) to the eligibility check. Nothing is saved; print the page to keep a copy.'],
  '#ds-list-units': ['List the units', 'Lists every unit with its balance on that date (where the ledgers go back that far), to tick the units the demand was served on and enter the amounts.'],
  '#ds-save': ['Record the demand', 'Records a written demand served before this website. Units that leave it unpaid for three months count as defaulters from then. It asks for a reason and goes in the activity log.'],
  '#sc-print': ['Print / save PDF', 'Prints the self cheques shown (with the filters chosen) and the totals by purpose.'],
  '#sc-csv': ['Export CSV', 'Downloads the self cheques shown, with their purpose, status, details and who tagged them, as a spreadsheet file.'],
  '#sc-save': ['Save', 'Saves the purpose, who took the cash, the status and the details of this withdrawal. Every change is kept in its history and in the activity log.'],
  '#sc-note-add': ['Add a detail', 'Adds a dated line to this withdrawal’s history (what you learnt, from whom). Details cannot be changed or deleted afterwards.'],
  '#lm-list': ['List the months', 'Lists every bill month from the first to the last chosen, showing the months already recorded, to type each MSEB bill of the lift (or paste them from Excel).'],
  '#lm-save': ['Save the bills', 'Records each bill typed as an expense under “Lift electricity (MSEB)”, tagged for the lift; a payment to MSEDCL already in the expenses with the same amount within 20 days is tagged instead. Asks for a reason; in the activity log.'],
  '#la-print': ['Print / save PDF', 'Prints the lift account shown (the lift, and all years or one year month by month) with every entry spent, to show the members.'],
  '#la-csv': ['Export CSV', 'Downloads the lift account and its entries as a spreadsheet file.'],
  '#la-words-form button[type=submit]': ['Save the words', 'Saves the words that pick each lift’s expenses out of the register when they are not tagged (e.g. the AMC company, or the consumer number of the lift’s MSEB meter). Chairman, Treasurer or Website administrator.'],
  '#cost-print': ['Print / save PDF', 'Prints the maintenance vs expenses report shown (one year month by month, or all years), to put before the AGM or an SGM when revising the maintenance charge.'],
  '#cost-csv': ['Export CSV', 'Downloads the same figures as a spreadsheet file (Excel opens it), with the audited years as separate rows.'],
  '#cost-groups-form button[type=submit]': ['Save the costs', 'Saves the costs compared with maintenance and the words that pick their expenses. Only the Chairman, Treasurer or Website administrator can save; it is logged in the audit log.'],
  '#vc-print': ['Print / save PDF', 'Prints the list shown (choose “Save as PDF” in the print window), to hand over or keep as a checklist.'],
  // Members: applications and copies of records
  '#ar-approve': ['Approve', 'Gives the member what is ticked (the Society’s accounts and expenses until the date chosen, and/or all units’ dues). You are asked to confirm and give the reason; the member is emailed.'],
  '#ar-fee-ask': ['Ask for the fee', 'Tells the member the fee for the copies and how to pay (Section 32(2) of the MCS Act). The member is emailed.'],
  '#ar-fee-paid': ['Record the fee paid', 'Records the date and receipt of the fee. The copies must be given within one month of this date; the date due is shown in the list.'],
  '#ar-give': ['Give the copies', 'Lets the member open the documents ticked on their page for the time chosen, and/or notes paper copies given. You are asked to confirm and give the reason; the member is emailed.'],
  '#tr-complete': ['Save and mark completed', 'Saves the transfer case and marks it completed, with its checklist and scans kept in the unit’s file. Update the unit’s members (I and J registers) to match.'],
  // Settings, audit, migration
  '#au-check': ['Check all balances against their ledgers', 'Adds up every unit’s ledger and compares it with the balance shown. Differences are listed to look into; nothing is changed.'],
  '#import-btn': ['Import opening balances', 'Sets each unit’s balance on the opening date from the file. Use once when starting the accounts; afterwards balances change only through bills, receipts and corrections.'],
  '#audit-import': ['Load audited accounts', 'Loads the audited figures of each year (income, expenditure, balance sheet and the members’ dues) to show year by year.'],
  '#pr-import': ['Load past receipts', 'Loads receipts of earlier years (from the old committee’s records) into the units’ ledgers, so each member’s history is complete.'],
  '#tm-go': ['Migrate Tally data', 'Brings the Tally books into the website: each member’s balance and history, and (if ticked) the whole Tally books to look up later. Check the preview first.'],
  '#tally-import': ['Load Tally history', 'Adds the members’ ledger history from the Tally export to their unit files.'],
  '#mmc-preview': ['Preview next month’s bills', 'Shows what next month’s bills would be with the charges set here. Nothing is billed.'],
  '#billing-form button[type=submit]': ['Save charges', 'Saves the monthly charges per category. They apply from the next bills made; bills already made don’t change.'],
  '#ip-add': ['Add a rate period', 'Adds an interest rate and the period it applies to, as the bye-laws and general body resolutions set. Used when interest is worked out.'],
  '#fb-now': ['Back up everything now', 'Saves a copy of every record in the database to the Society’s Drive. Nothing changes on the website.'],
  '#fb-r-go': ['Restore', 'Puts back the records ticked from the backup chosen, over what is there now. Use only to recover from a mistake.']
};

let pop = null;
function popover() {
  if (pop) return pop;
  pop = document.createElement('div');
  pop.id = 'help-pop';
  pop.className = 'help-pop';
  pop.setAttribute('role', 'dialog');
  pop.innerHTML = '<strong class="help-pop-title"></strong><p class="help-pop-text"></p><button class="btn btn-small" type="button" data-help-close>Close</button>';
  pop.addEventListener('click', (e) => { if (e.target.closest('[data-help-close]')) hide(); });
  document.body.appendChild(pop);
  return pop;
}
function hide() { if (pop) pop.hidden = true; }
function show(btn) {
  const [title, text] = HELP[btn.dataset.help] || [];
  if (!title) return;
  const p = popover();
  $('.help-pop-title', p).textContent = title;
  $('.help-pop-text', p).textContent = text;
  // inside an open window (dialog) the popup goes into it, so it shows above that window
  const host = btn.closest('dialog[open]') || document.body;
  if (p.parentElement !== host) host.appendChild(p);
  p.hidden = false;
  const r = btn.getBoundingClientRect(), w = Math.min(340, window.innerWidth - 16);
  p.style.width = `${w}px`;
  p.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - w - 8))}px`;
  const below = r.bottom + 8, h = p.offsetHeight;
  p.style.top = `${below + h > window.innerHeight && r.top - h - 8 > 0 ? r.top - h - 8 : below}px`;
  $('[data-help-close]', p).focus();
}

/** Puts a "?" after each button of HELP found on the page (again after parts of the page are redrawn). */
export function addHelp(root = document) {
  for (const sel of Object.keys(HELP)) {
    const b = root.querySelector(sel);
    if (!b || b.nextElementSibling?.matches?.(`.help-q[data-help="${CSS.escape(sel)}"]`)) continue;
    const q = document.createElement('button');
    q.type = 'button';
    q.className = 'help-q';
    q.dataset.help = sel;
    q.textContent = '?';
    q.title = `What “${HELP[sel][0]}” does`;
    q.setAttribute('aria-label', `What “${HELP[sel][0]}” does`);
    b.insertAdjacentElement('afterend', q);
  }
}
let wired = false;
export function initHelp() {
  addHelp();
  if (wired) return;
  wired = true;
  document.addEventListener('click', (e) => {
    const q = e.target.closest('.help-q');
    if (q) { e.preventDefault(); e.stopPropagation(); show(q); return; }
    if (pop && !pop.hidden && !e.target.closest('#help-pop')) hide();
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
}

/* ---------- confirmation with the reason, before any approval ---------- */

/**
 * Asks "Approve …?" with what is being approved and the reason for approving (required, at least 5 characters).
 * Resolves to the reason, or null when cancelled. facts: [[label, value], …] (plain text).
 */
export function askApproval({ title, facts = [], action = 'Approve', note = '' }) {
  const d = $('#apv-dialog');
  if (!d) return Promise.resolve(window.prompt(`${title}\n\nReason for approving:`) || null);
  $('#apv-title').textContent = title;
  $('#apv-facts').innerHTML = '';
  for (const [k, v] of facts) {
    const row = document.createElement('div');
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    row.append(dt, dd);
    $('#apv-facts').appendChild(row);
  }
  $('#apv-note').textContent = note;
  $('#apv-note').hidden = !note;
  const f = $('#apv-form'), msg = $('.form-msg', f);
  f.reason.value = '';
  msg.textContent = '';
  $('#apv-go').textContent = action;
  d.showModal();
  f.reason.focus();
  return new Promise((resolve) => {
    const done = (v) => { f.removeEventListener('submit', onSubmit); $('#apv-cancel').removeEventListener('click', onCancel); d.removeEventListener('cancel', onCancel); d.close(); resolve(v); };
    const onSubmit = (e) => {
      e.preventDefault();
      const r = f.reason.value.trim();
      if (r.length < 5) { msg.textContent = 'Write the reason for approving (at least 5 characters).'; f.reason.focus(); return; }
      done(r.slice(0, 300));
    };
    const onCancel = (e) => { e?.preventDefault?.(); done(null); };
    f.addEventListener('submit', onSubmit);
    $('#apv-cancel').addEventListener('click', onCancel);
    d.addEventListener('cancel', onCancel);
  });
}
