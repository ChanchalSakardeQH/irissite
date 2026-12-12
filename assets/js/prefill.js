// 4.1.1: prefilling the old cash book (and so "Vouchers to collect") from what the database already holds:
// the Tally books archive (every voucher, 2018 onwards) and the bank book (statements and SMS). Pure functions:
// the accounts page loads the data and puts the lines into the cash book grid to check and save.
// A line: { date, voucherNo, category, payee, description, payMode, payRef, ref, amount, voucherState, origin, cashBookRef }

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const days = (a, b) => Math.abs((new Date(`${a}T00:00:00Z`) - new Date(`${b}T00:00:00Z`)) / 86400000);

/** Each Tally ledger's top group (Cash-in-Hand, Bank Accounts, Indirect Expenses, Sundry Debtors…). */
export function ledgerKinds(archive) {
  const parentOf = Object.fromEntries((archive.groups || []).map((g) => [g.name, g.parent || '']));
  const chain = (g) => { const out = []; for (let i = 0; g && i < 12; i++) { out.push(g); g = parentOf[g]; } return out; };
  const kinds = {};
  for (const l of archive.ledgers || []) {
    const c = chain(l.parent).map((x) => x.toLowerCase());
    const name = l.name.toLowerCase();
    kinds[l.name] = c.some((x) => /cash.?in.?hand/.test(x)) || /^(cash|petty cash)( a\/?c| account)?$/.test(name) ? 'cash'
      : c.some((x) => /bank (accounts|od)|bank o\.?d/.test(x)) ? 'bank'
      : c.some((x) => /sundry debtors/.test(x)) ? 'member'
      : c.some((x) => /expenses|purchase/.test(x)) ? 'expense'
      : c.some((x) => /sundry creditors|creditors/.test(x)) ? 'creditor'
      : 'other';
  }
  return kinds;
}

const modeWords = (s) => (/\bupi\b|gpay|phonepe/i.test(s) ? 'upi' : /neft|rtgs|imps|transfer|online/i.test(s) ? 'bank' : 'cheque');
const chequeIn = (s) => (String(s || '').match(/(?:che?que|chq)\.?\s*(?:no\.?|number|#)?\s*:?\s*(\d{4,10})/i) || [])[1] || '';

/**
 * Payments in the Tally books between from and to (ISO dates):
 * - Payment (or any voucher paying out of cash or a bank): each line debited to something else is one expense,
 *   cash if paid from cash, else cheque / bank;
 * - Contra: cash deposited in or withdrawn from the bank;
 * - Journal setting an expense off against a member's account: in lieu, adjusted against dues.
 * Receipts and other journals are left out.
 */
export function fromTally(archive, { from = '2000-01-01', to = '2100-01-01' } = {}) {
  const kinds = ledgerKinds(archive), out = [];
  for (const v of archive.vouchers || []) {
    if (!v.d || v.d < from || v.d > to) continue;
    const type = String(v.t || ''), lines = v.l || [];
    const kindOf = (x) => kinds[x.g] || (/^cash$/i.test(x.g) ? 'cash' : 'other');
    const paidFrom = lines.filter((x) => x.c > 0 && ['cash', 'bank'].includes(kindOf(x)));
    const base = { voucherNo: `${v.n || ''}`.slice(0, 40), description: String(v.r || '').slice(0, 500), origin: `tally:${type}:${v.n || ''}:${v.d}`.slice(0, 120),
      cashBookRef: `Tally ${type} voucher ${v.n || ''}`.trim().slice(0, 80) };
    if (/contra/i.test(type) || (paidFrom.length && lines.every((x) => ['cash', 'bank'].includes(kindOf(x))))) {
      for (const x of lines.filter((y) => y.d > 0)) {
        const k = kindOf(x);
        out.push({ ...base, origin: `${base.origin}:${x.g}`.slice(0, 120), date: v.d, category: 'Contra', payee: x.g, payMode: k === 'bank' ? 'contraToBank' : 'contraToCash',
          payRef: chequeIn(v.r), amount: r2(x.d), voucherState: 'none', source: 'tally' });
      }
      continue;
    }
    if (paidFrom.length) {
      const how = paidFrom.some((x) => kindOf(x) === 'cash') && !paidFrom.some((x) => kindOf(x) === 'bank') ? 'cash' : modeWords(v.r || '');
      for (const x of lines.filter((y) => y.d > 0 && !['cash', 'bank'].includes(kindOf(y)))) {
        const k = kindOf(x);
        out.push({ ...base, origin: `${base.origin}:${x.g}`.slice(0, 120), date: v.d, category: k === 'member' ? 'Refund to a member' : x.g.slice(0, 80),
          payee: k === 'creditor' || k === 'member' ? x.g.slice(0, 120) : '', payMode: how, payRef: how === 'cash' ? '' : chequeIn(v.r),
          amount: r2(x.d), voucherState: 'missing', source: 'tally', tallyBank: how !== 'cash' });
      }
      continue;
    }
    if (/journal/i.test(type)) {
      const members = lines.filter((x) => x.c > 0 && kindOf(x) === 'member');
      if (!members.length) continue;
      for (const x of lines.filter((y) => y.d > 0 && kindOf(y) === 'expense')) {
        out.push({ ...base, origin: `${base.origin}:${x.g}`.slice(0, 120), date: v.d, category: x.g.slice(0, 80), payee: members.map((m) => m.g).join(', ').slice(0, 120),
          payMode: 'adjusted', adjustedUnit: members.map((m) => m.g).join(', ').slice(0, 80), amount: r2(x.d), voucherState: 'missing', source: 'tally' });
      }
    }
  }
  return out;
}

/**
 * Withdrawals in the bank book (statements and SMS) between from and to. Left out: entries already linked to an
 * expense, and withdrawals that are a Tally bank payment or contra (same amount, within 10 days, same cheque
 * number when both have one). Cash withdrawn (self cheque, ATM) is contra; bank charges need no voucher.
 */
export function fromBank(entries, tallyLines = [], { from = '2000-01-01', to = '2100-01-01' } = {}) {
  const tallyBank = tallyLines.filter((t) => t.tallyBank || t.payMode === 'contraToBank' || t.payMode === 'contraToCash');
  const used = new Set(), out = [];
  for (const e of [...entries].sort((a, b) => String(a.date).localeCompare(String(b.date)))) {
    if (e.type !== 'debit' || !e.date || e.date < from || e.date > to) continue;
    if (e.match && e.match.kind === 'expense') continue;
    const amount = r2(e.amount);
    const twin = tallyBank.findIndex((t, i) => !used.has(i) && t.amount === amount && days(t.date, e.date) <= 10
      && (!t.payRef || !e.chequeNo || String(t.payRef) === String(e.chequeNo)));
    if (twin >= 0) { used.add(twin); continue; }
    const text = `${e.mode || ''} ${e.party || ''} ${e.detail || ''}`;
    const cash = /\bself\b|cash withdrawn|\batm\b|cash wdl|by cash/i.test(text) || /^cash$/i.test(e.mode || '');
    const charges = /charge|chrg|commission|gst|sms|fee|annual|min(imum)? bal|penal/i.test(text) && amount < 5000;
    const payMode = cash ? 'contraToCash' : /upi/i.test(e.mode || '') ? 'upi' : /cheque|clg/i.test(`${e.mode} ${e.detail}`) || e.chequeNo ? 'cheque' : 'bank';
    out.push({
      date: e.date, voucherNo: '', category: cash ? 'Contra' : charges ? 'Bank charges' : 'Unclassified (from the bank)', payee: String(e.party || '').slice(0, 120),
      description: String(e.detail || '').slice(0, 500), payMode, payRef: String(e.chequeNo || e.ref || '').slice(0, 60), amount,
      voucherState: cash || charges ? 'none' : 'missing', origin: `bank:${e.id}`.slice(0, 120),
      cashBookRef: `Bank A/c ${String(e.account || '').slice(-4)} ${e.source === 'statement' ? 'statement' : 'SMS'}`.slice(0, 80), source: 'bank'
    });
  }
  return out;
}

/** Leaves out lines already in the register: the same origin, or the same amount and way within 3 days. */
export function notYetRecorded(lines, register) {
  const origins = new Set(register.map((e) => e.origin).filter(Boolean));
  const group = (m) => (/^contra/.test(m) ? m : m === 'cash' ? 'cash' : m === 'adjusted' ? 'adjusted' : 'bank');
  const byAmount = {};
  register.forEach((e) => (byAmount[r2(e.amount)] ??= []).push(e));
  const taken = new Set(), kept = [], skipped = [];
  for (const l of lines) {
    if (origins.has(l.origin)) { skipped.push(l); continue; }
    const same = (byAmount[l.amount] || []).find((e) => !taken.has(e.id) && e.date && days(e.date, l.date) <= 3 && group(e.payMode) === group(l.payMode));
    if (same) { taken.add(same.id); skipped.push(l); continue; }
    kept.push(l);
  }
  return { kept, skipped };
}

/** Totals by financial year for the summary before loading. */
export function byYear(lines) {
  const fy = (d) => { const y = +d.slice(0, 4), s = +d.slice(5, 7) >= 4 ? y : y - 1; return `${s}-${String((s + 1) % 100).padStart(2, '0')}`; };
  const out = {};
  for (const l of lines) {
    const k = fy(l.date), o = (out[k] ??= { tally: 0, bank: 0, amount: 0, missing: 0 });
    o[l.source] += 1;
    if (!/^contra/.test(l.payMode)) o.amount = r2(o.amount + l.amount);
    if (l.voucherState === 'missing') o.missing += 1;
  }
  return Object.entries(out).sort((a, b) => a[0].localeCompare(b[0]));
}
