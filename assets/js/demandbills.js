// 4.12.0: demand bills for chosen units (large defaulters). Made as a draft in Bills for review (billRuns, kind
// 'demand'), approved like the monthly bills, then published here as demandBills/{runId}_{unitId}: the dues as on the
// day of publishing, the date to pay by, and the penal interest worked out month by month on the overdue balance,
// stated as the amount that WILL be charged if the dues are not paid by that date. Nothing is added to the unit's
// account: the balance and the ledger do not change. A demand bill is a written demand (Section 154B-1(12)) for the
// Defaulters page.
import { esc } from './data.js';
import { money, ddmmyyyy, monthLabel, amountInWords, financialYear, round } from './billing-core.js';

const fmt = (n) => money(n, { slash: false });

/** Publishes an approved demand run: one demandBills document per unit still owing. */
export async function publishDemandRun(fb, run, rows, { onProgress = () => {} } = {}) {
  const { F, db, auth } = fb;
  const made = [], skipped = [], failed = [], changed = [], live = [];
  for (const [i, r] of rows.entries()) {
    const s = await F.getDoc(F.doc(db, 'units', r.unitId)).catch(() => null);
    const dues = round(s?.exists() ? s.data().balance : r.arrears);
    if (!(dues >= 1)) skipped.push(r.unit);
    else { live.push({ r, dues }); if (dues !== round(r.arrears)) changed.push(r.unit); }
    onProgress(i + 1, rows.length * 2);
  }
  if (!live.length) return { made, skipped, failed, changed };
  const fy = financialYear(run.billDate);
  const first = await F.runTransaction(db, async (tx) => {
    const cRef = F.doc(db, 'counters', `demand-${fy}`), c = await tx.get(cRef);
    const n = c.exists() ? Number(c.data().next) || 1 : 1;
    tx.set(cRef, { next: n + live.length });
    return n;
  });
  for (const [k, { r, dues }] of live.entries()) {
    const billNo = `DB/${fy}/${String(first + k).padStart(3, '0')}`;
    try {
      await F.setDoc(F.doc(db, 'demandBills', `${run.id}_${r.unitId}`), {
        runId: run.id, version: run.version, unitId: r.unitId, unit: r.unit, name: r.name || '', type: r.type || '', block: r.block || '',
        billNo, billDate: run.billDate, payBy: run.dueDate, dues, duesReviewed: round(r.arrears),
        interest: r.interest || { total: 0, months: [], byRate: {} }, periods: run.periods || [], interestFrom: run.interestFrom, interestTo: run.interestTo,
        note: run.note || '', publishedAt: F.serverTimestamp(), publishedBy: auth.currentUser.uid
      });
      made.push(r.unit);
    } catch (err) { failed.push({ unit: r.unit, error: err.message || String(err) }); }
    onProgress(rows.length + k + 1, rows.length * 2);
  }
  return { made, skipped, failed, changed };
}

/** The rates as a sentence: "12% simple per annum from 01/07/2026". */
export function ratesText(periods) {
  const list = (periods || []).filter((p) => Number(p.rate) > 0);
  return list.map((p) => `${p.rate}% simple per annum ${p.to ? `from ${ddmmyyyy(p.from)} to ${ddmmyyyy(p.to)}` : `from ${ddmmyyyy(p.from)}`}`).join('; ');
}

/**
 * One demand bill (A4). head: the society's letterhead (print.js head(site)); site: the society and bank details.
 * The penal interest is shown as a warning, with the month-by-month working.
 */
export function demandBillHTML(d, site, head) {
  const s = site.society || {}, b = site.bank || {};
  const i = d.interest || { total: 0, months: [] };
  const months = i.months || [];
  const total = round(d.dues + (i.total || 0));
  return `<section class="sheet demand-bill"><div class="form">
    ${head}
    <div class="title">DEMAND BILL</div>
    <div class="meta">
      <div><p><b>Bill No.:</b><span class="blank fill">${esc(d.billNo)}</span></p><p><b>Unit No.:</b><span class="blank fill">${esc(d.unit)}</span></p></div>
      <div class="right"><p><b>Date :</b><span class="blank fill">${ddmmyyyy(d.billDate)}</span></p><p><b>Pay by :</b><span class="blank fill">${ddmmyyyy(d.payBy)}</span></p></div>
    </div>
    <div class="r-body">
      To, <b>${esc(d.name || 'the Member')}</b>, Unit No. <b>${esc(d.unit)}</b>.<br>
      As per the Society’s records, the maintenance dues of your unit as on <b>${ddmmyyyy(d.billDate)}</b> are
      <b>₹ ${fmt(d.dues)}</b> (${esc(amountInWords(d.dues).replace(/\.$/, ''))}). Please pay them in full on or before <b>${ddmmyyyy(d.payBy)}</b>.
    </div>
    <div class="db-warn">
      <p><b>Penal interest if not paid by ${ddmmyyyy(d.payBy)}</b></p>
      <p>If the dues are not paid by that date, penal interest of <b>₹ ${fmt(i.total)}</b> (${esc(amountInWords(i.total || 0).replace(/\.$/, ''))}) will be charged to your account,
        worked out on the overdue balance month by month from ${esc(monthLabel(d.interestFrom))} to ${esc(monthLabel(d.interestTo))}, at ${esc(ratesText(d.periods) || 'the rate fixed by the General Body')},
        as per the Society’s Bye-laws, the General Body’s resolution and the MCS Rules. Interest is simple: never charged on interest.
        It has <b>not</b> been added to your account yet; further interest will apply after ${esc(monthLabel(d.interestTo))}.</p>
      <p>Total if not paid by ${ddmmyyyy(d.payBy)}: <b>₹ ${fmt(total)}</b> (dues ₹ ${fmt(d.dues)} + interest ₹ ${fmt(i.total)}).</p>
    </div>
    ${months.length ? `<table class="db-months"><thead><tr><th>Month</th><th class="num">Overdue balance at the start (₹)</th><th>Rate</th><th class="num">Interest (₹)</th></tr></thead><tbody>
      ${months.map((m) => `<tr><td>${esc(monthLabel(m.month))}</td><td class="num">${fmt(m.base)}</td><td>${esc(m.text || '')}</td><td class="num">${fmt(m.amount)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="3">Interest if not paid (${months.length} months)</td><td class="num">${fmt(i.total)}</td></tr></tfoot></table>` : ''}
    <div class="notes" style="border-top:2px solid var(--line)">
      <div class="left"><b>Payment details:</b><br>Account name: ${esc(b.accountName || '')}<br>Bank: ${esc(b.name || '')}<br>Account no.: ${esc(b.accountNo || '')} · IFSC: ${esc(b.ifsc || '')}<br>
        Please mention your unit number in the payment remarks, and send the payment details to ${esc(s.email || '')}. The Society never accepts or pays cash.</div>
      <div class="sign"><p><b>For ${esc(s.name || '')}</b></p><p class="line">Management Committee</p></div>
    </div>
  </div>
  <p class="digital">This is a computer-generated demand bill from nyatiiris.com, approved by the Management Committee. Dues not paid within three months of a written demand make the member a defaulter under Section 154B-1(11) of the MCS Act, 1960.</p>
  </section>`;
}

/** WhatsApp text for a demand bill. */
export function demandShareText(d, site) {
  return `${site.society?.name || ''}\nDemand bill ${d.billNo} dated ${ddmmyyyy(d.billDate)}\nUnit ${d.unit}, ${d.name || ''}\nDues: Rs ${fmt(d.dues)}, to pay by ${ddmmyyyy(d.payBy)}\nPenal interest if not paid by then: Rs ${fmt(d.interest?.total || 0)}\nView: ${location.href}`;
}
