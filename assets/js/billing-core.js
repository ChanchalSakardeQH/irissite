// Billing rules shared by the admin pages (browser) and scripts/generate-bills.mjs (monthly job).
// No database code here: only calculations, numbering and wording.

/**
 * Bill heads, in printed order. Heads follow the composition of charges in Model Bye-laws 65–67 and
 * Rule 106C (MCS Rules, 1961 as amended in 2026): service charges, funds, water, lift, parking,
 * non-occupancy, interest and other charges approved by the General Body.
 * optional: printed only when the bill has an amount under that head.
 */
import { PROFILE } from './defaults.js';

export const PARTICULARS = [
  ['maintenance', 'Maintenance / Service Charges'],
  ['sinking', 'Sinking Fund'],
  ['repairs', 'Repairs & Maintenance Fund'],
  ['nonOccupancy', 'Non - Occupancy Charges'],
  ['arrears', 'Arrears'],
  ['interest', 'Penal Interest On Arrears'],
  ['water', 'Water Charges'],
  ['lift', 'Lift Charges'],
  ['liftRepairs', 'Lift AMC / Repairs (shared)', true],
  // 4.17.0: a lift's MSEB bills recovered from the units it serves, once the General Body decides
  ['liftPower', 'Lift Electricity (MSEB, shared)', true],
  ['parking', 'Vehicle Parking Charges'],
  ['transferPremium', 'Transfer Premium'],
  ['transferFee', 'Transfer Fee'],
  ['entranceFee', 'Entrance Fee'],
  ['education', 'Education & Training Fund'],
  ['federation', 'Co-op Federation Fund'],
  ['chequeReturn', 'Cheque Return Charges'],
  ['penalty', 'Penalty / Other Charges'],
  ['others', 'Any Others Charges'],
  ['propertyTax', 'Property Tax', true],
  ['insurance', 'Insurance Charges', true],
  ['election', 'Election Fund', true],
  ['majorRepairs', 'Major Repairs Fund', true],
  ['welfare', 'Welfare Fund (voluntary)', true],
  ['loan', 'Loan Instalment & Interest', true],
  ['leaseRent', 'Lease Rent / N.A. Tax', true],
  // 3.30: charges recovered from particular units
  ['conveyance', 'Deemed Conveyance Legal Fees', true],
  ['recovery', 'Legal Notice & Recovery Expenses', true]
];
export const LABEL = Object.fromEntries(PARTICULARS.map(([c, l]) => [c, l]));
export const OPTIONAL = new Set(PARTICULARS.filter((p) => p[2]).map((p) => p[0]));

/* ---------- 4.6.1: one-time charges, named on every bill ---------- */

/** Charges made once (not monthly), followed on the later bills until paid. */
export const ONE_TIME = new Set(['conveyance']);

/** A bill as it is shown: lines the Society reads under another head (PROFILE.billLineFixes) relabelled. */
export function readBill(b) {
  const fixes = (PROFILE.billLineFixes || []).filter((f) => f.month === b?.month);
  if (!b || !fixes.length) return b;
  return { ...b, lines: (b.lines || []).map((l) => {
    const f = fixes.find((x) => x.from === l.code);
    return f ? { ...l, code: f.to, label: LABEL[f.to] || l.label, ...(f.detail ? { detail: f.detail } : {}) } : l;
  }) };
}

/** A ledger line as it is shown: a bill entry names the one-time charge it carried (e.g. the Deemed Conveyance). */
export function ledgerText(e, bill = null) {
  const p = String(e?.particulars || '');
  if (e?.kind !== 'bill' || /\(incl\. /.test(p)) return p;
  const lines = bill ? readBill(bill).lines || []
    : (PROFILE.billLineFixes || []).filter((f) => String(e.ref || '').endsWith(`_${f.month}`) && ONE_TIME.has(f.to)).map((f) => ({ code: f.to }));
  const names = [...new Set(lines.filter((l) => ONE_TIME.has(l.code)).map((l) => LABEL[l.code] || l.code))];
  return names.length ? `${p} (incl. ${names.join(', ')})` : p;
}

/**
 * The one-time charges billed to the unit before this bill, and how much of each is still in its arrears (payments
 * clear the oldest dues first): [{ code, label, amount, date, billNo, unpaid }]. With the unit's ledger, the charges
 * made after each one come from it; without, from the bills in between.
 */
export function oneTimeCharges(bill, bills = [], entries = null) {
  const earlier = (bills || []).filter((x) => x && x.billDate < bill.billDate && x.unitId === bill.unitId).map(readBill);
  const out = [];
  for (const e of earlier) {
    for (const l of e.lines || []) {
      if (!ONE_TIME.has(l.code) || !(Number(l.amount) > 0)) continue;
      const after = entries
        ? entries.filter((x) => x.date > e.billDate && x.date < bill.billDate && !['opening', 'reversal', 'memo'].includes(x.kind)).reduce((s, x) => s + (Number(x.debit) || 0), 0)
        : earlier.filter((x) => x.billDate > e.billDate).reduce((s, x) => s + (Number(x.current) || 0), 0);
      out.push({ code: l.code, label: LABEL[l.code] || l.label, amount: round(l.amount), date: e.billDate, billNo: e.billNo,
        unpaid: round(Math.max(0, Math.min(Number(l.amount), round(bill.arrears) - after))) });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
/** One line for the bill: "includes …" or "… paid". */
export function oneTimeNote(c) {
  const what = `${c.label} ₹${money(c.amount, { slash: false })} (bill ${c.billNo} of ${ddmmyyyy(c.date)})`;
  return c.unpaid <= 0 ? `${what}: paid` : c.unpaid < c.amount ? `includes ₹${money(c.unpaid, { slash: false })} still unpaid of the ${what}` : `includes the ${what}, unpaid`;
}

/** Monthly amounts set per charge category in Settings (and overridable per unit). */
export const CATEGORY_MONTHLY = ['maintenance', 'water', 'parking', 'education', 'federation', 'election'];
/** Lift is fixed per year by the AGM and charged only to units in a building with a lift. */
export const CATEGORY_FIELDS = [...CATEGORY_MONTHLY, 'liftYearly', 'liftMonthly', 'maintenancePerSqft'];

/** One-off charges the committee can add to a month's bills. */
export const ONE_OFF = ['majorRepairs', 'penalty', 'others', 'water', 'lift', 'liftRepairs', 'transferPremium', 'transferFee',
  'entranceFee', 'chequeReturn', 'propertyTax', 'insurance', 'election', 'loan', 'leaseRent', 'conveyance', 'recovery'];
/** 3.30: heads for charges recovered from particular units (Bills → Charges to recover). */
export const RECOVERY_HEADS = ['conveyance', 'recovery', 'chequeReturn', 'penalty', 'others'];

/** Penalty for breach of bye-laws: at most Rs 5,000 a year (Bye-law 165). */
export const MAX_PENALTY_PER_YEAR = 5000;

/** Premises types of this society's units (its profile in defaults.js). */
export const PREMISES_TYPES = [...PROFILE.premisesTypes];

export const STATUSES = ['Own Occupied', 'Rented', 'Tenant', 'Commercial'];
/** Statuses that attract non-occupancy charges (premises let out). */
export const LET_OUT = new Set(['Rented', 'Tenant']);
export const PAYMENT_MODES = ['NEFT', 'IMPS', 'UPI', 'Cheque', 'Cash', 'Demand Draft'];

/* ---------- dates (all in India time) ---------- */

const pad = (n, w = 2) => String(n).padStart(w, '0');

/** Today's date in India as YYYY-MM-DD, whatever time zone the code runs in. */
export function todayIST(now = new Date()) {
  const ist = new Date(now.getTime() + (5.5 * 60 + now.getTimezoneOffset()) * 60000);
  return `${ist.getFullYear()}-${pad(ist.getMonth() + 1)}-${pad(ist.getDate())}`;
}

export const monthOf = (iso) => iso.slice(0, 7);

export function monthBounds(key) {
  const [y, m] = key.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${key}-01`, to: `${key}-${pad(last)}` };
}

export function addDays(iso, days) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 2026-10-01 → "01/10/2026" (format used on the Society's bills). */
export const ddmmyyyy = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

export function longDate(iso) {
  if (!iso) return '';
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return `${Number(iso.slice(8, 10))} ${months[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
}

export function monthLabel(key) {
  return longDate(`${key}-01`).replace(/^1 /, '');
}

/** Indian financial year for a date: 2026-11-11 → "2026-27". */
export function financialYear(iso) {
  const y = Number(iso.slice(0, 4));
  const start = Number(iso.slice(5, 7)) >= 4 ? y : y - 1;
  return `${start}-${pad((start + 1) % 100)}`;
}

/** "2026-27" → { from: '2026-04-01', to: '2027-03-31', months: ['2026-04', … '2027-03'] } */
export function fyBounds(fy) {
  const y = Number(fy.slice(0, 4));
  const months = Array.from({ length: 12 }, (_, i) => {
    const m = ((3 + i) % 12) + 1, yy = i < 9 ? y : y + 1;
    return `${yy}-${String(m).padStart(2, '0')}`;
  });
  return { from: `${y}-04-01`, to: `${y + 1}-03-31`, months };
}

/** Financial years from the first one with data up to the current one, newest first. */
export function fyList(firstIso, todayIso) {
  const out = [];
  let y = Number(financialYear(firstIso).slice(0, 4));
  const last = Number(financialYear(todayIso).slice(0, 4));
  for (; y <= last; y++) out.unshift(`${y}-${String((y + 1) % 100).padStart(2, '0')}`);
  return out;
}

/* ---------- numbering ---------- */

/** "C 402" + 2026-11-01 → "C402/01112026" (the unit part as the society's profile writes it, then the bill date). */
export function billNumber(unitLabel, billDate) {
  return `${PROFILE.billUnit(unitLabel)}/${billDate.slice(8, 10)}${billDate.slice(5, 7)}${billDate.slice(0, 4)}`;
}

export const billId = (unitId, monthKey) => `${unitId}_${monthKey}`;

export function receiptNumber(fy, seq) {
  return `${PROFILE.receiptPrefix}/${fy}/${pad(seq, 4)}`;
}

/* ---------- amounts ---------- */

export const round = (n) => Math.round(Number(n) || 0);

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
/** 141400 → "1,41,400/-" ; negative → "Credit 9,430" */
export function money(n, { slash = true } = {}) {
  n = round(n);
  if (n < 0) return `Credit ${inr.format(-n)}`;
  return inr.format(n) + (slash ? '/-' : '');
}

/** Units whose charge category isn't obvious from their premises type. */
export const UNIT_CATEGORY = { ...(PROFILE.unitCategory || {}) };

/** Charge category of a unit: the one set on the unit, else a best guess from its type (the society's profile). */
export function categoryIdFor(unit) {
  if (unit.category) return unit.category;
  if (UNIT_CATEGORY[unit.id]) return UNIT_CATEGORY[unit.id];
  return PROFILE.categoryFor(unit) || 'RES';
}

/** Lifts in the society (code → name). Each unit is served by at most one group. */
export const LIFT_GROUPS = { ...PROFILE.lifts };
/** Code of a lift expense or MMC line shared by the units of all lifts ('CD' and 'ALL' are both understood). */
export const LIFT_ALL = PROFILE.liftsAll || 'ALL';
const isAllLifts = (l) => l === LIFT_ALL || l === 'CD' || l === 'ALL';
/** The lift groups a lift code covers. */
export const liftsOf = (l) => (isAllLifts(l) ? Object.keys(LIFT_GROUPS) : [l]);
/** Name of a lift code, e.g. "C wing lift", "C & D wing lifts". */
export const liftLabel = (l) => (isAllLifts(l) ? PROFILE.liftsAllLabel || 'All lifts' : LIFT_GROUPS[l] || l);
export const LIFT_KINDS = ['AMC', 'Repair', 'Wear & tear / parts', 'Licence / inspection', 'Electricity', 'Other'];

/** Which lift serves a unit: set on the unit, else as the society's profile says (e.g. its wing's or building's). */
export function liftGroupFor(unit) {
  if (unit.liftGroup !== undefined && unit.liftGroup !== null) return unit.liftGroup;
  return PROFILE.liftFor(unit) || '';
}
export const hasLift = (unit) => Boolean(liftGroupFor(unit));

/* ---------- month arithmetic ---------- */
export function addMonths(key, n) {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
export function monthDiff(from, to) {
  const [y1, m1] = from.split('-').map(Number), [y2, m2] = to.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

/**
 * A lift expense (AMC, repair, wear & tear …) is shared equally among the units served by that lift
 * (Rule 106C: lift expenses divided equally among units in the building where the lift is provided),
 * recovered through the bills in one or more monthly instalments.
 * exp = { amount, unitIds: [...], startMonth: 'YYYY-MM', instalments }
 */
export function liftExpenseShare(exp, unitId, monthKey) {
  if (!exp || exp.status === 'deleted' || !exp.unitIds?.includes(unitId)) return 0;
  const n = Math.max(1, Number(exp.instalments) || 1);
  const idx = monthDiff(exp.startMonth, monthKey);
  if (idx < 0 || idx >= n) return 0;
  const share = Math.round(exp.amount / exp.unitIds.length);
  const per = Math.floor(share / n);
  return idx === n - 1 ? share - per * (n - 1) : per;
}

export const liftExpenseEndMonth = (exp) => addMonths(exp.startMonth, Math.max(1, Number(exp.instalments) || 1) - 1);

/* ---------- Monthly Maintenance Calculation (MMC) ---------- */

/**
 * Totals the MMC needs across the society: number of units billed, units served by each lift,
 * water inlets and carpet area. Built from the active units before a billing run.
 */
export function buildContext(units) {
  const active = units.filter((u) => u.active !== false);
  const lift = Object.fromEntries(Object.keys(LIFT_GROUPS).map((g) => [g, 0]));
  let inlets = 0, area = 0;
  for (const u of active) {
    const g = liftGroupFor(u);
    if (g) lift[g] = (lift[g] || 0) + 1;
    inlets += Number(u.inlets) > 0 ? 1 : 0; // water usage: Yes counts once
    area += Number(u.carpetArea) || 0;
  }
  return { units: active.length, lift, inlets, area };
}

/**
 * Per-unit rates under the 2026 Rules (Rule 106C-12, Bye-laws 65–71):
 *  service charge  = monthly common expenses ÷ number of units (equal contribution)
 *  lift            = monthly lift expenses ÷ units served by that lift (units without a lift excluded)
 *  water           = monthly water expenses ÷ number of units using water (Water usage = Yes)
 */
export function mmcRates(settings, ctx) {
  const m = settings?.mmc || {};
  let serviceTotal = 0;
  const groups = Object.keys(LIFT_GROUPS);
  // liftTotal[LIFT_ALL]: lines shared by the units of all lifts ('CD' / 'ALL' in older settings)
  const liftTotal = { ...Object.fromEntries(groups.map((g) => [g, 0])), [LIFT_ALL]: 0 };
  for (const it of m.expenses || []) {
    const a = Number(it.monthly) || 0;
    const k = isAllLifts(it.appliesTo) ? LIFT_ALL : it.appliesTo;
    if (k in liftTotal) liftTotal[k] += a;
    else serviceTotal += a;
  }
  const liftUnits = groups.reduce((n, g) => n + (ctx.lift?.[g] || 0), 0);
  const liftFor = (g) => (ctx.lift?.[g] ? liftTotal[g] / ctx.lift[g] : 0) + (liftUnits ? liftTotal[LIFT_ALL] / liftUnits : 0);
  return {
    serviceTotal, liftTotal,
    service: ctx.units ? round(serviceTotal / ctx.units) : 0,
    lift: Object.fromEntries(groups.map((g) => [g, round(liftFor(g))])),
    waterPerInlet: ctx.inlets ? round((Number(m.waterMonthly) || 0) / ctx.inlets) : 0
  };
}

/** Construction cost of a unit: certified amount on the unit, else society cost per sq ft × carpet area. */
export function constructionCostOf(unit, settings) {
  if (Number(unit.constructionCost)) return Number(unit.constructionCost);
  const rate = Number(settings?.mmc?.costPerSqft) || 0;
  return rate && Number(unit.carpetArea) ? rate * Number(unit.carpetArea) : 0;
}

/**
 * Monthly charges for one unit and month, before arrears and interest.
 * Returns { amounts, details } — details is a short note printed under each bill line.
 * Precedence for every head: amount set on the unit > calculated / category amount > 0.
 * settings.method: 'agm' = flat rates per charge category; 'mmc' = calculated as per the 2026 Rules.
 */
export function chargesFor(unit, settings, monthKey, ctx = { units: 0, lift: {}, inlets: 0, area: 0 }) {
  const own = unit.charges || {};
  const out = {}, details = {};
  const m = settings?.mmc || {};
  const g = liftGroupFor(unit);

  if (settings?.method === 'mmc') {
    const r = mmcRates(settings, ctx);
    out.maintenance = round(own.maintenance ?? r.service);
    details.maintenance = own.maintenance != null ? 'Fixed for this unit' : `Equal to all ${ctx.units} units`;
    if (g) {
      out.lift = round(own.liftMonthly ?? r.lift[g]);
      details.lift = `${LIFT_GROUPS[g]}, equal among ${ctx.lift[g]} units`;
    }
    const usesWater = Number(unit.inlets) > 0;
    out.water = round(own.water ?? (usesWater ? r.waterPerInlet : 0));
    if (usesWater && own.water == null) details.water = `Equal share among ${ctx.inlets} units using water`;
    for (const code of ['education', 'federation', 'election']) out[code] = round(own[code] ?? 0);

    // Area-wise: property tax and building insurance paid by the society, in proportion to carpet area.
    const area = Number(unit.carpetArea) || 0;
    if (area && ctx.area) {
      if (Number(m.propertyTaxYearly)) {
        out.propertyTax = round((Number(m.propertyTaxYearly) * area) / ctx.area / 12);
        details.propertyTax = `${area} of ${ctx.area} sq ft`;
      }
      if (Number(m.insuranceYearly)) {
        out.insurance = round((Number(m.insuranceYearly) * area) / ctx.area / 12);
        details.insurance = `${area} of ${ctx.area} sq ft`;
      }
    }
  } else {
    const cat = (settings?.categories || []).find((c) => c.id === categoryIdFor(unit)) || {};
    for (const code of CATEGORY_MONTHLY) out[code] = round(own[code] ?? cat[code] ?? 0);
    // Maintenance per sq ft of carpet area (AGM 2015: D wing Rs 3 per sq ft); the fixed amount if no area is recorded.
    const psf = Number(cat.maintenancePerSqft) || 0, area = Number(unit.carpetArea) || 0;
    if (own.maintenance == null && psf > 0) {
      if (area > 0) { out.maintenance = round(psf * area); details.maintenance = `₹${psf} per sq ft × ${area} sq ft`; }
      else details.maintenance = 'Fixed amount: carpet area not recorded for the per sq ft rate';
    }
    // Lift: a monthly amount (AGM 2015: Rs 500 per month for flats used as commercial) …
    const liftMonthly = g ? round(own.liftMonthly ?? cat.liftMonthly ?? 0) : 0;
    // … or a yearly amount, billed in the chosen month (April by default) or spread monthly.
    const liftYearly = g && !liftMonthly ? round(own.liftYearly ?? cat.liftYearly ?? 0) : 0;
    if (liftMonthly) out.lift = liftMonthly;
    if (liftYearly) {
      if (settings?.liftBilling === 'monthly') out.lift = round(liftYearly / 12);
      else if (monthKey && Number(monthKey.slice(5, 7)) === Number(settings?.liftBillMonth || 4)) out.lift = liftYearly;
    }
  }

  // Parking: number of vehicles × rate fixed by the General Body (both methods), unless fixed on the unit.
  const p2 = Number(unit.twoWheelers) || 0, p4 = Number(unit.fourWheelers) || 0;
  const rate2 = Number(m.parking2w) || 0, rate4 = Number(m.parking4w) || 0;
  if (own.parking == null && (p2 * rate2 + p4 * rate4)) {
    out.parking = round(p2 * rate2 + p4 * rate4);
    details.parking = [p2 && `${p2} two-wheeler × ₹${rate2}`, p4 && `${p4} four-wheeler × ₹${rate4}`].filter(Boolean).join(', ');
  } else if (own.parking != null) out.parking = round(own.parking);

  // Sinking fund 0.25% and repairs fund 0.75% per year of construction cost, billed monthly.
  const cost = constructionCostOf(unit, settings);
  const sPct = Number(settings?.sinkingPct) || 0, rPct = Number(settings?.repairsPct) || 0;
  out.sinking = round(own.sinking ?? (cost ? (cost * sPct) / 100 / 12 : 0));
  out.repairs = round(own.repairs ?? (cost ? (cost * rPct) / 100 / 12 : 0));
  if (cost && own.sinking == null) details.sinking = `${sPct}% p.a. of construction cost`;
  if (cost && own.repairs == null) details.repairs = `${rPct}% p.a. of construction cost`;

  // Non-occupancy: % of service charges for premises that are let out.
  const nonOccPct = Number(settings?.nonOccupancyPct) || 0;
  out.nonOccupancy = round(own.nonOccupancy ?? (LET_OUT.has(unit.status) && nonOccPct ? (out.maintenance * nonOccPct) / 100 : 0));
  if (out.nonOccupancy && own.nonOccupancy == null) details.nonOccupancy = `${nonOccPct}% of service charges`;

  // Welfare fund: voluntary, only for members who opt in.
  if (Number(own.welfare)) out.welfare = round(own.welfare);
  return { amounts: out, details };
}

/**
 * One-off charges for a month, as entered on the Bills page.
 * spec = { code, basis: 'unit' | 'equal' | 'area', amount, block: 'all' | blockId }
 *   unit  → amount charged to every unit in scope
 *   equal → total amount divided equally among units in scope
 *   area  → total amount divided in proportion to carpet area (e.g. Major Repairs Fund)
 */
export function prepareExtras(specs, units) {
  return (specs || []).filter((x) => x && x.code && Number(x.amount)).map((x) => {
    const scope = units.filter((u) => u.active !== false && (!x.block || x.block === 'all' || u.block === x.block));
    const area = scope.reduce((a, u) => a + (Number(u.carpetArea) || 0), 0);
    if (x.basis === 'area' && !area) throw new Error('Carpet area isn’t entered for these units, so an area-wise charge can’t be shared.');
    const perUnitMax = x.basis === 'unit' ? Number(x.amount) : x.basis === 'equal' ? Number(x.amount) / (scope.length || 1) : null;
    if (x.code === 'penalty' && perUnitMax != null && perUnitMax > MAX_PENALTY_PER_YEAR) {
      throw new Error(`A penalty can’t be more than ₹${MAX_PENALTY_PER_YEAR} a year per member (Bye-law 165).`);
    }
    return { ...x, ids: new Set(scope.map((u) => u.id)), count: scope.length, area };
  });
}

export function extrasForUnit(prepared, unit) {
  const out = [];
  for (const x of prepared || []) {
    if (!x.ids.has(unit.id)) continue;
    let amount = Number(x.amount);
    let detail = '';
    if (x.basis === 'equal') { amount = round(amount / x.count); detail = `₹${round(x.amount)} ÷ ${x.count} units`; }
    if (x.basis === 'area') {
      const a = Number(unit.carpetArea) || 0;
      amount = round((Number(x.amount) * a) / x.area);
      detail = `${a} of ${x.area} sq ft`;
    }
    if (amount) out.push({ code: x.code, amount, detail });
  }
  return out;
}

/**
 * Builds one month's bill for a unit.
 * arrears     = the unit's running balance before this bill (negative = credit).
 * interestDue = penal interest already billed and not yet paid (excluded from the interest base,
 *               so interest stays simple, never interest-on-interest).
 * extras      = one-off lines for this unit: [{ code, amount, detail? }]
 * ctx         = society totals from buildContext(), needed for the MMC method.
 */
export function computeBill({ unit, settings, monthKey, extras = [], liftExpenses = [], ctx }) {
  const arrears = round(unit.balance);
  // 4.12.0: the committee may keep penal interest off the monthly bills (settings.monthlyInterest === false) and only
  // warn the large defaulters on demand bills.
  const mr = settings?.monthlyInterest === false ? { rate: 0, text: '' } : monthInterestRate(settings, monthKey);
  const base = Math.max(0, arrears - Math.max(0, round(unit.interestDue)));
  const monthly = mr.rate > 0 && base > 0 ? round((base * mr.rate) / 100 / 12) : 0;

  const { amounts: charges, details } = chargesFor(unit, settings, monthKey, ctx);
  const amounts = { ...charges, interest: monthly };
  if (monthly) details.interest = `${mr.text} simple on ₹${base}`;
  for (const x of extras) {
    if (!x || !x.code || x.code === 'arrears') continue;
    amounts[x.code] = (amounts[x.code] || 0) + round(x.amount);
    if (x.detail) details[x.code] = details[x.code] ? `${details[x.code]}; ${x.detail}` : x.detail;
  }

  // Shared lift expenses due from this unit this month, with a note for the bill.
  const liftNotes = [];
  for (const exp of liftExpenses) {
    // 4.17.0: lift electricity recovered on separate lift electricity bills is not on the maintenance bill
    if (exp.separate) continue;
    const share = liftExpenseShare(exp, unit.id, monthKey);
    if (!share) continue;
    const head = exp.power ? 'liftPower' : 'liftRepairs';
    amounts[head] = (amounts[head] || 0) + share;
    liftNotes.push({
      id: exp.id, lift: exp.lift, kind: exp.kind, description: exp.description || '', invoiceNo: exp.invoiceNo || '',
      date: exp.date, amount: exp.amount, units: exp.unitIds.length,
      instalment: `${monthDiff(exp.startMonth, monthKey) + 1}/${Math.max(1, Number(exp.instalments) || 1)}`, share, ...(exp.power ? { power: exp.power } : {})
    });
  }

  const lines = PARTICULARS
    .filter(([code]) => code !== 'arrears')
    .map(([code, label]) => ({ code, label, amount: round(amounts[code]), ...(details[code] ? { detail: details[code] } : {}) }))
    .filter((l) => l.amount !== 0);

  const current = lines.reduce((s, l) => s + l.amount, 0);
  // All penal interest on this bill (the month's and any interest on past arrears) is kept out of the interest base later.
  const interest = round(amounts.interest || 0);
  const adjIds = extras.filter((x) => x && x.adjId).map((x) => x.adjId);
  return { arrears, lines, interest, current, total: arrears + current, liftNotes, adjIds };
}

/** Ceiling on penal interest: 12% simple p.a. under the MCS (Amendment) Rules, 2026. */
export const MAX_INTEREST_PA = 12;

/* ---------- penal interest rate periods (3.15) ----------
 * settings.interestPeriods = [{ from: 'YYYY-MM-DD', rate, ref }] — each runs until the day before the next one's
 * `from`. Example: 21% from the AGM resolution up to 30/06/2026, 12% from 01/07/2026.
 * Legal ceilings: 21% simple p.a. before the MCS (Amendment) Rules, 2026 took effect (notified 18/07/2026),
 * 12% simple p.a. from then (Rule 106C-12(4)-6). Without periods, the single interestRatePA is used. */
export const RULES_2026_FROM = '2026-07-18';
export const OLD_MAX_INTEREST_PA = 21;
export const maxInterestOn = (iso) => (iso < RULES_2026_FROM ? OLD_MAX_INTEREST_PA : MAX_INTEREST_PA);

const dayMs = 86400000;
const isoAdd = (iso, days) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * dayMs).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / dayMs) + 1; // inclusive

/** The periods, sorted, each with its last day ('to'); '' = open-ended. */
export function interestPeriodsOf(settings) {
  const list = (settings?.interestPeriods || []).filter((p) => p && /^\d{4}-\d{2}-\d{2}$/.test(p.from) && Number(p.rate) >= 0)
    .map((p) => ({ from: p.from, rate: Number(p.rate), ref: p.ref || '' })).sort((a, b) => a.from.localeCompare(b.from));
  if (!list.length) return Number(settings?.interestRatePA) > 0 ? [{ from: '2000-01-01', to: '', rate: Math.min(Number(settings.interestRatePA), MAX_INTEREST_PA), ref: '' }] : [];
  return list.map((p, i) => ({ ...p, to: list[i + 1] ? isoAdd(list[i + 1].from, -1) : '' }));
}

/** Problems with the periods (empty = fine): ceilings by date, order, rates. */
export function checkInterestPeriods(periods) {
  const out = [];
  const list = interestPeriodsOf({ interestPeriods: periods });
  list.forEach((p) => {
    if (p.rate > OLD_MAX_INTEREST_PA) out.push(`${p.rate}% from ${p.from}: more than ${OLD_MAX_INTEREST_PA}% was never allowed.`);
    const end = p.to || '9999-12-31';
    if (p.rate > MAX_INTEREST_PA && end >= RULES_2026_FROM) {
      out.push(`${p.rate}% runs past 17/07/2026; from 18/07/2026 (MCS (Amendment) Rules, 2026) the maximum is ${MAX_INTEREST_PA}% simple p.a. Start a period of ${MAX_INTEREST_PA}% or less on or before 18/07/2026.`);
    }
  });
  if (new Set(list.map((p) => p.from)).size !== list.length) out.push('Two periods start on the same date.');
  return out;
}

/** Day-weighted rate for a month, with the parts it is made of. */
export function monthInterestRate(settings, monthKey) {
  const first = `${monthKey}-01`, last = isoAdd(`${monthKey === '9999-12' ? '9999-12' : addMonthsKey(monthKey, 1)}-01`, -1);
  const days = daysBetween(first, last);
  const parts = [];
  for (const p of interestPeriodsOf(settings)) {
    const a = p.from > first ? p.from : first, b = p.to && p.to < last ? p.to : last;
    if (a > b) continue;
    parts.push({ from: a, to: b, days: daysBetween(a, b), rate: Math.min(p.rate, maxInterestOn(a)) });
  }
  const rate = parts.reduce((t, x) => t + (x.rate * x.days) / days, 0);
  const shown = parts.filter((x) => x.rate > 0);
  const text = shown.length <= 1 ? `${shown[0]?.rate ?? 0}% p.a.` : shown.map((x) => `${x.rate}% p.a. for ${x.days} days`).join(', ');
  return { rate: Math.round(rate * 10000) / 10000, parts, days, text };
}
function addMonthsKey(monthKey, n) {
  const [y, m] = monthKey.split('-').map(Number), t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/**
 * Simple interest on past arrears, month by month (the same way a monthly bill charges it):
 * each month, the balance at the start of the month (less interest already billed) × the month's rate ÷ 12.
 * entries: the unit's ledger, oldest first ({ date, debit, credit, interest? }).
 * skip: months whose bill already charged interest. Returns the months and the total by rate.
 */
export function pastInterest(entries, settings, { fromMonth, toMonth, skip = new Set() }) {
  const months = [];
  const byRate = {};
  let i = 0, bal = 0, billedInterest = 0, total = 0;
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  for (let m = fromMonth; m <= toMonth; m = addMonthsKey(m, 1)) {
    const start = `${m}-01`;
    while (i < sorted.length && sorted[i].date < start) {
      bal += (Number(sorted[i].debit) || 0) - (Number(sorted[i].credit) || 0);
      billedInterest += Number(sorted[i].interest) || 0;
      i++;
    }
    if (skip.has(m)) continue;
    const base = round(Math.max(0, bal - Math.max(0, billedInterest)));
    if (!base) continue;
    const mr = monthInterestRate(settings, m);
    let amount = 0;
    for (const p of mr.parts) {
      const part = (base * p.rate * p.days) / mr.days / 100 / 12;
      if (!part) continue;
      byRate[p.rate] = (byRate[p.rate] || 0) + part;
      amount += part;
    }
    if (amount) { months.push({ month: m, base, rate: mr.rate, text: mr.text, amount: Math.round(amount * 100) / 100 }); total += amount; }
  }
  Object.keys(byRate).forEach((k) => (byRate[k] = round(byRate[k])));
  return { months, byRate, total: round(total) };
}

/* ---------- amount in words (Indian system) ---------- */

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function below100(n) {
  return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ' ' + ONES[n % 10] : ''}`;
}
function below1000(n) {
  const h = Math.floor(n / 100), r = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', r ? below100(r) : ''].filter(Boolean).join(' ');
}

/** 141400 → "Rupees One Lakh Forty One Thousand Four Hundred Only." */
export function amountInWords(amount) {
  let n = Math.abs(round(amount));
  if (n === 0) return 'Rupees Zero Only.';
  const parts = [];
  const crore = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const thousand = Math.floor(n / 1e3); n %= 1e3;
  if (crore) parts.push(`${below1000(crore)} Crore`);
  if (lakh) parts.push(`${below100(lakh)} Lakh`);
  if (thousand) parts.push(`${below100(thousand)} Thousand`);
  if (n) parts.push(below1000(n));
  return `Rupees ${parts.join(' ')} Only.`;
}

/* ---------- masked amounts for the public website ---------- */

/** 117500 → "x,xx,xxx" (one x per digit, Indian grouping), so visitors see the size but not the figure. */
export function maskAmount(n) {
  if (round(n) === 0) return '0';
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.abs(round(n))).replace(/\d/g, 'x');
}

/**
 * Builds the public (masked) dues document from the full one kept in private/dues.
 * full = { asOn, blocks, units: [{ id, unit, block, name, type, owner, bpm, verify }] }
 */
export function maskedDues(full) {
  // 4.7.0: owner names only when the committee shows them on the public page (Website → Show on the website)
  const names = full.namesPublic === true;
  const units = (full.units || []).map((u) => ({
    id: u.id, unit: u.unit, block: u.block, ...(names && u.name ? { name: u.name } : {}), type: u.type,
    ...(u.verify ? { verify: true } : {}),
    ownerMask: u.owner == null ? null : maskAmount(u.owner), cr: Number(u.owner) < 0,
    bpmMask: u.bpm ? maskAmount(u.bpm) : null
  }));
  const sum = (list, f) => list.reduce((a, u) => a + f(u), 0);
  const tot = (list) => ({
    due: maskAmount(sum(list, (u) => Math.max(0, Number(u.owner) || 0))),
    credit: maskAmount(sum(list, (u) => Math.max(0, -(Number(u.owner) || 0)))),
    bpm: maskAmount(sum(list, (u) => Number(u.bpm) || 0))
  });
  const blocks = {};
  for (const b of full.blocks || []) blocks[b.id] = tot((full.units || []).filter((u) => u.block === b.id));
  return { statement: full.statement || 'Society maintenance ledger', asOn: full.asOn, blocks: full.blocks || [], units, masks: { all: tot(full.units || []), blocks }, masked: true, namesPublic: names };
}
