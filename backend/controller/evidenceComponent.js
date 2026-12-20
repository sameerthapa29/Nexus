/**
 * EvidenceComponent - provides IEvidence, requires IAccess.
 * BR09 decisions and significant changes keep time-stamped evidence; reports must not reveal
 *      restricted activity, including through comparison of successive totals.
 */
const {
  AuditEvent,
  ProjectDecision,
  InspectionRecord,
  ResourceVersion,
  Certification,
  Person,
  Project,
  SpecialistBooking,
  Organisation,
} = require('../model');
const { fail, asyncHandler } = require('./support/errors');
const { recordEvent } = require('./support/audit');
const { newId, toDate } = require('./support/ids');
const { IAccess } = require('./accessComponent');
const { IKnowledge } = require('./knowledgeComponent');
const { IAssignment } = require('./assignmentComponent');

const MIN_CELL = 3; // k-anonymity threshold for metric cells
const BACKDATE_TOLERANCE_MS = 60 * 60000;

/* ------------------------------ decisions (UC06) ------------------------------ */

async function recordProjectDecision(actor, projectId, body) {
  const {
    summary,
    scope,
    guidanceVersionId = null,
    isTemporaryException = false,
    effectiveAt,
    expiresAt,
    justification = '',
    supersedesDecisionId = null,
  } = body || {};
  if (!summary || !String(summary).trim()) fail(400, 'SUMMARY_REQUIRED', 'A decision summary is required.');
  if (!scope || !String(scope).trim()) fail(400, 'SCOPE_REQUIRED', 'The scope of the decision is required.');

  const now = new Date();
  const effective = toDate(effectiveAt, 'effectiveAt') || now;
  if (effective.getTime() < now.getTime() - BACKDATE_TOLERANCE_MS) {
    fail(400, 'BACKDATED_DECISION', 'Decisions cannot be back-dated; record the decision when it is made.', { rule: 'BR09' });
  }
  const expires = toDate(expiresAt, 'expiresAt');

  let guidanceStatus = null;
  if (guidanceVersionId) {
    const g = await IKnowledge.getVersionStatus(guidanceVersionId);
    if (!g.exists) fail(404, 'GUIDANCE_NOT_FOUND', `Guidance ${guidanceVersionId} not found.`);
    const scopeSet = await IAccess.clientScope(actor.personId);
    if (g.restrictedClient && !scopeSet.has(g.restrictedClient)) fail(404, 'GUIDANCE_NOT_FOUND', `Guidance ${guidanceVersionId} not found.`);
    guidanceStatus = g.status;
    if (g.status === 'WITHDRAWN') {
      fail(409, 'WITHDRAWN_GUIDANCE', `${guidanceVersionId} has been withdrawn and cannot support new decisions.`, { rule: 'BR04' });
    }
    if (g.status !== 'APPROVED' && !isTemporaryException) {
      fail(409, 'EXCEPTION_REQUIRED', `${guidanceVersionId} is ${g.status}. Using it requires an expressly authorised temporary exception.`, { rule: 'BR09' });
    }
  }
  if (isTemporaryException) {
    if (!justification.trim()) fail(400, 'JUSTIFICATION_REQUIRED', 'A temporary exception needs a justification.', { rule: 'BR09' });
    if (!expires || expires <= effective) fail(400, 'EXPIRY_REQUIRED', 'A temporary exception needs an expiry after its effective time.', { rule: 'BR09' });
  }
  if (supersedesDecisionId) {
    const prev = await ProjectDecision.findOne({ decisionId: supersedesDecisionId, projectId }).lean();
    if (!prev) fail(404, 'DECISION_NOT_FOUND', `Decision ${supersedesDecisionId} not found on this project.`);
  }

  const decision = await ProjectDecision.create({
    decisionId: newId('DEC'),
    projectId,
    authorisedBy: actor.personId,
    effectiveAt: effective,
    expiresAt: expires,
    guidanceVersionId,
    guidanceStatusAtDecision: guidanceStatus,
    scope,
    isTemporaryException: !!isTemporaryException,
    summary,
    justification,
    supersedesDecisionId,
    recordedAt: now,
  });
  await recordEvent({
    actorId: actor.personId,
    action: isTemporaryException ? 'TEMPORARY_EXCEPTION_AUTHORISED' : 'PROJECT_DECISION_RECORDED',
    subjectId: decision.decisionId,
    projectId,
    metadata: { guidanceVersionId, guidanceStatus, expiresAt: expires, supersedesDecisionId },
  });
  return decision.toObject();
}

function inForce(decision, at, supersededIds) {
  const t = new Date(at).getTime();
  return (
    new Date(decision.effectiveAt).getTime() <= t &&
    (!decision.expiresAt || new Date(decision.expiresAt).getTime() >= t) &&
    !supersededIds.has(decision.decisionId)
  );
}

async function listDecisions(projectId, at) {
  const t = at || new Date();
  const decisions = await ProjectDecision.find({ projectId, recordedAt: { $lte: t } }).sort({ effectiveAt: -1 }).lean();
  const superseded = new Set(decisions.filter((d) => d.supersedesDecisionId && new Date(d.effectiveAt) <= t).map((d) => d.supersedesDecisionId));
  return decisions.map((d) => ({ ...d, inForce: inForce(d, t, superseded) }));
}

/* ------------------------------ evidence (UC11) ------------------------------ */

async function viewEvidence(actor, projectId, { at, action, subjectId, limit = 200 } = {}) {
  const t = toDate(at, 'at') || new Date();
  const filter = { projectId, eventTime: { $lte: t } };
  if (action) filter.action = action;
  if (subjectId) filter.subjectId = subjectId;
  const [events, decisions] = await Promise.all([
    AuditEvent.find(filter).sort({ eventTime: -1 }).limit(Math.min(Number(limit) || 200, 500)).lean(),
    listDecisions(projectId, t),
  ]);
  await recordEvent({ actorId: actor.personId, action: 'EVIDENCE_VIEWED', subjectId: projectId, projectId, metadata: { at: t, action, subjectId } });
  return { projectId, at: t, events, decisionsInForce: decisions.filter((d) => d.inForce), decisions };
}

/** Point-in-time dossier: what guidance, authority and qualification applied when an inspection was signed. */
async function inspectionDossier(actor, record) {
  const at = record.signedAt || record.receivedAt;
  const [version, engineer, chain, decisions, certifications, assignment] = await Promise.all([
    ResourceVersion.findOne({ versionId: record.resourceVersionId }).lean(),
    Person.findOne({ personId: record.engineerId }).lean(),
    InspectionRecord.find({ inspectionId: record.inspectionId }).sort({ receivedAt: 1 }).lean(),
    listDecisions(record.projectId, at),
    Certification.find({ specialistId: record.engineerId }).lean(),
    IAssignment.checkAssignment(record.engineerId, record.projectId, at),
  ]);
  const scope = await IAccess.clientScope(actor.personId);
  const guidanceVisible = version && (!version.restrictedClient || scope.has(version.restrictedClient));
  const tAt = new Date(at).getTime();
  const certsAtTime = certifications.map((c) => ({
    certificationId: c.certificationId,
    title: c.title,
    validFrom: c.validFrom,
    validUntil: c.validUntil,
    verified: c.verified,
    validAtTime: c.verified && new Date(c.validFrom).getTime() <= tAt && new Date(c.validUntil).getTime() >= tAt,
  }));
  const guidanceStatusAtTime = guidanceVisible ? ResourceVersion.statusAt(version, at) : null;
  const exceptions = decisions.filter((d) => d.inForce && d.isTemporaryException);
  const subjectIds = [record.submissionId, ...chain.map((c) => c.submissionId), record.resourceVersionId, assignment.bookingId].filter(Boolean);
  const events = await AuditEvent.find({ subjectId: { $in: subjectIds }, eventTime: { $lte: new Date() } }).sort({ eventTime: 1 }).lean();

  await recordEvent({ actorId: actor.personId, action: 'EVIDENCE_VIEWED', subjectId: record.submissionId, projectId: record.projectId, metadata: { dossier: true } });

  return {
    at,
    record: record.toObject(),
    findings: {
      guidanceApprovedAtTime: guidanceStatusAtTime === 'APPROVED',
      guidanceStatusAtTime,
      guidanceStatusNow: guidanceVisible ? version.status : null,
      engineerCertifiedAtTime: certsAtTime.some((c) => c.validAtTime),
      assignmentValidAtTime: assignment.valid || !!assignment.validWhenSigned,
      temporaryExceptionInForce: exceptions.length > 0,
    },
    guidance: guidanceVisible
      ? {
          versionId: version.versionId,
          title: version.title,
          variant: version.variant,
          statusHistory: version.statusHistory,
          reviewsBeforeSigning: version.reviews.filter((r) => new Date(r.reviewedAt).getTime() <= tAt),
          contributions: version.contributions.map((c) => ({
            ...c,
            withdrawnAfterSigning: !!(c.withdrawn && c.withdrawnAt && new Date(c.withdrawnAt).getTime() > tAt),
          })),
        }
      : null,
    engineer: engineer && { personId: engineer.personId, name: engineer.name, experienceYears: engineer.experienceYears },
    certifications: certsAtTime,
    assignment,
    decisionsInForce: decisions.filter((d) => d.inForce),
    chain: chain.map(({ clientSignatureRef, ...r }) => ({ ...r, hasClientSignature: !!clientSignatureRef })),
    events,
  };
}

/* ------------------------------ metrics (UC12) ------------------------------ */

function startOfUtcDay(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
function protect(n) {
  if (n === 0) return { value: 0, suppressed: false };
  if (n < MIN_CELL) return { value: null, suppressed: true };
  return { value: n, suppressed: false };
}
function roundTo5(n) {
  return Math.round(n / 5) * 5;
}
function median(nums) {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Metrics are computed from a frozen daily snapshot (data up to 00:00 UTC today), so repeated
 * views within a day are identical and live differencing is impossible. Restricted projects are
 * excluded entirely, results are grouped by region (never by client), small cells are suppressed
 * and company totals are rounded to the nearest 5.
 */
async function viewMetrics(actor) {
  const snapshotAt = startOfUtcDay();
  const projects = await Project.find({ restricted: false }).lean();
  const projectIds = projects.map((p) => p.projectId);
  const regionOf = new Map(projects.map((p) => [p.projectId, p.region]));
  const orgs = await Organisation.find().lean();
  const orgRegion = new Map(orgs.map((o) => [o.organisationId, o.region]));
  const persons = await Person.find().lean();
  const personRegion = new Map(persons.map((p) => [p.personId, orgRegion.get(p.organisationId)]));

  const [inspections, decisions, versions, bookings] = await Promise.all([
    InspectionRecord.find({ projectId: { $in: projectIds }, kind: 'FIELD_SUBMISSION', receivedAt: { $lt: snapshotAt } }).lean(),
    ProjectDecision.find({ projectId: { $in: projectIds }, recordedAt: { $lt: snapshotAt } }).lean(),
    ResourceVersion.find({ restrictedClient: null, createdAt: { $lt: snapshotAt } }).lean(),
    SpecialistBooking.find({ projectId: { $in: projectIds }, requestedAt: { $lt: snapshotAt } }).lean(),
  ]);
  const versionById = new Map(versions.map((v) => [v.versionId, v]));

  // Knowledge reuse: a resource referenced by more than one project counts as reused in each extra project.
  const usage = new Map(); // resourceId -> Set(projectId)
  const refs = [
    ...inspections.map((i) => ({ projectId: i.projectId, versionId: i.resourceVersionId })),
    ...decisions.filter((d) => d.guidanceVersionId).map((d) => ({ projectId: d.projectId, versionId: d.guidanceVersionId })),
  ];
  for (const r of refs) {
    const v = versionById.get(r.versionId);
    if (!v) continue;
    if (!usage.has(v.resourceId)) usage.set(v.resourceId, new Set());
    usage.get(v.resourceId).add(r.projectId);
  }

  const regions = [...new Set(projects.map((p) => p.region))].sort();
  const cell = () => ({ directReuse: 0, adaptedVariants: 0, inspections: 0, bookingsConfirmed: 0, bookingsRejected: 0, hoursToConfirm: [] });
  const byRegion = Object.fromEntries(regions.map((r) => [r, cell()]));

  for (const [, projectSet] of usage) {
    if (projectSet.size < 2) continue;
    for (const pid of projectSet) byRegion[regionOf.get(pid)].directReuse += 1;
  }
  for (const v of versions) {
    if (!v.basedOnVersionId) continue;
    const base = versionById.get(v.basedOnVersionId);
    if (base && base.variant !== v.variant) {
      const region = personRegion.get(v.authorId);
      if (byRegion[region]) byRegion[region].adaptedVariants += 1;
    }
  }
  for (const i of inspections) byRegion[regionOf.get(i.projectId)].inspections += 1;
  for (const b of bookings) {
    const c = byRegion[regionOf.get(b.projectId)];
    if (b.confirmedAt && new Date(b.confirmedAt) < snapshotAt) {
      c.bookingsConfirmed += 1;
      c.hoursToConfirm.push((new Date(b.confirmedAt) - new Date(b.requestedAt)) / 3600000);
    }
    if (b.status === 'REJECTED') c.bookingsRejected += 1;
  }

  // Duplication: distinct resources whose normalised titles collide.
  const titleToResources = new Map();
  for (const v of versions) {
    const key = v.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!titleToResources.has(key)) titleToResources.set(key, new Set());
    titleToResources.get(key).add(v.resourceId);
  }
  const duplicateGroups = [...titleToResources.values()].filter((s) => s.size > 1);

  const regionRows = regions.map((region) => {
    const c = byRegion[region];
    const med = median(c.hoursToConfirm);
    return {
      region,
      knowledgeReuse: { directReuse: protect(c.directReuse), adaptedVariants: protect(c.adaptedVariants) },
      inspectionsRecorded: protect(c.inspections),
      specialistAllocation: {
        bookingsConfirmed: protect(c.bookingsConfirmed),
        bookingsRejected: protect(c.bookingsRejected),
        medianHoursToConfirm:
          c.hoursToConfirm.length >= MIN_CELL ? { value: Math.round(med * 10) / 10, suppressed: false } : { value: null, suppressed: c.hoursToConfirm.length > 0 },
      },
    };
  });
  const sum = (f) => regions.reduce((acc, r) => acc + f(byRegion[r]), 0);

  await recordEvent({ actorId: actor.personId, action: 'METRICS_VIEWED', subjectId: 'MANAGEMENT_METRICS', metadata: { snapshotAt } });

  return {
    snapshotAt,
    regions: regionRows,
    totals: {
      directReuse: roundTo5(sum((c) => c.directReuse)),
      adaptedVariants: roundTo5(sum((c) => c.adaptedVariants)),
      inspectionsRecorded: roundTo5(sum((c) => c.inspections)),
      bookingsConfirmed: roundTo5(sum((c) => c.bookingsConfirmed)),
      // Knowledge-base hygiene, not client activity: reported exactly.
      duplicateResourceGroups: duplicateGroups.length,
      rounding: 'nearest 5 (activity totals)',
    },
    protections: [
      `Frozen daily snapshot at ${snapshotAt.toISOString()}; activity after this time appears tomorrow, so successive views cannot be differenced.`,
      'Restricted projects and client-restricted guidance are excluded entirely.',
      'Figures are grouped by region, never by client or project.',
      `Region cells between 1 and ${MIN_CELL - 1} are suppressed.`,
      'Company activity totals are rounded to the nearest 5.',
    ],
    definitions: {
      directReuse: 'Projects referencing a resource that at least one other project also uses (inspections and decisions).',
      adaptedVariants: 'Versions derived from a different variant (translations, regional adaptations), credited to the author\'s region. Reported separately because offices disagree whether adaptation is reuse.',
      duplicateResourceGroups: 'Groups of distinct resources with identical normalised titles.',
      medianHoursToConfirm: 'Median hours from booking request to client-accepted confirmation.',
    },
    rule: 'BR09',
  };
}

const IEvidence = { recordEvent, recordProjectDecision, viewEvidence, viewMetrics, inspectionDossier, listDecisions };

/* ------------------------------ HTTP handlers ------------------------------ */

const handlers = {
  createDecision: asyncHandler(async (req, res) => res.status(201).json({ decision: await recordProjectDecision(req.actor, req.projectId, req.body) })),
  listDecisions: asyncHandler(async (req, res) => {
    const at = toDate(req.query.at, 'at');
    res.json({ projectId: req.projectId, at: at || new Date(), decisions: await listDecisions(req.projectId, at) });
  }),
  events: asyncHandler(async (req, res) => res.json(await viewEvidence(req.actor, req.projectId, req.query))),
  dossier: asyncHandler(async (req, res) => {
    const allowed = ['PROJECT_LEAD', 'KNOWLEDGE_STEWARD'].includes(req.actor.role) || req.record.engineerId === req.actor.personId;
    if (!allowed) fail(403, 'ROLE_NOT_PERMITTED', 'Evidence dossiers are available to project leads, stewards and the submitting engineer.', { rule: 'BR01' });
    res.json(await inspectionDossier(req.actor, req.record));
  }),
  metrics: asyncHandler(async (req, res) => res.json(await viewMetrics(req.actor))),
};

module.exports = { IEvidence, handlers };
