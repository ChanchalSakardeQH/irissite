/**
 * Member portal agreement (3.13). Published versions are kept in memberAgreementVersions/<n> (never changed);
 * settings/memberAgreement points to the current one. Members accept it before using the portal; the accepted
 * copy is made into a PDF by the Drive script, kept in the unit's Drive folder and emailed to the member.
 *
 * The default text below is Version 1.0 as reviewed on 17/11/2026 (same text as the Society's Agreement document).
 * It must be vetted by the Society's advocate and adopted by Managing Committee resolution before it is published.
 */
import * as SOC from './defaults.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const SOCIETY = {
  name: 'Nyati IRIS Co-operative Housing Society Ltd.',
  reg: 'Regd. No. PNA/PNA/4/HSG (TC)/12415/2012-13 dated 11-09-2012',
  address: 'S.No.3/3, Mohommadwadi, Hadapsar, Pune – 411060'
};

/**
 * 3.33: dues of the unit — arrears from earlier periods (including a previous owner's) shown in the Society's books
 * are recoverable on a detailed statement, an earlier NOC notwithstanding where the law permits; the member may
 * dispute any entry with proof within 10 days and the Society corrects proven errors promptly.
 * To be vetted by the Society's advocate and adopted by the Managing Committee / General Body before publishing.
 */
export const DUES_DAYS = 10;
export const DUES_SECTION = {
  heading: 'Dues of the unit, detailed statements and reconciliation',
  clauses: [
    'The member shall pay all dues of the unit shown in the Society’s books of account: maintenance charges and contributions, lawful interest on delayed payment, and other charges levied under the registered bye-laws and lawful resolutions, including arrears of earlier periods that remain unpaid, and arrears of the period of a previous owner of the unit to the extent the member is liable for them under the Maharashtra Co-operative Societies Act, 1960, the Rules, the registered bye-laws, the terms of transfer or the member’s undertaking given at the time of admission to membership.',
    'A no-dues certificate, no-objection certificate (NOC) or letter issued earlier, including by a previous Managing Committee, records the dues as known from the records available at that time. Where the Society’s books of account, audit or reconciliation later show that amounts were due and unpaid, such certificate or letter shall not, by itself, prevent the Society from recovering those amounts, to the extent permitted by applicable law and within the period of limitation, after giving the member the details as set out below. The member’s right to rely on such a certificate before the competent authority is not affected.',
    'The Society may communicate the dues by detailed bills and statements on the Portal (including the month-by-month calculation of any interest), by physical bills or letters (including by Registered Post), by email, or by other means of communication notified by the Society. A statement shall show the period, each charge, each payment credited, and how any interest was worked out.',
    `Within ${DUES_DAYS} (ten) days of receiving a bill, statement or demand, the member may dispute any entry in writing — on the Portal, by email to the Society’s official email address or by letter at the Society’s office against acknowledgment — with supporting proof such as receipts, bank statements, the earlier certificate or correspondence.`,
    'The Society shall examine the dispute against its books of account, bank records, receipts, the earlier certificate and the proof submitted. Where an error is established, the Society shall correct the account promptly, issue a revised bill or statement, and inform the member in writing; where the dispute is not accepted, the Society shall give its reasons in writing.',
    'Interest shall not be charged on any amount found not to be due. While a dispute is being examined, the member shall pay the part of the dues that is not disputed.',
    `If no dispute is received within ${DUES_DAYS} days, the Society may treat the statement as accepted for its administrative purposes. This does not prevent the correction of a genuine error found later by either party, and does not take away the member’s statutory rights and remedies before the Registrar, the Co-operative Court or any other competent authority.`,
    'Where arrears relate to the period of a previous owner, the Society may also pursue recovery from that previous owner. Any amount so recovered shall be credited to the unit’s account.'
  ]
};

export const DEFAULT_MEMBER_AGREEMENT = {
  "title": "Member Portal Use Agreement and Undertaking",
  "intro": [
    "This Member Portal Use Agreement and Undertaking (“Agreement”) is made between Nyati IRIS Co-operative Housing Society Ltd., Mohammadwadi, Hadapsar, Pune, registered under the Maharashtra Co-operative Societies Act, 1960 (Maharashtra Act No. XXIV of 1961) (“Society”), acting through its duly authorised Managing Committee, and the member or other person authorised by the Society to access the Society’s online member portal at www.nyatiiris.com (“Portal”).",
    "The Portal gives access to unit-related information, maintenance bills, receipts, account statements, Society notices, communications and other records or services made available by the Society.",
    "Access to the Portal is subject to this Agreement. A person who does not accept this Agreement may continue to obtain bills, receipts, notices and other information through the Society’s office or other applicable communication channels. Not using the Portal shall not, by itself, affect membership rights, statutory rights or obligations under applicable law."
  ],
  "sections": [
    {
      "heading": "Applicable law and Society bye-laws",
      "clauses": [
        "This Agreement shall be read with, and shall remain subject to: (a) the Maharashtra Co-operative Societies Act, 1960, including Chapter XIII-B relating to co-operative housing societies; (b) the Maharashtra Co-operative Societies Rules, 1961; (c) the registered bye-laws of the Society; (d) applicable Government notifications, circulars and directions; and (e) lawful resolutions passed by the General Body and the Managing Committee within their respective powers.",
        "If this Agreement is inconsistent with applicable legislation, the Rules, the registered bye-laws or a lawful resolution of the competent authority, the law, Rules, bye-laws or resolution shall prevail.",
        "Nothing in this Agreement shall be interpreted as: (a) taking away or restricting any statutory right of a member; (b) creating a charge, penalty, fee or financial liability not lawfully levied by the Society; (c) replacing statutory registers, books of account or records maintained by the Society; (d) preventing a member from exercising lawful inspection, complaint, appeal or dispute-resolution rights; or (e) giving the Portal any authority superior to the General Body, the Managing Committee or a competent statutory authority."
      ]
    },
    {
      "heading": "Portal access and use",
      "clauses": [
        "Each authorised user shall use their own login credentials and shall not share passwords, authentication codes or login credentials with anyone.",
        "The user shall take reasonable precautions to protect their account and registered email address, and shall report any suspected unauthorised access, account compromise or misuse to the Society promptly.",
        "The Portal may give access to information relating to the user’s unit, including: (a) maintenance bills and payment history; (b) receipts and outstanding balances; (c) Society notices and circulars; (d) Society accounts and reports made available for member access; (e) unit-related documents and correspondence; and (f) other administrative information approved by the Managing Committee.",
        "Portal notifications, emails, messages and mobile communications are supplementary communication facilities. They shall not replace any statutory mode of service or notice required under applicable law, the Rules or the registered bye-laws.",
        "The user agrees to visit the Portal regularly to view the unit’s bills, receipts, balance and the Society’s notices, and to keep their registered contact details up to date. Failure to access the Portal or to receive an electronic notification shall not, by itself, invalidate or establish service of a notice where the law prescribes a particular mode of service.",
        "Information displayed on the Portal is subject to verification and correction against the Society’s original records and supporting documents. A user may report any discrepancy to the Society for verification.",
        "The Society may temporarily restrict or suspend Portal access in case of suspected misuse, unauthorised access, security risk or material breach of this Agreement. Wherever reasonably practicable, the user shall be informed in writing of the reason and the steps required to restore access.",
        "Suspension or withdrawal of Portal access shall not affect the user’s membership, statutory rights or lawful obligations, or access to the Society’s other communication and administrative processes."
      ]
    },
    {
      "heading": "Maintenance charges, payments and financial records",
      "clauses": [
        "Members shall pay maintenance charges and other lawful dues levied by the Society within the due dates specified in the relevant bills or notices.",
        "Payments shall be made through the payment methods authorised by the Society. Immediately after paying, members shall share the payment details (date, amount, mode and transaction reference) on the Portal or with the Society’s office, so that the payment can be reconciled and a receipt issued on time.",
        "An online payment entry or transaction reference shall not, by itself, confirm that the Society has received the amount. A payment is recognised on successful realisation and reconciliation in the Society’s bank account and books of account.",
        "Receipts, balances and statements displayed on the Portal are provided for information and administrative convenience. Any discrepancy shall be verified against the Society’s bank records, books of account, supporting vouchers and other relevant records. A member may obtain a physical copy of any receipt from the Society’s office.",
        "The Society’s properly maintained books of account and duly audited financial statements remain the authoritative financial records, subject to applicable law and the rights of members to raise objections or seek inspection.",
        "The Portal shall not by itself create, alter, waive or extinguish any maintenance charge, interest, penalty or other liability. Such amounts must be supported by applicable law, the registered bye-laws and lawful resolutions or decisions of the competent Society authority.",
        "A Portal outage, technical error, failure to upload a bill, missing notification or temporary unavailability of an online payment facility shall not waive a lawful payment obligation. Members may obtain bills and payment instructions directly from the Society’s office or through another authorised method.",
        "Any dispute about a bill, payment, receipt, outstanding balance or financial entry may be submitted to the Managing Committee with supporting documents. The Society shall examine it and respond in accordance with applicable law and its established procedures.",
        "Interest on delayed payments and other consequences of default apply only as permitted by applicable law, the Rules, the registered bye-laws and valid resolutions of the competent Society authority."
      ]
    },
    DUES_SECTION,
    {
      "heading": "Records relating to the member’s unit",
      "clauses": [
        "Members shall provide the Society with the documents and information reasonably required for maintaining statutory registers, ownership records, occupancy records, accounts and other Society records, including: (a) the complete chain of registered title documents of the unit, from the builder’s agreement for sale to the latest owner, each with its Index II, to the extent available with the member; (b) relevant transfer, nomination or ownership-change documents; (c) the current registered leave-and-licence agreement and the police intimation or verification of each licensee; (d) details of past licensees and occupants, with their agreements and police intimation where available; (e) details of all persons currently occupying the unit, as required under applicable law or the registered bye-laws; (f) applications, declarations and correspondence relating to the unit; and (g) other documents lawfully required by the Society.",
        "The Society may request additional supporting documents where reasonably necessary to verify ownership, transfer, occupancy, permitted use or compliance with applicable law and the registered bye-laws.",
        "Members using the Portal shall upload these documents on the Portal and also hand over a self-attested physical copy at the Society’s office. The Society shall acknowledge each physical submission in writing, with an acknowledgment number and date recorded on the Portal. Members not using the Portal may submit physical copies at the office against the same acknowledgment.",
        "Before giving a unit on leave and licence, or permitting occupation by persons for whom prior intimation or documentation is required, the member shall inform the Society in writing and submit the applicable documents in accordance with law and the registered bye-laws.",
        "Members shall inform the Society in writing of relevant changes relating to ownership, transfer, nomination, mortgage, occupancy, leave and licence arrangements or use of the unit (including any change from residential to commercial use), as required by applicable law and the registered bye-laws.",
        "Documents submitted by a member shall be true, complete and unaltered copies to the best of the member’s knowledge. Any later correction or change shall be communicated to the Society.",
        "A member providing personal information about occupants, licensees or other persons shall do so only to the extent reasonably required for lawful Society purposes, and shall give those persons any notice, or obtain any authorisation, required under applicable data-protection law.",
        "The Society shall take reasonable steps to restrict access to title documents, identity documents and other confidential records to persons authorised for legitimate Society functions.",
        "The Portal is a supplementary record-management facility. Uploading a document shall not, by itself, constitute verification, acceptance, registration, approval or amendment of any statutory Society record.",
        "The Society’s statutory registers and records shall continue to be maintained as required by law. Members shall keep their own copies of important documents, applications and correspondence relating to their unit."
      ]
    },
    {
      "heading": "Grievances, complaints and disputes",
      "clauses": [
        "As a first step, members shall submit any grievance, complaint or request about Society administration, accounts, maintenance, records, services, staff or management in writing to the Managing Committee through: (a) the Portal, where the facility is available; (b) the Society’s registered email address or other officially notified email address; or (c) a written application at the Society’s office, against acknowledgment.",
        "The complaint should, wherever possible, include the relevant facts, dates, unit details and supporting documents.",
        "The Society shall acknowledge complaints and endeavour to give a written response within 30 days, depending on the nature and complexity of the matter and the availability of relevant records.",
        "The 30-day period is an administrative target. It is not a mandatory waiting period where a shorter statutory period, urgent relief, a limitation period or another legal remedy applies.",
        "Nothing in this Agreement prevents a member from approaching the Registrar or other competent authority, the Co-operative Court, the police, a consumer forum, a civil court or any other authority having jurisdiction, in accordance with applicable law.",
        "Submitting an internal complaint does not waive any statutory right, limitation period, legal remedy or right to seek urgent intervention."
      ]
    },
    {
      "heading": "Responsible communication and conduct",
      "clauses": [
        "Members and authorised users shall use the Portal and Society communication channels responsibly, and shall not knowingly submit or circulate fabricated information, forged documents or materially false statements.",
        "Users shall not impersonate another person, or threaten, intimidate, harass or unlawfully target any member, office-bearer, Managing Committee member, employee, watchman or security guard, housekeeping, garbage-collection or cleaning worker, service provider or other person associated with the Society.",
        "Users shall not knowingly make, publish, post, forward or circulate, by any means – including the Portal, Society communication channels, WhatsApp or other messaging groups, social media, email, print, posters or videos – any content about the Society or the persons named in clause 6.2 that is false, defamatory, abusive, obscene, threatening or discriminatory.",
        "Personal information, identity documents, bank details, private correspondence, photographs and CCTV footage relating to other members, occupants, employees or visitors shall not be accessed, copied, published or circulated without lawful authority or a legitimate permitted purpose.",
        "Members shall treat Society employees and service personnel with reasonable courtesy, and shall submit complaints about their conduct in writing to the Managing Committee.",
        "Nothing in this section restricts or prohibits: (a) truthful statements made in good faith; (b) bona fide opinions and fair comment on Society affairs; (c) raising questions or objections at General Body meetings; (d) lawful inspection of Society records; (e) good-faith complaints or representations to the Managing Committee; (f) complaints or representations to the Registrar or other competent authorities; or (g) any other activity protected under applicable law.",
        "Where a breach of this section is established, the Society may take proportionate action available under applicable law, the Rules, the registered bye-laws and lawful resolutions. Portal access may be restricted where reasonably necessary to protect the Portal, Society records or users, after following an appropriate process wherever practicable."
      ]
    },
    {
      "heading": "Personal data, privacy and confidentiality",
      "clauses": [
        "The Society may collect and process personal data reasonably necessary for legitimate Society functions, including: (a) maintaining member and unit records; (b) ownership, transfer and occupancy administration; (c) maintenance billing, payment reconciliation and receipts; (d) communication of notices and Society information; (e) security and administration of Society premises; (f) statutory and regulatory compliance; (g) audit, accounting and legal proceedings; and (h) other lawful functions of the Society.",
        "The Society shall make available a Member Privacy Notice explaining the categories of personal data collected, the purposes of processing, sharing arrangements, retention practices, available rights and how to raise a privacy request or grievance.",
        "Access to personal data shall be restricted to authorised Managing Committee members, employees, auditors, professional advisers, service providers or other persons who need it for legitimate Society functions, or as otherwise permitted or required by law.",
        "The Society shall not sell members’ personal data or allow its use for unrelated advertising, profiling or commercial purposes.",
        "Where data must be shared with auditors, statutory authorities, the Registrar, the police, courts, legal advisers or other competent authorities, the Society shall share only what is reasonably required for that lawful purpose.",
        "Members shall not use the Portal to collect, download, extract, disclose or circulate personal data of other members or occupants for unauthorised or unrelated purposes.",
        "Members may ask the Society to give access to, correct or update their personal information, subject to applicable law, verification and the Society’s statutory record-keeping obligations.",
        "Records required by law, including statutory registers, accounts, ownership records and relevant occupancy documents, shall be retained for the legally required period. Other records shall be retained in accordance with the Society’s documented retention practices and applicable law.",
        "Where consent is the legal basis for a particular processing activity, withdrawal of consent shall not require the Society to erase, or stop processing, records it is legally required or otherwise lawfully entitled to keep or process.",
        "The Society shall handle personal data in accordance with applicable law, including the Information Technology Act, 2000 and the Digital Personal Data Protection Act, 2023 and the rules under it, to the extent applicable and in force."
      ]
    },
    {
      "heading": "Portal security and availability",
      "clauses": [
        "The Society shall take reasonable administrative and technical measures to protect the Portal and Society records against unauthorised access, alteration, disclosure, loss or destruction.",
        "Users shall not attempt to bypass authentication, access another user’s account, probe or exploit Portal vulnerabilities, interfere with Portal availability, alter records without authorisation or introduce malicious code.",
        "Users shall promptly report any suspected account compromise, unauthorised disclosure, alteration or deletion, or other security incident to the Society through its officially notified contact channel.",
        "The Society shall assess reported security incidents and take reasonable steps to contain and recover from them, and shall make any notification required by applicable law.",
        "The Society may temporarily suspend Portal services for maintenance, upgrades, security incidents, technical failures or circumstances beyond its reasonable control, and shall endeavour to restore services within a reasonable period.",
        "The Society shall endeavour to keep backups of essential Portal information. The Portal is not the sole repository of the statutory registers, financial books or records the Society must maintain separately.",
        "The Portal, its records and its administration remain under the control of the Society. No developer or service provider acquires ownership of Society records, or any right to use member data for its own purposes, by providing services for the Portal."
      ]
    },
    {
      "heading": "Authority, access rights and user responsibility",
      "clauses": [
        "Portal access shall be granted to a member, or other person authorised by the Society, after reasonable verification of identity and authority.",
        "Access granted to a joint owner, family member, representative, occupant, licensee or other authorised user is limited to the permissions assigned by the Society.",
        "Portal access does not, by itself, confer membership, voting rights, ownership rights, management authority or the right to represent the member before the Society.",
        "A person using the Portal on behalf of a member does not acquire any independent membership right by holding Portal credentials.",
        "The member shall inform the Society of changes in ownership, authorised representation or occupancy that may require access to be changed, transferred or withdrawn.",
        "The Society may review and update access permissions to keep its records accurate and to protect the confidentiality and security of the Portal."
      ]
    },
    {
      "heading": "Suspension, withdrawal and alternative access",
      "clauses": [
        "The Society may suspend, restrict or withdraw Portal access for reasons including: (a) suspected unauthorised access or account compromise; (b) material misuse of the Portal; (c) a security or operational risk; (d) material breach of this Agreement; or (e) a change in ownership, occupancy or authorisation.",
        "Except where immediate action is reasonably necessary to protect security, records or users, the Society shall endeavour to inform the user of the reason and give an opportunity to clarify or rectify the issue.",
        "Any restriction shall be proportionate to its reason, and shall not be used to deny statutory rights or lawful access to Society records.",
        "During suspension or unavailability of the Portal, members may use the Society’s office or other officially notified channels for bills, receipts, notices, correspondence, record inspection and other lawful requests."
      ]
    },
    {
      "heading": "Electronic acceptance and record of the Agreement",
      "clauses": [
        "The user may accept this Agreement electronically by reading it with the declaration at its end and typing their full name as their signature, or by another authentication process approved by the Society.",
        "The Portal shall record the user’s name and registered email address, the unit, the date and time of acceptance, the Agreement version, the declaration accepted and the sign-in used.",
        "Electronic acceptance is governed by applicable law, including section 10A of the Information Technology Act, 2000.",
        "A copy of the accepted Agreement shall be emailed to the user’s registered email address, with a copy to the Society’s official email address, and kept in the Society’s records for the unit. The user may also download it from the Portal or ask the Society’s office for a copy.",
        "Acceptance by a person who is not the member applies to that person’s own use of the Portal within the authority granted. It does not, by itself, amend or replace the member’s statutory obligations."
      ]
    },
    {
      "heading": "Amendments to this Agreement",
      "clauses": [
        "The Managing Committee may amend this Agreement where required for legal compliance, administration, privacy, security or operational improvement, within its powers and subject to any General Body approval required under applicable law or the registered bye-laws.",
        "Material amendments shall be communicated to users through the Portal, registered email or another appropriate channel.",
        "Where renewed electronic acceptance is required, the Society shall keep the revised version and each user’s acceptance record.",
        "No amendment shall retrospectively remove statutory rights, create an unauthorised financial liability, override applicable law or restrict lawful remedies.",
        "If a user does not accept a revised version, the Society may pause that user’s use of the Portal until it is accepted. Alternative means of obtaining bills, receipts, notices and information, and of exercising statutory rights, shall remain available."
      ]
    },
    {
      "heading": "Official records and inspection rights",
      "clauses": [
        "The Portal facilitates access to information and records. It does not replace the Society’s statutory registers, original supporting documents, books of account or other records required by law.",
        "Whether a record is available online does not, by itself, decide whether a member is legally entitled to inspect or obtain a copy of it.",
        "Members may request inspection or copies of records in accordance with applicable law, the Rules and the registered bye-laws. The Society shall process such requests through the prescribed procedure.",
        "Where records contain confidential or personal information of other persons, the Society may apply lawful safeguards, such as redaction or controlled inspection, provided these do not defeat a member’s statutory inspection rights.",
        "Corrections to official Society records shall be made only by an authorised person, supported by appropriate documents and in accordance with applicable law and Society procedure. A Portal entry alone does not amend a statutory record."
      ]
    },
    {
      "heading": "Society control of Portal records",
      "clauses": [
        "The Portal, its Society identity, domain administration, official notices, member database and records kept for Society functions remain under the administrative control of the Society, subject to applicable law and third-party contractual rights.",
        "Only persons authorised by the Managing Committee shall publish, modify, remove, export or distribute official Society information through the Portal.",
        "Members shall not present personal views or unofficial communications as formal decisions, resolutions or notices of the Society."
      ]
    },
    {
      "heading": "General provisions",
      "clauses": [
        "This Agreement is governed by the laws of India.",
        "Subject to the jurisdiction and powers of statutory authorities and forums under applicable law, courts and authorities at Pune shall have jurisdiction in matters arising from this Agreement.",
        "If any provision of this Agreement is held invalid or unenforceable by a competent authority, the remaining provisions continue to operate to the extent legally permissible.",
        "This Agreement shall be read reasonably and in good faith, having regard to the lawful objectives of the Society and the rights of its members.",
        "Nothing in this Agreement creates an employer–employee relationship, partnership, agency or transfer of ownership between the Society and a Portal user."
      ]
    }
  ],
  "closing": "I confirm that I have read and understood this Member Portal Use Agreement and Undertaking and agree to comply with its terms while using the Portal. I understand that the Portal is an additional digital facility and that my rights and obligations under the Maharashtra Co-operative Societies Act, 1960, the Rules, the registered bye-laws and the lawful resolutions of the Society are not affected. I understand that the Society may use and process my personal data for legitimate Society functions in accordance with the Member Privacy Notice and applicable law. Where I am not the member of the unit, I accept this Agreement for my own use of the Portal, and the member remains responsible for the member’s obligations."
};

export const RELATION_TEXT = { owner: 'Owner (member)', jointOwner: 'Joint owner / associate member', family: 'Family member of the owner', tenant: 'Tenant / licensee', caretaker: 'Caretaker / authorised person' };

/** Editor text: "## Heading" lines start a section; every other non-empty line is a clause. */
export function sectionsToText(sections) {
  return (sections || []).map((s) => [`## ${s.heading}`, ...s.clauses].join('\n')).join('\n\n');
}
export function textToSections(text) {
  const out = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('##')) out.push({ heading: line.replace(/^#+\s*/, ''), clauses: [] });
    else if (out.length) out[out.length - 1].clauses.push(line.replace(/^(\d+[.)]|[-•*])\s+/, ''));
    else out.push({ heading: 'Terms', clauses: [line] });
  }
  return out.filter((s) => s.heading && s.clauses.length);
}

/**
 * The agreement as HTML. person: { name, email, unit, relation, mobile }; accepted: { signedName, when } or null.
 * The Drive script (Code.gs, agreementHtml_) renders the same layout for the PDF.
 */
export function agreementHTML(ag, person = {}, accepted = null) {
  let n = 0;
  return `<h1>${esc(ag.title)}</h1>
    <p class="meta-line">${esc(SOCIETY.name)}, ${esc(SOCIETY.reg)}. ${esc(SOCIETY.address)}. Version ${esc(ag.version ?? 'draft')}${ag.publishedOn ? `, published ${esc(ag.publishedOn)}` : ''}.</p>
    ${(ag.intro || []).map((p) => `<p>${esc(p)}</p>`).join('')}
    <h2>User</h2>
    <p><strong>${esc(person.name || '')}</strong>${person.relation ? `, ${esc(RELATION_TEXT[person.relation] || person.relation)}` : ''}<br>
      Unit ${esc(person.unit || '')}${person.email ? ` · ${esc(person.email)}` : ''}${person.mobile ? ` · +91 ${esc(person.mobile)}` : ''}</p>
    ${(ag.sections || []).map((s) => { n++; let c = 0; return `<h2>${n}. ${esc(s.heading)}</h2>${s.clauses.map((cl) => `<p class="clause"><span class="clause-no">${n}.${++c}</span> ${esc(cl)}</p>`).join('')}`; }).join('')}
    <p><strong>${esc(ag.closing || '')}</strong></p>
    ${accepted ? `<p class="meta-line"><strong>Accepted electronically</strong> by ${esc(accepted.signedName)} (${esc(person.email || '')}) on ${esc(accepted.when)}, version ${esc(ag.version)}.</p>` : ''}`;
}

/**
 * 3.22: the declaration printed above the signature (it replaces the four tick boxes). Typing one's full name and
 * pressing "I accept" accepts the agreement and this declaration; the statements are saved with the acceptance and
 * printed in the PDF copy.
 */
/** The declaration shown above the signature: with the dues line when the agreement has the dues section (3.33). */
export const DUES_DECLARATION = `I accept that the dues of my unit shown in the Society’s books, including arrears of earlier periods or of a previous owner, may be recovered on a detailed bill or statement, and that I may dispute any entry with proof within ${DUES_DAYS} days so that proven errors are corrected.`;
export function declarationFor(ag) {
  if (ag?.audience === 'tenant') return [...TENANT_DECLARATION];
  const heads = (ag?.sections || []).map((x) => x.heading || '');
  const extra = [heads.some((h) => /^Dues of the unit/i.test(h)) ? DUES_DECLARATION : '', heads.some((h) => /^Deemed Conveyance/i.test(h)) ? CONVEYANCE_DECLARATION : ''].filter(Boolean);
  return [MEMBER_DECLARATION[0], MEMBER_DECLARATION[1], ...extra, ...MEMBER_DECLARATION.slice(2)];
}
export const MEMBER_DECLARATION = [
  'I have read the whole agreement and I accept it.',
  'I will pay my dues on time and keep my unit’s records updated on the portal (title documents with Index II, rental agreements, police verification, occupant details), with physical copies at the Society office against acknowledgment.',
  'I will first write to the Society about any grievance, and will not defame the Society, its committee, staff or service personnel by any means, including social media.',
  'I consent to the Society keeping and using my personal data and documents as described in the agreement.'
];

/* ---------- 3.38: the tenant agreement (a separate agreement for tenants) ---------- */

/** Who accepts the tenant agreement instead of the member agreement (once a tenant version is published). */
export const TENANT_RELATIONS = ['tenant'];
export const isTenant = (p) => TENANT_RELATIONS.includes(p?.relation);
/** The version a person must accept: the tenant version for tenants when one is published, otherwise the member version. */
export function requiredVersion(settings, p) {
  const tv = Number(settings?.tenantVersion) || 0;
  return isTenant(p) && tv ? tv : Number(settings?.version) || 0;
}

/**
 * Draft for the Managing Committee: to be vetted by the Society's advocate against the registered bye-laws and the
 * law (MCS Act 1960, the Maharashtra Rent Control Act 1999, police intimation orders) and adopted by resolution
 * before it is published.
 */
const BUILT_IN_TENANT_AGREEMENT = {
  title: 'Tenant Agreement and Undertaking',
  audience: 'tenant',
  intro: [
    `This agreement is between ${SOCIETY.name} (“the Society”) and the tenant or licensee named below who occupies a flat, office or shop in the Society with the permission of its owner (“the Tenant”).`,
    'It sets out the rules the Tenant agrees to follow while living or working in the Society, and the terms on which the Tenant may use the Society’s website and app. It does not make the Tenant a member of the Society, and it does not change the owner’s own responsibility to the Society under the registered bye-laws.'
  ],
  sections: [
    { heading: 'Law, bye-laws and the owner’s responsibility', clauses: [
      'The Tenant shall follow the registered bye-laws of the Society, the resolutions and rules of the General Body and the Managing Committee as notified from time to time, and the law in force.',
      'The owner (member) of the unit remains responsible to the Society for the unit, its dues and the conduct of its occupants. The Society may inform the owner of any breach by the Tenant and ask the owner to take action.'
    ] },
    { heading: 'Rent agreement, renewal and police intimation', clauses: [
      'Before occupying the unit, the Tenant shall give the Society a copy of the registered leave and licence (rent) agreement for the unit, and of the intimation of the tenancy given to the police as required by law.',
      'Before the agreement ends, the Tenant shall give the Society a copy of the renewed agreement (and the police intimation for it) without fail. If it is not renewed, the Tenant shall inform the Society of the date of vacating the unit at least 15 days in advance.',
      'Copies may be uploaded on the portal; the Society may ask to see the originals.'
    ] },
    { heading: 'Information about the Tenant and the occupants', clauses: [
      'The Tenant has filled in, signed and given complete and true information about himself or herself and every person who will stay in or work from the unit: names, ages, mobile numbers, permanent address, photographs, identity proof, vehicle numbers and an emergency contact.',
      'The Tenant shall inform the Society in writing before any change: a new person staying, a person leaving, a new vehicle or a change of mobile number or email.'
    ] },
    { heading: 'Who may stay, and use of the unit', clauses: [
      'Only the persons declared to the Society shall stay in the unit. The Tenant shall not allow any other person to stay, shall not sub-let or share the unit, and shall never allow any person without valid identity or legal status to stay.',
      'The unit shall be used only for the purpose permitted by its owner, the Society and the law. No business shall be run from a residential unit, and no unlawful, immoral or dangerous activity shall be carried on in any unit or anywhere in the Society premises.'
    ] },
    { heading: 'Neighbours, noise and conduct', clauses: [
      'The Tenant and the occupants and visitors of the unit shall not disturb or cause nuisance to nearby residents by noise, music, quarrels, smells or in any other way, especially between 10 pm and 6 am.',
      'Smoking and drinking alcohol are not permitted in the Society premises — the common areas, lobbies, staircases, lifts, terrace, garden, parking and open spaces — and the Tenant shall not cause nuisance to others by smoking or drinking within the unit.',
      'No party, event, social or religious function or gathering, or playing of games, shall be held in the common areas, terrace, garden or parking of the Society, and no such activity shall be held in the unit in a way that disturbs others or crowds the Society premises.'
    ] },
    { heading: 'Cleanliness and waste', clauses: [
      'The Tenant shall not throw dust, garbage, water or any article from the unit, the balconies or windows, or in the staircases, lifts, corridors, parking or open spaces of the Society.',
      'Waste shall be kept segregated and handed over only as arranged by the Society.'
    ] },
    { heading: 'Water', clauses: [
      'Water shall be used carefully and only for genuine needs of the unit. It shall not be wasted, sold or taken outside the unit.',
      'The Tenant shall inform the Society and the owner at once of any leakage of a tap, pipe, tank, valve or drain in the unit or near it, and shall allow it to be repaired.'
    ] },
    { heading: 'Parking and vehicles', clauses: [
      'The Tenant shall park only in the place allotted to the unit or permitted by the Society, in the way laid down in the Society’s parking rules, and only the vehicles declared to the Society.',
      'The Tenant shall never park in another member’s parking, block any vehicle, gate, passage or fire exit, and shall not sit on, lean on, use or touch other persons’ vehicles.'
    ] },
    { heading: 'Committee, staff and residents', clauses: [
      'The Tenant shall treat the members of the Managing Committee, the Society’s staff, security and service personnel and all residents with respect, and shall follow their reasonable instructions given under the Society’s rules.',
      'Any complaint shall be made in writing to the Society; the Tenant shall not abuse, threaten or defame anyone, including on social media.'
    ] },
    { heading: 'Society property and alterations', clauses: [
      'The Tenant shall not damage, misuse, remove or deface any property of the Society: the building, walls, lifts, pumps, tanks, pipes, wiring, lights, gates, CCTV, garden, fire equipment, notice boards or anything else.',
      'The Tenant shall not make any alteration in the unit (flat, office or shop) or the building — to walls, beams, columns, slabs, plumbing, drainage, wiring, façade, balconies, doors, windows, grills or signboards — without the written permission of the owner and the Society, and the approvals required by law.'
    ] },
    { heading: 'Recovery of costs and damage', clauses: [
      'If the Tenant, an occupant or a visitor of the unit damages any property of the Society or causes the Society any expense, the Society has the right to recover the full cost of repair or replacement and all expenses, from the Tenant and from the owner of the unit.',
      'The amount may be charged to the account of the unit on a detailed bill with the details of the damage and the cost; the Tenant or the owner may dispute it in writing with proof within 10 days.'
    ] },
    { heading: 'Maintenance and other dues', clauses: [
      'Where the Tenant has agreed with the owner to pay the maintenance charges of the unit, the Tenant shall pay them in full by the due date on the Society’s bills, quoting the unit and the bill number. The owner remains responsible to the Society for any amount not paid.',
      'Charges payable by the Tenant for use of the Society’s facilities, and any amount recoverable under this agreement, shall be paid on time.'
    ] },
    { heading: 'Use of the Society’s website and app', clauses: [
      'The Tenant shall use the portal only for the Tenant’s own unit, shall keep the sign-in private, and shall not copy, share or misuse any information of the Society or of other members.',
      'The Society may keep and use the Tenant’s personal data and documents for the management of the Society and as required by law, and shall not share them with others except as required by law or with the owner of the unit.'
    ] },
    { heading: 'Breach', clauses: [
      'If the Tenant breaks this agreement, the Society may give a written notice, inform the owner and ask the owner to act under the rent agreement, recover any costs, suspend the Tenant’s access to the portal and the Society’s facilities as permitted by the bye-laws, and inform the police of any unlawful activity.'
    ] }
  ],
  closing: 'I have read this agreement, I have given complete and true information, and I agree to follow it for as long as I occupy the unit.'
};
/**
 * 4.0: a society may have its own tenant text (TENANT_AGREEMENT in defaults.js: title, intro, sections, closing); the
 * sections on the website and app, and on breach, are added after its own.
 */
export const DEFAULT_TENANT_AGREEMENT = SOC.TENANT_AGREEMENT
  ? { audience: 'tenant', ...SOC.TENANT_AGREEMENT,
    sections: [...SOC.TENANT_AGREEMENT.sections, ...BUILT_IN_TENANT_AGREEMENT.sections.filter((x) => /^Use of the Society’s website|^Breach/.test(x.heading))] }
  : BUILT_IN_TENANT_AGREEMENT;

export const TENANT_DECLARATION = [
  'I have read the whole Tenant Agreement and Undertaking and I accept it.',
  'I have given complete and true information about myself and everyone who will stay in or work from the unit, and I will give the rent agreement, its renewal and the police intimation to the Society without fail.',
  'I will not disturb neighbours, throw garbage, waste water, smoke or drink in the Society premises, hold gatherings in the common areas, park in others’ places or damage the Society’s property, and I accept that the Society may recover the cost of any damage.',
  'I consent to the Society keeping and using my personal data and documents as described in the agreement, and sharing them with the owner of the unit.'
];

/* ---------- 3.39: the owners' undertaking to share the cost of the Deemed Conveyance ---------- */

const inr = (n) => '₹ ' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const dmy = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.split('-').reverse().join('/') : iso || '');

/** The values the committee fills in (Members → agreements → Add the section on the Deemed Conveyance contribution). */
export const CONVEYANCE_DEFAULTS = {
  firm: 'Society First (societyfirst.co.in)', fileNo: '01977', workOrderDate: '2026-09-27', total: 360000,
  advancePct: 25, instalments: 3, instalmentPct: 25, days: 300, share: 0, units: 0
};

export const CONVEYANCE_DECLARATION = 'I undertake to pay my unit’s equal share of the Deemed Conveyance expenses with the maintenance on the bills, on time, and I accept that the Society may recover any delayed share with interest as permitted by the bye-laws; I have been informed of the process and will follow its updates from the Society office, the website and the Society’s messages.';

/** The section, with the committee's figures. c: CONVEYANCE_DEFAULTS shape. */
export function conveyanceSection(c) {
  const total = Number(c.total) || 0, share = Number(c.share) || 0, units = Number(c.units) || 0;
  const adv = Number(c.advancePct) || 0, n = Number(c.instalments) || 0, ip = Number(c.instalmentPct) || 0;
  return {
    heading: 'Deemed Conveyance: contribution and undertaking',
    clauses: [
      `The Society has engaged ${c.firm} to obtain the Deemed Conveyance of the land and building in favour of the Society before the Competent Authority (District Deputy Registrar, Co-operative Societies) under the Maharashtra Ownership Flats Act, 1963 — file no. ${c.fileNo}, work order dated ${dmy(c.workOrderDate)}. The conveyance is in the common interest of all members and has been pending for a long time.`,
      `The total expected cost, including the professional fees under the work order, is about ${inr(total)}. ${adv}% has been paid with the work order; the remaining ${100 - adv}% is payable in ${n} instalments of ${ip}% each, on or around the hearing dates. The process is expected to take about ${c.days} days from the date of the work order; the actual dates depend on the Competent Authority.`,
      `The cost is shared equally by the units of the Society${units ? ` (${units} units)` : ''}${share ? `: about ${inr(share)} for each unit` : ''}. The Society will put each unit’s share, or each instalment of it, on the unit’s maintenance bills with its details; amounts already charged to the unit for this purpose (shown on the bills as Deemed Conveyance Legal Fee) count towards it. The share may be revised on the actual cost, with the details given to the members.`,
      'The member undertakes to pay the unit’s share with the maintenance, by the due date on the bill. The share is part of the dues of the unit: it remains payable if the unit is sold or transferred before it is paid, and it is payable even if the member has not used, or does not need, any part of the process for himself or herself.',
      'If the share is not paid on time, the Society may recover it as dues of the unit, with interest on the delayed amount as permitted by the registered bye-laws and resolutions, and the costs of recovery. A member who has agreed and does not pay on time delays the conveyance for every member; the Society may also recover from that member any further cost caused by the delay.',
      'The member confirms that he or she has been informed of this process and its cost. Regular updates — hearing dates, payments made, documents filed and orders — are available from the Society office, on the Society’s website and app, and through the Society’s digital communications. The member may ask the Society for the accounts of the conveyance expenses at any time.'
    ]
  };
}
