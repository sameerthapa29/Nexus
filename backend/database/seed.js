/**
 * npm run seed
 * Resets the Nexus collections and loads realistic Asterion Nexus scenarios:
 *  - the disputed K-12 inspection (superseded guidance, suspended assignment, concurrent revision,
 *    duplicate offline resend, temporary exception) awaiting Project Lead review
 *  - a resolved sync conflict with a linked consolidated revision
 *  - an expired-during-booking certification and an overlapping booking (both rejected)
 *  - a specialist replacement waiting for fresh client approval
 *  - a withdrawn partner contribution still referenced by a completed inspection
 *  - a restricted client project and guidance hidden from people without access
 *  - conflicting corporate records (duplicate staff identifier) requiring verification
 *  - a correction under review that its own contributor may not approve
 * All times are relative to "now" so the scenarios stay current.
 */
const { config } = require('./env');
const { connectDB, disconnectDB, redact } = require('./db');
const M = require('../model');

const NOW = new Date();
const DAY = 86400000;
/** Date `d` days from now at hh:mm UTC (d may be negative). */
function at(d, hh = null, mm = 0) {
  const t = new Date(NOW.getTime() + d * DAY);
  if (hh !== null) t.setUTCHours(hh, mm, 0, 0);
  return t;
}

function signature(name) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="110" viewBox="0 0 320 110"><rect width="320" height="110" fill="white"/><path d="M15 75 C 45 20, 70 105, 100 55 S 150 30, 175 70 S 230 95, 255 45 S 290 60, 305 50" fill="none" stroke="#1e3a8a" stroke-width="3" stroke-linecap="round"/><text x="16" y="102" font-family="sans-serif" font-size="12" fill="#475569">${name}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

async function insert(Model, docs) {
  const prepared = docs.map((d) => {
    const doc = new Model(d);
    const err = doc.validateSync();
    if (err) throw new Error(`${Model.modelName} seed invalid: ${err.message}`);
    const obj = doc.toObject();
    if (Model.schema.options.timestamps) {
      obj.createdAt = d.createdAt || NOW;
      obj.updatedAt = d.updatedAt || d.createdAt || NOW;
    }
    return obj;
  });
  // Native insert: seeding is the one place allowed to write evidence with historical times.
  if (prepared.length) await Model.collection.insertMany(prepared);
  return prepared.length;
}

/* ------------------------------ reference data ------------------------------ */

const organisations = [
  { organisationId: 'ORG-AST-LON', name: 'Asterion London', type: 'INTERNAL_OFFICE', region: 'Europe' },
  { organisationId: 'ORG-AST-OSL', name: 'Asterion Oslo', type: 'INTERNAL_OFFICE', region: 'Europe' },
  { organisationId: 'ORG-AST-SGP', name: 'Asterion Singapore', type: 'INTERNAL_OFFICE', region: 'Asia-Pacific' },
  { organisationId: 'ORG-AST-HOU', name: 'Asterion Houston (acquired)', type: 'INTERNAL_OFFICE', region: 'Americas' },
  { organisationId: 'ORG-PTN-HELIX', name: 'Helix Integrity Partners', type: 'PARTNER', region: 'Europe' },
  { organisationId: 'ORG-CLI-NORDGAS', name: 'Nordgas Transmission', type: 'CLIENT', region: 'Europe' },
  { organisationId: 'ORG-CLI-MERIDIAN', name: 'Meridian Port Authority', type: 'CLIENT', region: 'Asia-Pacific' },
  { organisationId: 'ORG-CLI-ORION', name: 'Orion Midstream', type: 'CLIENT', region: 'Americas' },
];

const projects = [
  { projectId: 'PRJ-NG-201', name: 'Nordgas Compressor Station K-12 Inspection', clientOrganisationId: 'ORG-CLI-NORDGAS', leadOfficeId: 'ORG-AST-LON', region: 'Europe' },
  { projectId: 'PRJ-NG-202', name: 'Nordgas Terminal Valve Programme', clientOrganisationId: 'ORG-CLI-NORDGAS', leadOfficeId: 'ORG-AST-OSL', region: 'Europe' },
  { projectId: 'PRJ-HX-115', name: 'Helix Joint North Sea Survey', clientOrganisationId: null, leadOfficeId: 'ORG-AST-LON', region: 'Europe' },
  { projectId: 'PRJ-MP-310', name: 'Meridian Port Crane Integrity', clientOrganisationId: 'ORG-CLI-MERIDIAN', leadOfficeId: 'ORG-AST-SGP', region: 'Asia-Pacific' },
  { projectId: 'PRJ-OR-900', name: 'Orion Line 7 Pipeline Assessment', clientOrganisationId: 'ORG-CLI-ORION', leadOfficeId: 'ORG-AST-HOU', region: 'Americas', restricted: true },
];

const persons = [
  { personId: 'P-1001', name: 'Amira Okafor', role: 'FIELD_ENGINEER', organisationId: 'ORG-AST-LON', experienceYears: 9, specialisms: ['Pressure systems'] },
  { personId: 'P-1002', name: 'Daniel Reyes', role: 'PROJECT_LEAD', organisationId: 'ORG-AST-LON', experienceYears: 15 },
  { personId: 'P-1003', name: 'Mei Tanaka', role: 'KNOWLEDGE_STEWARD', organisationId: 'ORG-AST-SGP', experienceYears: 12 },
  { personId: 'P-1004', name: 'Lars Henriksen', role: 'KNOWLEDGE_AUTHOR', organisationId: 'ORG-PTN-HELIX', experienceYears: 11 },
  { personId: 'P-1005', name: 'Priya Nair', role: 'KNOWLEDGE_REVIEWER', organisationId: 'ORG-AST-LON', experienceYears: 14 },
  { personId: 'P-1006', name: 'Tomas Vidal', role: 'KNOWLEDGE_REVIEWER', organisationId: 'ORG-AST-HOU', experienceYears: 18 },
  { personId: 'P-1007', name: 'Grace Whitfield', role: 'DIRECTOR', organisationId: 'ORG-AST-LON', experienceYears: 22 },
  { personId: 'P-1008', name: 'Kenji Sato', role: 'FIELD_ENGINEER', organisationId: 'ORG-AST-SGP', experienceYears: 4, specialisms: ['Crane structures'] },
  { personId: 'P-1009', name: 'Elena Petrova', role: 'FIELD_ENGINEER', organisationId: 'ORG-PTN-HELIX', experienceYears: 10, specialisms: ['Pressure systems', 'Crane structures'] },
  { personId: 'P-1010', name: 'Samuel Adeyemi', role: 'PROJECT_USER', organisationId: 'ORG-AST-HOU', experienceYears: 6, legacyIds: ['HOU-4471'] },
  { personId: 'P-1011', name: 'Hannah Cole', role: 'PROJECT_LEAD', organisationId: 'ORG-AST-SGP', experienceYears: 13 },
  { personId: 'P-1012', name: 'Ravi Menon', role: 'FIELD_ENGINEER', organisationId: 'ORG-AST-HOU', experienceYears: 8, specialisms: ['Pressure systems', 'Coatings'] },
  { personId: 'P-1013', name: 'Ingrid Solberg', role: 'FIELD_ENGINEER', organisationId: 'ORG-AST-OSL', experienceYears: 7, specialisms: ['Pressure systems'] },
];

function perm(personId, projectId, { client = true, status = 'PERMITTED', conflict = false, reason = '', records = null } = {}) {
  return {
    personId,
    projectId,
    accessStatus: status,
    hasConflict: conflict,
    clientAuthorized: client,
    reason,
    sourceRecords: records || [
      { source: 'HR', granted: true, issuedAt: at(-120), receivedAt: at(-120) },
      { source: 'PROJECT', granted: true, issuedAt: at(-90), receivedAt: at(-90) },
      ...(client ? [{ source: 'CLIENT', granted: true, issuedAt: at(-85), receivedAt: at(-84) }] : []),
    ],
  };
}

const permissions = [
  perm('P-1001', 'PRJ-NG-201'),
  perm('P-1001', 'PRJ-NG-202'),
  perm('P-1001', 'PRJ-HX-115', { client: false }),
  perm('P-1002', 'PRJ-NG-201'),
  perm('P-1002', 'PRJ-NG-202'),
  perm('P-1002', 'PRJ-HX-115', { client: false }),
  perm('P-1003', 'PRJ-NG-201'),
  perm('P-1003', 'PRJ-NG-202'),
  perm('P-1003', 'PRJ-MP-310'),
  perm('P-1003', 'PRJ-HX-115', { client: false }),
  perm('P-1004', 'PRJ-HX-115', { client: false }),
  perm('P-1004', 'PRJ-NG-201'),
  perm('P-1005', 'PRJ-NG-201'),
  perm('P-1005', 'PRJ-NG-202'),
  perm('P-1006', 'PRJ-NG-201'),
  perm('P-1006', 'PRJ-OR-900'),
  perm('P-1007', 'PRJ-NG-201'),
  perm('P-1007', 'PRJ-MP-310'),
  perm('P-1008', 'PRJ-MP-310'),
  // Partner engineer on two competing clients' projects with one professional identity.
  perm('P-1009', 'PRJ-NG-201'),
  perm('P-1009', 'PRJ-MP-310'),
  // ...but not on Nordgas' list for the terminal programme.
  perm('P-1009', 'PRJ-NG-202', {
    client: false,
    records: [
      { source: 'HR', granted: true, issuedAt: at(-120), receivedAt: at(-120) },
      { source: 'PROJECT', granted: true, issuedAt: at(-30), receivedAt: at(-30) },
      { source: 'CLIENT', granted: false, issuedAt: at(-28), receivedAt: at(-27), note: 'Not on Nordgas terminal personnel list' },
    ],
  }),
  perm('P-1010', 'PRJ-OR-900'),
  // Duplicate staff identifier from the acquired Houston office: HR and project system disagree.
  perm('P-1010', 'PRJ-NG-201', {
    status: 'VERIFICATION_REQUIRED',
    conflict: true,
    reason: 'HR record HOU-4471 (acquired office identifier) shows the engagement ended, while the project system lists active membership.',
    records: [
      { source: 'PROJECT', granted: true, issuedAt: at(-20), receivedAt: at(-20) },
      { source: 'CLIENT', granted: true, issuedAt: at(-19), receivedAt: at(-19) },
      { source: 'HR', granted: false, issuedAt: at(-3), receivedAt: at(-2), note: 'Matched via legacy identifier HOU-4471' },
    ],
  }),
  perm('P-1011', 'PRJ-MP-310'),
  perm('P-1012', 'PRJ-NG-201'),
  perm('P-1012', 'PRJ-OR-900'),
  perm('P-1013', 'PRJ-NG-201'),
  perm('P-1013', 'PRJ-NG-202'),
];

const PSI = 'Pressure Systems Inspector L3';
const CSI = 'Crane Structural Inspector';
const certifications = [
  { certificationId: 'CERT-1001-PSI2', specialistId: 'P-1001', title: 'Pressure Systems Inspector L2', issuer: 'BINDT', validFrom: at(-1500), validUntil: at(-400), verified: true },
  { certificationId: 'CERT-1001-PSI3', specialistId: 'P-1001', title: PSI, issuer: 'BINDT', validFrom: at(-400), validUntil: at(300), verified: true },
  { certificationId: 'CERT-1008-CSI', specialistId: 'P-1008', title: CSI, issuer: 'MPA Singapore', validFrom: at(-200), validUntil: at(500), verified: true },
  { certificationId: 'CERT-1009-PSI3', specialistId: 'P-1009', title: PSI, issuer: 'DNV', validFrom: at(-100), validUntil: at(600), verified: true },
  { certificationId: 'CERT-1009-CSI', specialistId: 'P-1009', title: CSI, issuer: 'DNV', validFrom: at(-50), validUntil: at(700), verified: true },
  // Expires in five days: any booking spanning that date is refused (BR05).
  { certificationId: 'CERT-1012-PSI3', specialistId: 'P-1012', title: PSI, issuer: 'ASME', validFrom: at(-700), validUntil: at(5, 17, 0), verified: true },
  { certificationId: 'CERT-1012-COAT', specialistId: 'P-1012', title: 'Pipeline Coating Assessor', issuer: 'AMPP', validFrom: at(-300), validUntil: at(400), verified: true },
  { certificationId: 'CERT-1013-PSI3', specialistId: 'P-1013', title: PSI, issuer: 'DNV', validFrom: at(-300), validUntil: at(400), verified: true },
  // Renewal not yet verified (pending certification check).
  { certificationId: 'CERT-1013-CSI', specialistId: 'P-1013', title: CSI, issuer: 'DNV', validFrom: at(-10), validUntil: at(720), verified: false },
];

/* ------------------------------ knowledge ------------------------------ */

const psvContribs = (from = null) => [
  { contributionId: 'CON-PSV-AST', ownerOrganisationId: 'ORG-AST-LON', contributorId: 'P-1002', section: 'Sections 1-4: scope, isolation, bench testing', inheritedFrom: from },
  { contributionId: 'CON-PSV-HLX', ownerOrganisationId: 'ORG-PTN-HELIX', contributorId: 'P-1004', section: 'Section 6: in-situ set pressure verification', inheritedFrom: from },
  { contributionId: 'CON-PSV-HOU', ownerOrganisationId: 'ORG-AST-HOU', contributorId: 'P-1006', section: 'Section 5.3: isolation sequence for twin valves', inheritedFrom: from },
  {
    contributionId: 'CON-PSV-NG-APPX',
    ownerOrganisationId: 'ORG-CLI-NORDGAS',
    contributorId: null,
    section: 'Appendix A: K-12 installation specifics',
    permissionStatus: 'RESTRICTED',
    restrictedReuse: true,
    notes: 'Client permits consultation at K-12 only; not to be incorporated into shared guidance.',
    inheritedFrom: from,
  },
];

const resourceVersions = [
  {
    resourceId: 'RES-PSV-001',
    title: 'Pressure Relief Valve Inspection Procedure',
    versionId: 'RES-PSV-001-v1',
    versionNumber: 1,
    variant: 'BASE',
    applicability: 'Gas compression installations, twin-valve manifolds',
    status: 'SUPERSEDED',
    authorId: 'P-1003',
    content:
      '1. Confirm permit and isolation.\n2. Record nameplate data.\n5.3 Twin valves: isolate the DOWNSTREAM valve first, then vent the body cavity before lifting.\n6. Verify set pressure in situ with calibrated gauge (±3%).',
    contributions: psvContribs(),
    reviews: [{ reviewerId: 'P-1005', versionId: 'RES-PSV-001-v1', outcome: 'APPROVED', reviewedAt: at(-190), notes: 'Approved for joint project use.' }],
    statusHistory: [
      { status: 'IN_REVIEW', at: at(-200), by: 'P-1003', note: 'New resource' },
      { status: 'APPROVED', at: at(-190), by: 'P-1005', note: '1 approval(s) recorded' },
      { status: 'SUPERSEDED', at: at(-5, 10, 0), by: 'P-1005', note: 'Superseded by RES-PSV-001-v2' },
    ],
    approvedAt: at(-190),
    supersededBy: 'RES-PSV-001-v2',
    createdAt: at(-200),
  },
  {
    resourceId: 'RES-PSV-001',
    title: 'Pressure Relief Valve Inspection Procedure',
    versionId: 'RES-PSV-001-v2',
    versionNumber: 2,
    variant: 'BASE',
    applicability: 'Gas compression installations, twin-valve manifolds',
    status: 'APPROVED',
    authorId: 'P-1003',
    basedOnVersionId: 'RES-PSV-001-v1',
    content:
      '1. Confirm permit and isolation.\n2. Record nameplate data.\n5.3 Twin valves: isolate the UPSTREAM valve first, confirm zero energy at the bleed, then vent the body cavity.\n6. Verify set pressure in situ with calibrated gauge (±3%).',
    contributions: psvContribs('RES-PSV-001-v1'),
    reviews: [{ reviewerId: 'P-1005', versionId: 'RES-PSV-001-v2', outcome: 'APPROVED', reviewedAt: at(-5, 10, 0), notes: 'Correction to 5.3 isolation order.' }],
    statusHistory: [
      { status: 'IN_REVIEW', at: at(-10), by: 'P-1003', note: 'Derived from RES-PSV-001-v1' },
      { status: 'APPROVED', at: at(-5, 10, 0), by: 'P-1005', note: '1 approval(s) recorded' },
    ],
    approvedAt: at(-5, 10, 0),
    createdAt: at(-10),
  },
  {
    resourceId: 'RES-PSV-001',
    title: 'Pressure Relief Valve Inspection Procedure',
    versionId: 'RES-PSV-001-v3',
    versionNumber: 3,
    variant: 'NO (Norwegian translation, Oslo)',
    applicability: 'Norwegian installations; includes local cold-weather venting step',
    status: 'APPROVED',
    authorId: 'P-1003',
    basedOnVersionId: 'RES-PSV-001-v1',
    content:
      '(Oversatt) 1. Bekreft arbeidstillatelse.\n5.3 Tvillingventiler: isoler NEDSTRØMS ventil først.\n5.4 LOKAL ENDRING: forvarm ventilhus ved temperatur under -15 °C.',
    contributions: psvContribs('RES-PSV-001-v1')
      .filter((c) => c.contributionId !== 'CON-PSV-NG-APPX')
      .concat([{ contributionId: 'CON-PSV-OSL-54', ownerOrganisationId: 'ORG-AST-OSL', contributorId: 'P-1013', section: '5.4 local cold-weather modification' }]),
    reviews: [{ reviewerId: 'P-1005', versionId: 'RES-PSV-001-v3', outcome: 'APPROVED', reviewedAt: at(-150), notes: 'Regional variant approved for Norway.' }],
    statusHistory: [
      { status: 'IN_REVIEW', at: at(-160), by: 'P-1003', note: 'Derived from RES-PSV-001-v1' },
      { status: 'APPROVED', at: at(-150), by: 'P-1005', note: '1 approval(s) recorded' },
    ],
    approvedAt: at(-150),
    createdAt: at(-160),
  },
  {
    resourceId: 'RES-PSV-001',
    title: 'Pressure Relief Valve Inspection Procedure',
    versionId: 'RES-PSV-001-v4',
    versionNumber: 4,
    variant: 'BASE',
    applicability: 'Gas compression installations, twin-valve manifolds',
    status: 'IN_REVIEW',
    authorId: 'P-1004',
    basedOnVersionId: 'RES-PSV-001-v2',
    content:
      '1. Confirm permit and isolation.\n2. Record nameplate data.\n5.3 Twin valves: isolate the UPSTREAM valve first, confirm zero energy at the bleed, vent the cavity, and record the bleed reading on the inspection form.\n6. Verify set pressure in situ with calibrated gauge (±2%).',
    contributions: psvContribs('RES-PSV-001-v2').filter((c) => c.contributionId !== 'CON-PSV-NG-APPX'),
    requiredApprovals: 2,
    reviews: [{ reviewerId: 'P-1005', versionId: 'RES-PSV-001-v4', outcome: 'APPROVED', reviewedAt: at(-1), notes: 'Tighter tolerance is justified.' }],
    statusHistory: [{ status: 'IN_REVIEW', at: at(-2), by: 'P-1004', note: 'Derived from RES-PSV-001-v2' }],
    createdAt: at(-2),
  },
  {
    resourceId: 'RES-CRN-002',
    title: 'Port Crane Weld Inspection Guide',
    versionId: 'RES-CRN-002-v1',
    versionNumber: 1,
    variant: 'BASE',
    applicability: 'Ship-to-shore cranes, boom and sill-beam welds',
    status: 'APPROVED',
    authorId: 'P-1003',
    content: '1. Visual inspection of boom welds.\n2. MPI on sill-beam toes.\n3. Phased-array UT settings per Annex H (Helix).',
    contributions: [
      { contributionId: 'CON-CRN-SGP', ownerOrganisationId: 'ORG-AST-SGP', contributorId: 'P-1003', section: 'Sections 1-2' },
      { contributionId: 'CON-CRN-HLX', ownerOrganisationId: 'ORG-PTN-HELIX', contributorId: 'P-1004', section: 'Annex H: phased-array UT settings' },
    ],
    reviews: [{ reviewerId: 'P-1005', versionId: 'RES-CRN-002-v1', outcome: 'APPROVED', reviewedAt: at(-90), notes: '' }],
    statusHistory: [
      { status: 'IN_REVIEW', at: at(-95), by: 'P-1003', note: 'New resource' },
      { status: 'APPROVED', at: at(-90), by: 'P-1005', note: '1 approval(s) recorded' },
    ],
    approvedAt: at(-90),
    createdAt: at(-95),
  },
  {
    resourceId: 'RES-UTT-003',
    title: 'Ultrasonic Thickness Survey Method',
    versionId: 'RES-UTT-003-v1',
    versionNumber: 1,
    variant: 'BASE',
    applicability: 'Offshore pipework, splash zone',
    status: 'WITHDRAWN',
    authorId: 'P-1004',
    content: 'Helix method: 5 MHz dual-element probe, 50 mm grid, record minimum of four readings per cell.',
    contributions: [
      {
        contributionId: 'CON-UTT-HLX',
        ownerOrganisationId: 'ORG-PTN-HELIX',
        contributorId: 'P-1004',
        section: 'Entire method',
        permissionStatus: 'REVOKED',
        withdrawn: true,
        withdrawnAt: at(-20),
        withdrawalRequested: true,
        withdrawalRequestedBy: 'P-1004',
      },
    ],
    reviews: [{ reviewerId: 'P-1005', versionId: 'RES-UTT-003-v1', outcome: 'APPROVED', reviewedAt: at(-120), notes: '' }],
    statusHistory: [
      { status: 'IN_REVIEW', at: at(-125), by: 'P-1004', note: 'New resource' },
      { status: 'APPROVED', at: at(-120), by: 'P-1005', note: '1 approval(s) recorded' },
      { status: 'WITHDRAWN', at: at(-20), by: 'P-1003', note: 'Contribution of ORG-PTN-HELIX withdrawn: partner requested withdrawal' },
    ],
    approvedAt: at(-120),
    withdrawalReason: 'Partner requested withdrawal of its contribution.',
    createdAt: at(-125),
  },
  {
    resourceId: 'RES-ORN-004',
    title: 'Orion Line 7 Coating Assessment Notes',
    versionId: 'RES-ORN-004-v1',
    versionNumber: 1,
    variant: 'BASE',
    applicability: 'Orion Line 7 only',
    status: 'APPROVED',
    restrictedClient: 'ORG-CLI-ORION',
    projectId: 'PRJ-OR-900',
    authorId: 'P-1006',
    content: 'Confidential: holiday-test voltages and coating repair limits agreed with Orion Midstream.',
    contributions: [{ contributionId: 'CON-ORN-CLI', ownerOrganisationId: 'ORG-CLI-ORION', contributorId: null, section: 'Client specification', permissionStatus: 'RESTRICTED', restrictedReuse: true }],
    reviews: [{ reviewerId: 'P-1005', versionId: 'RES-ORN-004-v1', outcome: 'APPROVED', reviewedAt: at(-30), notes: '' }],
    statusHistory: [
      { status: 'IN_REVIEW', at: at(-32), by: 'P-1006', note: 'New resource' },
      { status: 'APPROVED', at: at(-30), by: 'P-1005', note: '1 approval(s) recorded' },
    ],
    approvedAt: at(-30),
    createdAt: at(-32),
  },
  {
    // Near-duplicate from the acquired Houston office (counted by the duplication metric).
    resourceId: 'RES-PSV-005',
    title: 'Pressure relief valve inspection procedure',
    versionId: 'RES-PSV-005-v1',
    versionNumber: 1,
    variant: 'BASE',
    applicability: 'Houston legacy procedure',
    status: 'APPROVED',
    authorId: 'P-1006',
    content: 'Legacy procedure HOU-PSV-07 imported during acquisition.',
    contributions: [{ contributionId: 'CON-PSV5-HOU', ownerOrganisationId: 'ORG-AST-HOU', contributorId: 'P-1006', section: 'Entire document' }],
    reviews: [{ reviewerId: 'P-1005', versionId: 'RES-PSV-005-v1', outcome: 'APPROVED', reviewedAt: at(-300), notes: 'Imported' }],
    statusHistory: [
      { status: 'IN_REVIEW', at: at(-305), by: 'P-1006', note: 'Imported' },
      { status: 'APPROVED', at: at(-300), by: 'P-1005', note: 'Imported' },
    ],
    approvedAt: at(-300),
    createdAt: at(-305),
  },
];

/* ------------------------------ bookings ------------------------------ */

function booking(id, o) {
  return {
    bookingId: id,
    requestedBy: 'P-1002',
    minExperienceYears: 5,
    requiredCertification: PSI,
    clientAcceptedPersonId: o.status === 'CONFIRMED' || o.accepted ? o.specialistId : null,
    clientAcceptedAt: o.status === 'CONFIRMED' || o.accepted ? o.confirmedAt : null,
    ...o,
  };
}

const bookings = [
  // Partial-day slot tomorrow morning.
  booking('BKG-SEED-001', {
    projectId: 'PRJ-NG-201', specialistId: 'P-1001', startTime: at(1, 9, 0), endTime: at(1, 13, 0), status: 'CONFIRMED',
    requestedAt: at(-3), confirmedAt: at(-2), dependentArrangements: ['K-12 site induction slot 08:30'],
  }),
  // Another office tried to extend into the same morning: refused as overlapping (BR05).
  booking('BKG-SEED-002', {
    projectId: 'PRJ-NG-202', specialistId: 'P-1001', requestedBy: 'P-1002', startTime: at(1, 11, 0), endTime: at(1, 17, 0), status: 'REJECTED',
    requestedAt: at(-2, 15, 0), rejectionReason: 'Overlaps BKG-SEED-001 (Nordgas Compressor Station K-12 Inspection, 09:00-13:00).',
  }),
  // Specialist replacement waiting for fresh client approval (BR06).
  booking('BKG-SEED-003', {
    projectId: 'PRJ-MP-310', specialistId: 'P-1008', requestedBy: 'P-1011', startTime: at(4, 8, 0), endTime: at(6, 17, 0), minExperienceYears: 3,
    requiredCertification: CSI, status: 'CONFIRMED', requestedAt: at(-6), confirmedAt: at(-5),
    dependentArrangements: ['Flight SIN-PEN booked for Kenji Sato', 'Meridian port access badge MPA-22817 issued'],
  }),
  booking('BKG-SEED-004', {
    projectId: 'PRJ-MP-310', specialistId: 'P-1009', requestedBy: 'P-1011', startTime: at(4, 8, 0), endTime: at(6, 17, 0), minExperienceYears: 3,
    requiredCertification: CSI, status: 'PENDING_REAPPROVAL', replacesBookingId: 'BKG-SEED-003', requestedAt: at(-1),
    notes: 'Kenji needed on urgent Singapore inspection; client must approve Elena.',
  }),
  // Certification expires mid-booking (BR05).
  booking('BKG-SEED-005', {
    projectId: 'PRJ-NG-201', specialistId: 'P-1012', startTime: at(3, 8, 0), endTime: at(8, 16, 0), status: 'REJECTED', requestedAt: at(-1, 9, 0),
    rejectionReason: `${PSI} expires during the booking.`,
  }),
  // The disputed field assignment: suspended pending certification check while the engineer was offline.
  booking('BKG-SEED-006', {
    projectId: 'PRJ-NG-201', specialistId: 'P-1001', startTime: at(-6, 7, 0), endTime: at(-3, 18, 0), status: 'SUSPENDED',
    requestedAt: at(-15), confirmedAt: at(-14), suspendedAt: at(-5, 14, 0), suspensionReason: 'Pending certification check after correction to 5.3',
  }),
  booking('BKG-SEED-007', {
    projectId: 'PRJ-NG-201', specialistId: 'P-1013', startTime: at(-4, 7, 0), endTime: at(-4, 18, 0), status: 'CONFIRMED', requestedAt: at(-6), confirmedAt: at(-5, 9, 0),
  }),
  booking('BKG-SEED-008', {
    projectId: 'PRJ-NG-201', specialistId: 'P-1001', startTime: at(-12, 8, 0), endTime: at(-12, 16, 0), status: 'CONFIRMED', requestedAt: at(-20), confirmedAt: at(-18),
  }),
  // On site today, so a live submission by Amira can be accepted.
  booking('BKG-SEED-015', {
    projectId: 'PRJ-NG-201', specialistId: 'P-1001', startTime: at(0, 0, 0), endTime: at(0, 23, 59), status: 'CONFIRMED', requestedAt: at(-4), confirmedAt: at(-3),
  }),
  // History (metrics + evidence for earlier inspections).
  booking('BKG-SEED-009', { projectId: 'PRJ-NG-202', specialistId: 'P-1013', startTime: at(-30, 8, 0), endTime: at(-30, 15, 0), status: 'CONFIRMED', requestedAt: at(-36), confirmedAt: at(-35) }),
  booking('BKG-SEED-010', { projectId: 'PRJ-NG-202', specialistId: 'P-1001', startTime: at(-21, 8, 0), endTime: at(-20, 16, 0), status: 'CONFIRMED', requestedAt: at(-26), confirmedAt: at(-24) }),
  booking('BKG-SEED-011', { projectId: 'PRJ-NG-202', specialistId: 'P-1013', startTime: at(-21, 8, 0), endTime: at(-21, 12, 0), status: 'CONFIRMED', requestedAt: at(-23), confirmedAt: at(-22, 18, 0) }),
  booking('BKG-SEED-012', { projectId: 'PRJ-HX-115', specialistId: 'P-1001', startTime: at(-60, 7, 0), endTime: at(-59, 17, 0), status: 'CONFIRMED', requestedAt: at(-70), confirmedAt: at(-66), requiredCertification: null }),
  booking('BKG-SEED-013', {
    projectId: 'PRJ-MP-310', specialistId: 'P-1008', requestedBy: 'P-1011', startTime: at(-40, 8, 0), endTime: at(-40, 17, 0), status: 'CONFIRMED',
    requestedAt: at(-45), confirmedAt: at(-43), minExperienceYears: 3, requiredCertification: CSI,
  }),
  booking('BKG-SEED-014', {
    projectId: 'PRJ-OR-900', specialistId: 'P-1012', requestedBy: 'P-1006', startTime: at(-15, 8, 0), endTime: at(-15, 17, 0), status: 'CONFIRMED',
    requestedAt: at(-19), confirmedAt: at(-18), requiredCertification: 'Pipeline Coating Assessor',
  }),
];

/* ------------------------------ inspections ------------------------------ */

const g = (versionId, status, downloadedAt) => ({ versionId, status, downloadedAt });

const inspections = [
  // --- Disputed K-12 inspection chain (open conflict for live demo) ---
  {
    inspectionId: 'INS-NG201-K12-007', projectId: 'PRJ-NG-201', submissionId: 'SUB-SEED-0701', revisionOf: null,
    resourceVersionId: 'RES-PSV-001-v1', guidanceVersionAtCapture: g('RES-PSV-001-v1', 'APPROVED', at(-14)),
    engineerId: 'P-1001', observations: 'PSV-12A and 12B bench-tested. 12B set pressure 2.5% high, within tolerance. Body cavity vented downstream-first per 5.3.',
    clientSignatureRef: signature('J. Lindqvist, Nordgas'), clientSignatory: 'J. Lindqvist (Nordgas site manager)',
    signedAt: at(-12, 14, 30), capturedAt: at(-12, 13, 0), receivedAt: at(-12, 18, 0), status: 'ACCEPTED', conflictNotes: [], createdAt: at(-12, 18, 0),
  },
  {
    inspectionId: 'INS-NG201-K12-007', projectId: 'PRJ-NG-201', submissionId: 'SUB-SEED-0702', revisionOf: 'SUB-SEED-0701',
    resourceVersionId: 'RES-PSV-001-v2', guidanceVersionAtCapture: g('RES-PSV-001-v2', 'APPROVED', at(-5, 11, 0)),
    engineerId: 'P-1013', observations: 'Second team re-inspection: 12B re-lapped and retested at set pressure (+0.8%). Isolation performed upstream-first per corrected 5.3.',
    clientSignatureRef: signature('J. Lindqvist, Nordgas'), clientSignatory: 'J. Lindqvist (Nordgas site manager)',
    signedAt: at(-4, 15, 0), capturedAt: at(-4, 13, 0), receivedAt: at(-4, 17, 0), status: 'ACCEPTED', conflictNotes: [], createdAt: at(-4, 17, 0),
  },
  {
    inspectionId: 'INS-NG201-K12-007', projectId: 'PRJ-NG-201', submissionId: 'SUB-SEED-0703', revisionOf: 'SUB-SEED-0701',
    resourceVersionId: 'RES-PSV-001-v1', guidanceVersionAtCapture: g('RES-PSV-001-v1', 'APPROVED', at(-14)),
    engineerId: 'P-1001', observations: 'Offline follow-up: 12A pilot replaced; 12B leak-by observed at 92% of set. Recommend valve replacement at next shutdown. Isolation downstream-first per downloaded 5.3.',
    clientSignatureRef: signature('H. Berg, Nordgas'), clientSignatory: 'H. Berg (Nordgas operations)',
    signedAt: at(-4, 16, 0), capturedAt: at(-4, 14, 0), receivedAt: at(-1, 9, 0), status: 'CONFLICT_REVIEW',
    conflictNotes: [
      'Guidance RES-PSV-001-v1 was SUPERSEDED when the inspection was signed.',
      'Assignment SUSPENDED: Assignment suspended pending certification check after correction to 5.3.',
      'Inspection INS-NG201-K12-007 was revised (submission SUB-SEED-0702 by P-1013) after the copy this device started from (SUB-SEED-0701).',
    ],
    createdAt: at(-1, 9, 0),
  },
  // --- Resolved sync conflict with a linked consolidated revision ---
  {
    inspectionId: 'INS-NG202-TV-003', projectId: 'PRJ-NG-202', submissionId: 'SUB-SEED-0301', revisionOf: null,
    resourceVersionId: 'RES-PSV-001-v1', guidanceVersionAtCapture: g('RES-PSV-001-v1', 'APPROVED', at(-31)),
    engineerId: 'P-1013', observations: 'Terminal valves TV-1..TV-6 baseline survey. TV-4 seat erosion noted.',
    clientSignatureRef: signature('K. Aas, Nordgas'), clientSignatory: 'K. Aas (Nordgas terminal)',
    signedAt: at(-30, 13, 0), capturedAt: at(-30, 11, 0), receivedAt: at(-30, 16, 0), status: 'ACCEPTED', conflictNotes: [], createdAt: at(-30, 16, 0),
  },
  {
    inspectionId: 'INS-NG202-TV-003', projectId: 'PRJ-NG-202', submissionId: 'SUB-SEED-0303', revisionOf: 'SUB-SEED-0301',
    resourceVersionId: 'RES-PSV-001-v1', guidanceVersionAtCapture: g('RES-PSV-001-v1', 'APPROVED', at(-22)),
    engineerId: 'P-1013', observations: 'TV-4 seat replaced; retest passed.',
    clientSignatureRef: signature('K. Aas, Nordgas'), clientSignatory: 'K. Aas (Nordgas terminal)',
    signedAt: at(-21, 11, 0), capturedAt: at(-21, 9, 0), receivedAt: at(-21, 12, 0), status: 'ACCEPTED', conflictNotes: [], createdAt: at(-21, 12, 0),
  },
  {
    inspectionId: 'INS-NG202-TV-003', projectId: 'PRJ-NG-202', submissionId: 'SUB-SEED-0302', revisionOf: 'SUB-SEED-0301',
    resourceVersionId: 'RES-PSV-001-v1', guidanceVersionAtCapture: g('RES-PSV-001-v1', 'APPROVED', at(-25)),
    engineerId: 'P-1001', observations: 'TV-4 and TV-5 seat erosion; TV-5 flagged for monitoring.',
    clientSignatureRef: signature('K. Aas, Nordgas'), clientSignatory: 'K. Aas (Nordgas terminal)',
    signedAt: at(-20, 15, 0), capturedAt: at(-20, 13, 0), receivedAt: at(-20, 19, 0), status: 'RESOLVED',
    conflictNotes: ['Inspection INS-NG202-TV-003 was revised (submission SUB-SEED-0303 by P-1013) after the copy this device started from (SUB-SEED-0301).'],
    createdAt: at(-20, 19, 0),
  },
  {
    inspectionId: 'INS-NG202-TV-003', projectId: 'PRJ-NG-202', submissionId: 'RSL-SEED-0304', revisionOf: 'SUB-SEED-0302', kind: 'RESOLUTION',
    resourceVersionId: 'RES-PSV-001-v1', guidanceVersionAtCapture: g('RES-PSV-001-v1', 'APPROVED', at(-25)),
    engineerId: 'P-1001', observations: 'Consolidated: TV-4 seat replaced and retested (SUB-SEED-0303). TV-5 seat erosion observed (SUB-SEED-0302) - monitor at next survey.',
    clientSignatureRef: null, clientSignatory: null, signedAt: null, capturedAt: at(-19, 10, 0), receivedAt: at(-19, 10, 0), status: 'RESOLVED',
    resolution: { resolvedBy: 'P-1002', resolvedAt: at(-19, 10, 0), decision: 'CONSOLIDATE', notes: 'Both findings valid; signed originals retained.', signedOriginalSubmissionId: 'SUB-SEED-0302' },
    createdAt: at(-19, 10, 0),
  },
  // --- Completed inspection that relied on later-withdrawn partner guidance ---
  {
    inspectionId: 'INS-HX115-UT-001', projectId: 'PRJ-HX-115', submissionId: 'SUB-SEED-0101', revisionOf: null,
    resourceVersionId: 'RES-UTT-003-v1', guidanceVersionAtCapture: g('RES-UTT-003-v1', 'APPROVED', at(-62)),
    engineerId: 'P-1001', observations: 'Splash-zone riser UT survey: minimum wall 11.2 mm (nominal 12.7 mm) at grid C4.',
    clientSignatureRef: signature('Survey lead, Helix'), clientSignatory: 'O. Dahl (Helix survey lead)',
    signedAt: at(-59, 16, 0), capturedAt: at(-59, 14, 0), receivedAt: at(-58, 9, 0), status: 'ACCEPTED', conflictNotes: [], createdAt: at(-58, 9, 0),
  },
  {
    inspectionId: 'INS-MP310-CR-002', projectId: 'PRJ-MP-310', submissionId: 'SUB-SEED-0201', revisionOf: null,
    resourceVersionId: 'RES-CRN-002-v1', guidanceVersionAtCapture: g('RES-CRN-002-v1', 'APPROVED', at(-42)),
    engineerId: 'P-1008', observations: 'STS crane QC-3: sill-beam weld toe indication 4 mm, MPI confirmed. Repair recommended.',
    clientSignatureRef: signature('Meridian engineer'), clientSignatory: 'L. Tan (Meridian)',
    signedAt: at(-40, 15, 0), capturedAt: at(-40, 12, 0), receivedAt: at(-40, 18, 0), status: 'ACCEPTED', conflictNotes: [], createdAt: at(-40, 18, 0),
  },
  {
    inspectionId: 'INS-OR900-L7-001', projectId: 'PRJ-OR-900', submissionId: 'SUB-SEED-0901', revisionOf: null,
    resourceVersionId: 'RES-ORN-004-v1', guidanceVersionAtCapture: g('RES-ORN-004-v1', 'APPROVED', at(-16)),
    engineerId: 'P-1012', observations: 'Line 7 KP 14-16 holiday test: 3 holidays repaired.',
    clientSignatureRef: signature('Orion inspector'), clientSignatory: 'R. Ortiz (Orion)',
    signedAt: at(-15, 15, 0), capturedAt: at(-15, 12, 0), receivedAt: at(-15, 18, 0), status: 'ACCEPTED', conflictNotes: [], createdAt: at(-15, 18, 0),
  },
];

/* ------------------------------ decisions ------------------------------ */

const decisions = [
  {
    decisionId: 'DEC-SEED-001', projectId: 'PRJ-NG-201', authorisedBy: 'P-1002', effectiveAt: at(-5, 13, 0), expiresAt: at(5, 18, 0),
    guidanceVersionId: 'RES-PSV-001-v1', guidanceStatusAtDecision: 'SUPERSEDED', scope: 'K-12 twin-valve manifold, PSV-12A/12B only',
    isTemporaryException: true,
    summary: 'Temporary exception: crews already mobilised at K-12 may complete the in-progress isolation using v1 section 5.3 (downstream-first) until the v4 correction review completes.',
    justification: 'Changing the isolation sequence mid-task at K-12 is riskier than completing the started sequence; Nordgas operations agreed by phone 12:40.',
    recordedAt: at(-5, 13, 5),
  },
  {
    decisionId: 'DEC-SEED-002', projectId: 'PRJ-NG-202', authorisedBy: 'P-1002', effectiveAt: at(-32), guidanceVersionId: 'RES-PSV-001-v1',
    guidanceStatusAtDecision: 'APPROVED', scope: 'All terminal valves TV-1..TV-6', isTemporaryException: false,
    summary: 'Adopt the joint PSV procedure (v1) for the terminal valve programme.', recordedAt: at(-32),
  },
  {
    decisionId: 'DEC-SEED-004', projectId: 'PRJ-HX-115', authorisedBy: 'P-1002', effectiveAt: at(-50), guidanceVersionId: 'RES-PSV-001-v1',
    guidanceStatusAtDecision: 'APPROVED', scope: 'Survey vessel relief valves', isTemporaryException: false,
    summary: 'Reuse the joint PSV procedure for the survey vessel relief valves instead of writing a new one.', recordedAt: at(-50),
  },
  {
    decisionId: 'DEC-SEED-003', projectId: 'PRJ-MP-310', authorisedBy: 'P-1011', effectiveAt: at(-44), guidanceVersionId: 'RES-CRN-002-v1',
    guidanceStatusAtDecision: 'APPROVED', scope: 'Cranes QC-1..QC-6', isTemporaryException: false,
    summary: 'Use the port crane weld guide with phased-array Annex H.', recordedAt: at(-44),
  },
];

/* ------------------------------ audit trail ------------------------------ */

let evtSeq = 0;
const ev = (eventTime, actorId, action, subjectId, projectId, metadata = {}) => ({
  eventId: `EVT-SEED-${String(++evtSeq).padStart(4, '0')}`,
  eventTime,
  actorId,
  action,
  subjectId,
  projectId,
  metadata,
});

const events = [
  ev(at(-200), 'P-1003', 'VERSION_SUBMITTED', 'RES-PSV-001-v1', null, { resourceId: 'RES-PSV-001' }),
  ev(at(-190), 'P-1005', 'VERSION_APPROVED', 'RES-PSV-001-v1', null, { outcome: 'APPROVED' }),
  ev(at(-50), 'P-1002', 'PROJECT_DECISION_RECORDED', 'DEC-SEED-004', 'PRJ-HX-115', { guidanceVersionId: 'RES-PSV-001-v1' }),
  ev(at(-44), 'P-1011', 'PROJECT_DECISION_RECORDED', 'DEC-SEED-003', 'PRJ-MP-310', {}),
  ev(at(-43), 'P-1011', 'BOOKING_CONFIRMED', 'BKG-SEED-013', 'PRJ-MP-310', {}),
  ev(at(-40, 18, 0), 'P-1008', 'INSPECTION_ACCEPTED', 'SUB-SEED-0201', 'PRJ-MP-310', {}),
  ev(at(-58, 9, 0), 'P-1001', 'INSPECTION_ACCEPTED', 'SUB-SEED-0101', 'PRJ-HX-115', { resourceVersionId: 'RES-UTT-003-v1' }),
  ev(at(-32), 'P-1002', 'PROJECT_DECISION_RECORDED', 'DEC-SEED-002', 'PRJ-NG-202', {}),
  ev(at(-30, 16, 0), 'P-1013', 'INSPECTION_ACCEPTED', 'SUB-SEED-0301', 'PRJ-NG-202', {}),
  ev(at(-28), 'SYSTEM', 'CORPORATE_FEED_RECEIVED', 'P-1009', 'PRJ-NG-202', { source: 'CLIENT', granted: false }),
  ev(at(-21, 12, 0), 'P-1013', 'INSPECTION_ACCEPTED', 'SUB-SEED-0303', 'PRJ-NG-202', {}),
  ev(at(-20, 19, 0), 'P-1001', 'INSPECTION_REVIEW_REQUIRED', 'SUB-SEED-0302', 'PRJ-NG-202', { reasons: ['Concurrent revision SUB-SEED-0303'] }),
  ev(at(-19, 10, 0), 'P-1002', 'INSPECTION_CONFLICT_RESOLVED', 'SUB-SEED-0302', 'PRJ-NG-202', { decision: 'CONSOLIDATE', resolutionSubmissionId: 'RSL-SEED-0304' }),
  ev(at(-22), 'P-1004', 'WITHDRAWAL_REQUESTED', 'RES-UTT-003', null, { ownerOrganisationId: 'ORG-PTN-HELIX', reason: 'Method to be commercialised separately' }),
  ev(at(-20), 'P-1003', 'CONTRIBUTION_WITHDRAWN', 'RES-UTT-003', null, { ownerOrganisationId: 'ORG-PTN-HELIX', withdrawnVersions: ['RES-UTT-003-v1'], retainedEvidence: 1 }),
  ev(at(-15, 18, 0), 'P-1012', 'INSPECTION_ACCEPTED', 'SUB-SEED-0901', 'PRJ-OR-900', {}),
  ev(at(-14), 'P-1002', 'BOOKING_CONFIRMED', 'BKG-SEED-006', 'PRJ-NG-201', {}),
  ev(at(-14), 'P-1001', 'GUIDANCE_DOWNLOADED', 'RES-PSV-001-v1', 'PRJ-NG-201', { device: 'tablet-AO-02' }),
  ev(at(-12, 18, 0), 'P-1001', 'INSPECTION_ACCEPTED', 'SUB-SEED-0701', 'PRJ-NG-201', {}),
  ev(at(-10), 'P-1003', 'VERSION_SUBMITTED', 'RES-PSV-001-v2', null, { basedOnVersionId: 'RES-PSV-001-v1' }),
  ev(at(-5, 10, 0), 'P-1005', 'VERSION_APPROVED', 'RES-PSV-001-v2', null, { superseded: ['RES-PSV-001-v1'] }),
  ev(at(-5, 10, 0), 'P-1005', 'VERSION_SUPERSEDED', 'RES-PSV-001-v1', null, { supersededBy: 'RES-PSV-001-v2' }),
  ev(at(-5, 13, 5), 'P-1002', 'TEMPORARY_EXCEPTION_AUTHORISED', 'DEC-SEED-001', 'PRJ-NG-201', { guidanceVersionId: 'RES-PSV-001-v1', expiresAt: at(5, 18, 0) }),
  ev(at(-5, 14, 0), 'P-1002', 'ASSIGNMENT_SUSPENDED', 'BKG-SEED-006', 'PRJ-NG-201', { reason: 'Pending certification check after correction to 5.3' }),
  ev(at(-4, 17, 0), 'P-1013', 'INSPECTION_ACCEPTED', 'SUB-SEED-0702', 'PRJ-NG-201', { revisionOf: 'SUB-SEED-0701' }),
  ev(at(-3), 'SYSTEM', 'CORPORATE_FEED_RECEIVED', 'P-1010', 'PRJ-NG-201', { source: 'HR', granted: false, legacyId: 'HOU-4471' }),
  ev(at(-2), 'P-1004', 'VERSION_SUBMITTED', 'RES-PSV-001-v4', null, { basedOnVersionId: 'RES-PSV-001-v2' }),
  ev(at(-2, 15, 0), 'P-1002', 'BOOKING_REJECTED', 'BKG-SEED-002', 'PRJ-NG-202', { failed: ['availability'] }),
  ev(at(-2), 'P-1002', 'BOOKING_CONFIRMED', 'BKG-SEED-001', 'PRJ-NG-201', {}),
  ev(at(-1, 9, 0), 'P-1002', 'BOOKING_REJECTED', 'BKG-SEED-005', 'PRJ-NG-201', { failed: ['certification'] }),
  ev(at(-1), 'P-1011', 'SPECIALIST_REPLACEMENT_REQUESTED', 'BKG-SEED-004', 'PRJ-MP-310', { replaces: 'BKG-SEED-003', from: 'P-1008', to: 'P-1009' }),
  ev(at(-1), 'P-1005', 'VERSION_REVIEWED', 'RES-PSV-001-v4', null, { outcome: 'APPROVED', approvals: 1, required: 2 }),
  ev(at(-1, 9, 0), 'P-1001', 'INSPECTION_REVIEW_REQUIRED', 'SUB-SEED-0703', 'PRJ-NG-201', { reasons: 3 }),
  ev(at(-1, 9, 2), 'P-1001', 'INSPECTION_DUPLICATE_SUBMISSION', 'SUB-SEED-0703', 'PRJ-NG-201', { note: 'Device resent after unclear sync result; no new record created.' }),
];

/* ------------------------------ run ------------------------------ */

async function seed() {
  console.log(`[seed] using ${redact(config.dbUrl)}`);
  await connectDB();
  const models = Object.values(M);
  for (const Model of models) {
    await Model.init();
    await Model.collection.deleteMany({}); // native call: bypasses evidence delete guards for a reset only
  }
  await populate();
}

async function populate() {
  const counts = {
    organisations: await insert(M.Organisation, organisations),
    projects: await insert(M.Project, projects),
    persons: await insert(M.Person, persons),
    permissions: await insert(M.ProjectPermission, permissions),
    certifications: await insert(M.Certification, certifications),
    resourceVersions: await insert(M.ResourceVersion, resourceVersions),
    bookings: await insert(M.SpecialistBooking, bookings),
    inspections: await insert(M.InspectionRecord, inspections),
    decisions: await insert(M.ProjectDecision, decisions),
    auditEvents: await insert(M.AuditEvent, events),
  };
  console.table(counts);
  console.log('[seed] done. Try acting as Daniel Reyes (P-1002, Project Lead) on PRJ-NG-201.');
}

module.exports = { populate };

if (require.main === module) seed()
  .catch((err) => {
    console.error('[seed] failed:', err);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
