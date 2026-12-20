// Starting values for Nyati IRIS Co-op. Hsg. Soc. Ltd.
// Everything here can be edited later in Admin → Website and Admin → Settings; these are used only at first set-up.
// Fill in what is marked "to be filled in" (registration, bank, committee, rates) before the opening import,
// or edit them afterwards on the website.

/** Date of the opening balances: the website's own accounts start the day after (first bills: the month after). */
export const OPENING_DATE = '2026-11-30';

/** Society details used where no setting exists yet (agreements, letters, notices, the Drive script's PDFs). */
export const SOCIETY_INFO = {
  name: 'Nyati IRIS Co-operative Housing Society Ltd.',
  nameCaps: 'NYATI IRIS CO-OPERATIVE HOUSING SOCIETY LIMITED',
  short: 'Nyati IRIS',
  regd: 'Regd. No. PNA/PNA/4/HSG (TC)/12415/2012-13 dt. 11th Sep 2012',
  address: 'S.No.3/3, Mohommadwadi, Hadapsar, Pune – 411060',
  phone: '+91 8605396050',   // society.json → "phone": the one place for the first set-up
  buildings: 'Bellis, Salvia and Yucca'
};


export const DEFAULT_SITE = {
  society: {
    name: SOCIETY_INFO.nameCaps,
    regd: SOCIETY_INFO.regd,
    address: SOCIETY_INFO.address,
    email: 'iris.nyati.society@gmail.com', // society.json → "email": the Society's Gmail (owns the Firebase project and the records Drive)
    website: 'www.nyatiiris.com',
    contactNo: SOCIETY_INFO.phone   // printed on bills and the Contact page
  },
  bank: { name: '', accountName: SOCIETY_INFO.nameCaps, accountNo: '', ifsc: '' },
  committee: [
    { role: 'Chairman', name: '', phone: '' },
    { role: 'Secretary', name: '', phone: '' },
    { role: 'Treasurer', name: '', phone: '' }
  ],
  contact: { hours: '' },
  chargesBasis: 'Charges as per Bye-laws 65 to 71 of the Society and the rates approved by the General Body.',
  chargesBasisMmc: 'Charges calculated as per Bye-laws 65 to 71 and Rule 106C-12 of the MCS Rules, 1961 (as amended 2026), at rates approved by the General Body.',
  notices: [],
  theme: 'iris',                // 1.1.0: Accounts → Website → Look of the website
  banner: { on: false, text: '', tone: 'warn', place: 'top', link: '', linkText: '', until: '', onAccounts: false }
};

/**
 * Charge categories ("AGM method": a fixed rate per category). The amounts are 0 until the committee enters the
 * rates approved by the General Body in Admin → Settings → Charge categories. Amounts are per unit per month,
 * except liftYearly. maintenancePerSqft (Rs per sq ft of carpet area per month) is used when the unit's carpet
 * area is recorded; otherwise the fixed maintenance applies. Education & Training Fund: Rs 10 per unit per month.
 * (The name AGM_2015_CATEGORIES is kept so the code shared with the other society's site stays the same.)
 */
export const AGM_2015_CATEGORIES = [
  { id: 'RES', name: 'Residential flat', maintenance: 0, water: 0, liftYearly: 0, liftMonthly: 0, maintenancePerSqft: 0, parking: 0, education: 10, federation: 0, election: 0 },
  { id: 'RESCOM', name: 'Residential flat used as commercial / office', maintenance: 0, water: 0, liftYearly: 0, liftMonthly: 0, maintenancePerSqft: 0, parking: 0, education: 10, federation: 0, election: 0 }
];

/** Maintenance as passed by the General Body over time (shown to members). Add each resolution as it is passed. */
export const RATE_HISTORY = [];

/**
 * Monthly Maintenance Calculation (MMC) as per Bye-laws 65–71 and Rule 106C-12 of the MCS Rules (amended 2026).
 * Fill in the society's actual monthly expenses; amounts start at 0 except the Education & Training Fund
 * (Rs 10 per unit per month). appliesTo: 'all' = equal among all units; 'BELLIS' / 'SALVIA' / 'YUCCA' / 'ALL' =
 * equal among the units served by that building's lifts (or all buildings' lifts).
 */
export const MMC_TEMPLATE = {
  expenses: [
    { id: 'security', name: 'Security / watchmen salaries', monthly: 0, appliesTo: 'all' },
    { id: 'housekeeping', name: 'Housekeeping and cleaning', monthly: 0, appliesTo: 'all' },
    { id: 'commonElec', name: 'Common electricity (MSEB, excluding lifts and water pump)', monthly: 0, appliesTo: 'all' },
    { id: 'office', name: 'Office, printing, stationery and postage', monthly: 0, appliesTo: 'all' },
    { id: 'audit', name: 'Accounting and audit fees', monthly: 0, appliesTo: 'all' },
    { id: 'meetings', name: 'General body and committee meeting expenses', monthly: 0, appliesTo: 'all' },
    { id: 'legal', name: 'Legal and professional charges', monthly: 0, appliesTo: 'all' },
    { id: 'education', name: 'Education & Training Fund (Rs 10 per unit)', monthly: 1140, appliesTo: 'all' },
    { id: 'federation', name: 'Housing Federation subscription', monthly: 0, appliesTo: 'all' },
    { id: 'election', name: 'Election fund', monthly: 0, appliesTo: 'all' },
    { id: 'drainage', name: 'Drainage, tank cleaning and pest control', monthly: 0, appliesTo: 'all' },
    { id: 'safety', name: 'Fire fighting, CCTV and intercom maintenance', monthly: 0, appliesTo: 'all' },
    { id: 'garden', name: 'Garden and common amenities', monthly: 0, appliesTo: 'all' },
    { id: 'liftBellis', name: 'Bellis lifts: electricity and AMC (monthly)', monthly: 0, appliesTo: 'BELLIS' },
    { id: 'liftSalvia', name: 'Salvia lifts: electricity and AMC (monthly)', monthly: 0, appliesTo: 'SALVIA' },
    { id: 'liftYucca', name: 'Yucca lifts: electricity and AMC (monthly)', monthly: 0, appliesTo: 'YUCCA' }
  ],
  waterMonthly: 0,        // monthly water expense (PMC water bill, tanker, pump electricity) shared per inlet
  costPerSqft: 0,         // construction cost per sq ft certified by the architect
  propertyTaxYearly: 0,   // only if the society pays property tax for the building
  insuranceYearly: 0,     // building insurance premium per year
  parking2w: 0,           // per two-wheeler per month, as fixed by the General Body
  parking4w: 0            // per four-wheeler per month
};

export const DEFAULT_BILLING = {
  method: 'agm',            // 'agm' = fixed rates per charge category; 'mmc' = calculated as per 2026 Rules
  mmc: MMC_TEMPLATE,
  categories: AGM_2015_CATEGORIES,
  interestRatePA: 0,        // 0 = no penal interest; maximum 12% simple p.a. (MCS Rules as amended 2026)
  dueDays: 15,              // due date = bill date + this many days
  liftBilling: 'yearly',    // 'yearly' = full year's lift charge in liftBillMonth; 'monthly' = 1/12 every month
  liftBillMonth: 4,         // April, start of the financial year
  sinkingPct: 0.25,         // % per year of construction cost (minimum under the bye-laws / Rules)
  repairsPct: 0.75,         // % per year of construction cost (minimum under the bye-laws / Rules)
  nonOccupancyPct: 10       // % of service charges for let-out premises
};

/** No one-off bill is posted with the opening import (the other society's site posted its October 2026 bill here). */
export const OCTOBER_2026_BILL = null;

/* ---------- Society profile (engine 4.0) ----------
 * What makes this society's premises, numbering and history its own. The shared code reads it from here. */

/** Demand notices already served, printed as references on later notices (Notices → Recovery). Fill in the dates. */
export const DEMAND_NOTICES = [
  { date: '', label: '1st Demand Notice', labelMr: 'पहिली मागणी नोटीस' },
  { date: '', label: '2nd Demand Notice', labelMr: 'दुसरी मागणी नोटीस' }
];

const BUILDINGS = { BELLIS: 'Bellis', SALVIA: 'Salvia', YUCCA: 'Yucca' };
/** Building of a Tally ledger-name prefix: "Bellis"/"BEL"/"B", "Salvia"/"SAL"/"S", "Yucca"/"YUC"/"Y". */
const LEDGER_BUILDINGS = [[/^(BELLIS|BEL|BL|B)$/, 'BELLIS'], [/^(SALVIA|SAL|SV|S)$/, 'SALVIA'], [/^(YUCCA|YUC|YC|Y)$/, 'YUCCA']];

export const PROFILE = {
  /** Receipt numbers: NI/2026-27/0001. */
  receiptPrefix: 'NI',
  /** Bill number part from the unit label: "Yucca 1101" → "Y1101" (bill no. Y1101/01122026). */
  billUnit: (label) => String(label).replace(/^\s*(Bellis|Salvia|Yucca)\s*/i, (m, b) => b[0].toUpperCase()).replace(/\s+/g, ''),
  premisesTypes: ['Residential Flat', 'Residential, using as Commercial', 'Commercial Office'],
  unitCategory: {},
  categoryFor(unit) {
    const t = unit.type || '';
    if (t === 'Residential, using as Commercial' || t === 'Commercial Office') return 'RESCOM';
    return 'RES';
  },
  /** Lifts: one group per building. */
  lifts: { BELLIS: 'Bellis lifts', SALVIA: 'Salvia lifts', YUCCA: 'Yucca lifts' },
  liftsAll: 'ALL',
  liftsAllLabel: 'Lifts of all buildings',
  liftsAllOption: 'All buildings’ lifts',
  liftFor: (unit) => (BUILDINGS[unit.block] ? (unit.hasLift === false ? '' : unit.block) : ''),
  isShop: () => false,
  /** Adding a unit: 'building' = choose the building, then type the flat number (Yucca + 1101 → YUCCA-1101). */
  addUnit: 'building',
  ledgerPrefix: /^\s*(BELLIS|SALVIA|YUCCA|BEL|SAL|YUC|BL|SV|YC|B|S|Y)\s*[-/]?\s*0*(\d{3,4})(?![0-9])/i,
  /** Unit id from a Tally ledger name such as "Yucca 1101 Chanchal Sakarde", "Y-1101 …", "Bellis 704", "S 903 …". */
  ledgerUnitId(name) {
    const m = String(name || '').toUpperCase().match(PROFILE.ledgerPrefix);
    if (!m) return null;
    const block = LEDGER_BUILDINGS.find(([re]) => re.test(m[1]))?.[1];
    return block ? `${block}-${Number(m[2])}` : null;
  },
  /** First year of the books kept month by month. */
  booksFrom: '2026-04-01',
  openingNote: '',
  /** Records from before these accounts (none loaded here). */
  history: { auditedAccounts: false, pastReceipts: false, approvedPlan: false, octoberBill: false, pastInterest: false },
  interestDraft: [
    { from: '2026-07-18', rate: 12, ref: 'MCS (Amendment) Rules, 2026, Rule 106C-12(4)-6 (notified 18/07/2026): maximum 12% simple p.a.; General Body resolution dated __' }
  ]
};

/** 4.0: the tenant / licensee undertaking (accepted by tenants instead of the member agreement, once published in
 * Accounts → Members → Member and tenant agreements). The sections on the website and app, and on breach, are added. */
export const TENANT_AGREEMENT = {
  "title": "Tenant / Licensee Undertaking",
  "intro": [
    "This Undertaking is given to Nyati IRIS Co-operative Housing Society Ltd. by a tenant or licensee (“Licensee”) who stays in a flat of the Society under a leave and licence agreement with the member (owner) of that flat. It forms Part B of the Licensee’s portal agreement and applies to the Licensee and to every person staying with the Licensee.",
    "It does not replace the member’s own obligations to the Society. Under the Society’s bye-laws the member remains responsible to the Society for the flat, its dues and the conduct of its occupants."
  ],
  "sections": [
    {
      "heading": "Agreement, documents and information",
      "clauses": [
        "Before moving in, the Licensee shall submit to the Society a copy of the registered leave and licence agreement, proof of police verification (tenant information submitted to the police), a photo identity proof, and the occupant details form listing every person who will stay in the flat.",
        "The Licensee shall submit the renewed or new registered agreement to the Society before the current agreement ends, without fail. If the agreement is not renewed, the Licensee shall vacate the flat when it ends and inform the Society.",
        "The Licensee shall give complete and true information about himself or herself and every occupant (name, permanent address, identity proof, mobile number, email, vehicle numbers, place of work or business, and an emergency contact), shall sign the occupant details form, and shall inform the Society of any change within 7 days.",
        "Before shifting household goods in or out, the Licensee shall inform the Society in writing at least 48 hours in advance, shift only during the hours fixed by the Society, and pay any refundable shifting deposit or charge fixed by the General Body, which is returned after checking that no common property was damaged."
      ]
    },
    {
      "heading": "Conduct and neighbours",
      "clauses": [
        "The Licensee and every occupant and visitor shall not cause nuisance, noise or annoyance to other residents, and shall keep music, television and gatherings at a low volume, especially between 10 pm and 6 am.",
        "No party, function, gathering, social, cultural or religious event, or game shall be held in the Society’s common areas (entrance lobbies, staircases, lifts, parking, terrace, garden or open spaces) without the Managing Committee’s prior written permission, and then only as permitted. Any private gathering inside the flat shall not disturb other residents.",
        "The Licensee shall not smoke, consume alcohol or use any intoxicant in the lifts, lobbies, staircases, parking, terrace, garden or any other common area of the Society.",
        "The Licensee shall treat the members of the Managing Committee, the Society’s staff, security and service personnel with respect, and shall not abuse, threaten or obstruct them in their work. Any complaint shall be made to the Society in writing."
      ]
    },
    {
      "heading": "Use of the flat and safety",
      "clauses": [
        "The flat shall be used only as a residence for the persons named in the occupant details form. The Licensee shall not sub-let or share the flat, allow any other person to stay in it, allow any unlawful or immoral activity in it, or carry on any business or commercial activity from it.",
        "The Licensee shall not damage the flat or the Society’s property, and shall not make any alteration to the structure of the flat or the building (walls, columns, beams, slabs, balconies, ducts, plumbing, drainage, electrical risers, elevation or common areas).",
        "The Licensee shall use the piped gas or gas cylinders safely, shall not tamper with the gas pipeline, meter or valves, shall keep the valve closed when the flat is left unattended, and shall report any gas leak at once to the gas supplier’s emergency number and to the Society."
      ]
    },
    {
      "heading": "Cleanliness, water and garbage",
      "clauses": [
        "The Licensee shall not throw garbage, dust, waste, food, cigarette ends or any other material from windows or balconies, or leave it in staircases, lobbies, parking or any other common area.",
        "The Licensee shall segregate wet, dry and sanitary or hazardous waste and hand it over to the Society’s housekeeping at the times fixed by the Society.",
        "The Licensee shall help keep the garden, plants and common areas clean, and shall not damage or remove plants or garden fittings.",
        "The Licensee shall use water carefully and only for genuine needs, and shall inform the Society and the flat’s owner promptly of any leakage in taps, pipes, flushes or tanks, and allow its repair."
      ]
    },
    {
      "heading": "Vehicles and parking",
      "clauses": [
        "The Licensee shall park vehicles only in the parking allotted to the flat, as per the Society’s parking rules, shall register the vehicle numbers with the Society, and shall display the Society’s parking sticker where one is issued.",
        "The Licensee and visitors shall not park in, block or use another member’s parking space, and shall not sit on, lean on or tamper with other members’ vehicles. Visitors’ vehicles shall be parked only where the Society allows."
      ]
    },
    {
      "heading": "Payments, damage and the Society’s rules",
      "clauses": [
        "Where the leave and licence agreement makes the Licensee responsible for them, the Licensee shall pay the flat’s maintenance bills to the Society by the due date. The member remains liable to the Society for all dues of the flat, including non-occupancy charges.",
        "If the Licensee, any occupant, visitor, worker or mover damages the Society’s property or common areas, the Society may recover the full cost of repair or replacement from the Licensee and the member, after informing them and giving them an opportunity to explain, as provided in the bye-laws.",
        "The Licensee and every occupant shall obey the Society’s registered bye-laws, rules and the resolutions of the General Body and the Managing Committee in force from time to time. A breach may be reported to the member, and the Society may take any action open to it under the bye-laws and the law, including informing the police where required."
      ]
    }
  ],
  "closing": "I, the Licensee, confirm that I have read and understood this Tenant / Licensee Undertaking, that the information I have given is true and complete, and that I and every person staying with me will abide by it. I understand that the member (owner) of the flat remains responsible to the Society under its bye-laws."
};
