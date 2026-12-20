/**
 * InspectionComponent - provides IInspection, requires IAccess, IKnowledge, IAssignment, IEvidence.
 * BR07 offline inspections keep the guidance version they were captured with; changed guidance
 *      or authority on reconnection requires review.
 * BR08 signed originals are never modified; a duplicate submission creates no extra record;
 *      clashes produce linked revisions (revisionOf).
 */
const { InspectionRecord, Person } = require('../model');
const { fail, asyncHandler, BusinessRuleError } = require('./support/errors');
const { recordEvent } = require('./support/audit');
const { newId, toDate } = require('./support/ids');
const { IAccess } = require('./accessComponent');
const { IKnowledge } = require('./knowledgeComponent');
const { IAssignment } = require('./assignmentComponent');

const SUBMISSION_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{7,99}$/;

function summary(record) {
  const r = record.toObject ? record.toObject() : record;
  const { clientSignatureRef, ...rest } = r;
  return { ...rest, hasClientSignature: !!clientSignatureRef };
}

async function duplicateResponse(existing, actor) {
  if (existing.engineerId !== actor.personId) {
    fail(409, 'SUBMISSION_ID_IN_USE', 'This submissionId belongs to another engineer\'s submission.', { rule: 'BR08' });
  }
  await recordEvent({
    actorId: actor.personId,
    action: 'INSPECTION_DUPLICATE_SUBMISSION',
    subjectId: existing.submissionId,
    projectId: existing.projectId,
    metadata: { originalReceivedAt: existing.receivedAt, originalStatus: existing.status },
  });
  return {
    result: 'duplicate',
    message: `Already received ${existing.receivedAt.toISOString()} with status ${existing.status}. No new record was created.`,
    record: summary(existing),
    rule: 'BR08',
  };
}

/** IInspection.submitInspection - idempotent by submissionId. */
async function submitInspection(actor, body) {
  const {
    submissionId,
    projectId,
    inspectionId = null,
    revisionOf = null,
    resourceVersionId,
    guidanceVersionAtCapture = null,
    observations,
    clientSignatureRef,
    clientSignatory,
    signedAt,
    capturedAt = null,
  } = body || {};

  if (!submissionId || !SUBMISSION_ID.test(submissionId)) {
    fail(400, 'INVALID_SUBMISSION_ID', 'submissionId must be 8-100 characters (letters, digits, - _ . :) generated on the device.', { rule: 'BR08' });
  }

  // 1. Idempotency: a resend returns the earlier confirmation.
  const existing = await InspectionRecord.findOne({ submissionId });
  if (existing) return duplicateResponse(existing, actor);

  if (!projectId) fail(400, 'PROJECT_REQUIRED', 'projectId is required.');
  if (!resourceVersionId) fail(400, 'GUIDANCE_REQUIRED', 'resourceVersionId (guidance used) is required.', { rule: 'BR07' });
  if (!observations || !String(observations).trim()) fail(400, 'OBSERVATIONS_REQUIRED', 'Observations are required.');
  if (!clientSignatureRef || !clientSignatory) fail(400, 'SIGNATURE_REQUIRED', 'Client signature and signatory name are required.', { rule: 'BR08' });
  const signed = toDate(signedAt, 'signedAt');
  if (!signed) fail(400, 'SIGNED_AT_REQUIRED', 'signedAt is required.');
  if (signed.getTime() > Date.now() + 5 * 60000) fail(400, 'SIGNED_IN_FUTURE', 'signedAt cannot be in the future.');

  const reasons = [];

  // 2. Authority now (security expects current authority) - non-members are refused outright.
  const access = await IAccess.checkAccess(actor.personId, projectId, { purpose: 'inspection-sync' });
  if (!access.isMember) {
    throw new BusinessRuleError(403, 'ACCESS_DENIED', `Access denied: ${access.reasons.join(' ')}`, { rule: 'BR01', details: access });
  }
  if (access.accessStatus !== 'PERMITTED') reasons.push(`Authority not current at synchronisation (${access.decision}): ${access.reasons.join(' ')}`);

  // 3. Guidance used offline (BR07).
  const guidance = await IKnowledge.getVersionStatus(resourceVersionId, signed);
  if (!guidance.exists) fail(400, 'UNKNOWN_GUIDANCE', `Guidance version ${resourceVersionId} does not exist.`, { rule: 'BR07' });
  if (guidance.statusAt !== 'APPROVED') {
    reasons.push(`Guidance ${resourceVersionId} was ${guidance.statusAt || 'not yet published'} when the inspection was signed.`);
  } else if (guidance.status !== 'APPROVED') {
    reasons.push(`Guidance ${resourceVersionId} was approved when signed but is now ${guidance.status}; a correction was issued while offline.`);
  }

  // 4. Assignment validity at signing time.
  const assignment = await IAssignment.checkAssignment(actor.personId, projectId, signed);
  if (!assignment.valid) reasons.push(`Assignment ${assignment.status}: ${assignment.reason}`);

  // 5. Concurrent revision of the same inspection by another team.
  let inspId = inspectionId;
  if (inspId) {
    const latest = await InspectionRecord.findOne({ inspectionId: inspId }).sort({ receivedAt: -1, _id: -1 }).lean();
    if (latest) {
      if (latest.projectId !== projectId) fail(400, 'PROJECT_MISMATCH', `Inspection ${inspId} belongs to another project.`);
      if ((revisionOf || null) !== latest.submissionId) {
        reasons.push(
          `Inspection ${inspId} was revised (submission ${latest.submissionId} by ${latest.engineerId}) after the copy this device started from (${revisionOf || 'none'}).`
        );
      }
    }
  } else {
    inspId = newId('INS');
  }

  const record = new InspectionRecord({
    inspectionId: inspId,
    projectId,
    submissionId,
    revisionOf: revisionOf || null,
    resourceVersionId,
    guidanceVersionAtCapture: guidanceVersionAtCapture || { versionId: resourceVersionId, status: 'UNKNOWN' },
    engineerId: actor.personId,
    observations,
    clientSignatureRef,
    clientSignatory,
    signedAt: signed,
    capturedAt: toDate(capturedAt, 'capturedAt') || signed,
    receivedAt: new Date(),
    kind: 'FIELD_SUBMISSION',
    status: reasons.length ? 'CONFLICT_REVIEW' : 'ACCEPTED',
    conflictNotes: reasons,
  });
  try {
    await record.save();
  } catch (err) {
    if (err.code === 11000 && err.keyPattern && err.keyPattern.submissionId) {
      return duplicateResponse(await InspectionRecord.findOne({ submissionId }), actor);
    }
    throw err;
  }

  await recordEvent({
    actorId: actor.personId,
    action: reasons.length ? 'INSPECTION_REVIEW_REQUIRED' : 'INSPECTION_ACCEPTED',
    subjectId: submissionId,
    projectId,
    metadata: { inspectionId: inspId, revisionOf, resourceVersionId, reasons, assignment: assignment.bookingId },
  });

  return {
    result: reasons.length ? 'review-required' : 'accepted',
    message: reasons.length
      ? 'Signed record preserved unchanged and flagged for Project Lead review.'
      : 'Inspection accepted.',
    record: summary(record),
    checks: { access: access.accessStatus, guidance, assignment },
    rule: reasons.length ? 'BR07' : 'BR08',
  };
}

/** IInspection.handleConflict - the signed original is kept; a linked revision records the outcome. */
async function handleConflict(actor, original, { decision, consolidatedObservations, notes = '', resourceVersionId } = {}) {
  if (!['CONSOLIDATE', 'ACCEPT_AS_IS', 'ESCALATE'].includes(decision)) {
    fail(400, 'INVALID_DECISION', 'decision must be CONSOLIDATE, ACCEPT_AS_IS or ESCALATE.');
  }
  if (original.status !== 'CONFLICT_REVIEW') fail(409, 'NOT_IN_REVIEW', `Submission is ${original.status}; nothing to resolve.`, { rule: 'BR08' });
  if (original.engineerId === actor.personId) fail(403, 'SELF_RESOLUTION', 'The submitting engineer cannot resolve their own conflict.', { rule: 'BR08' });

  if (decision === 'ESCALATE') {
    original.conflictNotes.push(`Escalated by ${actor.personId} at ${new Date().toISOString()}: ${notes || 'unresolved differences'}`);
    await original.save();
    await recordEvent({ actorId: actor.personId, action: 'INSPECTION_CONFLICT_ESCALATED', subjectId: original.submissionId, projectId: original.projectId, metadata: { notes } });
    return { original: summary(original), resolution: null };
  }
  if (decision === 'CONSOLIDATE' && !(consolidatedObservations && consolidatedObservations.trim())) {
    fail(400, 'CONSOLIDATION_REQUIRED', 'consolidatedObservations are required for a consolidated record.');
  }
  if (resourceVersionId && resourceVersionId !== original.resourceVersionId) {
    const g = await IKnowledge.getVersionStatus(resourceVersionId);
    if (!g.usableForNewWork) fail(409, 'GUIDANCE_NOT_USABLE', `${resourceVersionId} is ${g.status || 'unknown'} and cannot be used for new work.`, { rule: 'BR04' });
  }

  const now = new Date();
  const resolution = await InspectionRecord.create({
    inspectionId: original.inspectionId,
    projectId: original.projectId,
    submissionId: newId('RSL'),
    revisionOf: original.submissionId,
    resourceVersionId: resourceVersionId || original.resourceVersionId,
    guidanceVersionAtCapture: original.guidanceVersionAtCapture,
    engineerId: original.engineerId,
    observations: decision === 'CONSOLIDATE' ? consolidatedObservations : original.observations,
    clientSignatureRef: null, // a consolidated record is not client-signed; the signed original stays the evidence
    clientSignatory: null,
    signedAt: null,
    capturedAt: now,
    receivedAt: now,
    kind: 'RESOLUTION',
    status: 'RESOLVED',
    resolution: { resolvedBy: actor.personId, resolvedAt: now, decision, notes, signedOriginalSubmissionId: original.submissionId },
  });
  original.status = 'RESOLVED'; // workflow status only; signed content untouched
  await original.save();

  await recordEvent({
    actorId: actor.personId,
    action: 'INSPECTION_CONFLICT_RESOLVED',
    subjectId: original.submissionId,
    projectId: original.projectId,
    metadata: { decision, resolutionSubmissionId: resolution.submissionId, notes },
  });
  return { original: summary(original), resolution: summary(resolution) };
}

const IInspection = { submitInspection, handleConflict };

/* ------------------------------ HTTP handlers ------------------------------ */

const attachSubmission = asyncHandler(async (req, res, next) => {
  const record = await InspectionRecord.findOne({ submissionId: req.params.submissionId });
  if (!record) fail(404, 'SUBMISSION_NOT_FOUND', `Submission ${req.params.submissionId} not found.`);
  req.record = record;
  next();
});

const attachInspection = asyncHandler(async (req, res, next) => {
  const first = await InspectionRecord.findOne({ inspectionId: req.params.inspectionId }).lean();
  if (!first) fail(404, 'INSPECTION_NOT_FOUND', `Inspection ${req.params.inspectionId} not found.`);
  req.inspectionProjectId = first.projectId;
  next();
});

const handlers = {
  list: asyncHandler(async (req, res) => {
    const filter = { projectId: req.projectId };
    if (req.query.status) filter.status = req.query.status;
    const records = await InspectionRecord.find(filter).sort({ receivedAt: -1 }).lean();
    const people = await Person.find({ personId: { $in: [...new Set(records.map((r) => r.engineerId))] } }).lean();
    const names = new Map(people.map((p) => [p.personId, p.name]));
    // Group by inspection with the latest record first.
    const byInspection = new Map();
    for (const r of records) {
      if (!byInspection.has(r.inspectionId)) byInspection.set(r.inspectionId, []);
      byInspection.get(r.inspectionId).push({ ...summary(r), engineerName: names.get(r.engineerId) || r.engineerId });
    }
    res.json({
      inspections: [...byInspection.entries()].map(([inspectionId, recs]) => ({
        inspectionId,
        latestSubmissionId: recs[0].submissionId,
        openConflicts: recs.filter((r) => r.status === 'CONFLICT_REVIEW').length,
        records: recs,
      })),
    });
  }),
  chain: asyncHandler(async (req, res) => {
    const records = await InspectionRecord.find({ inspectionId: req.params.inspectionId }).sort({ receivedAt: 1, _id: 1 }).lean();
    res.json({ inspectionId: req.params.inspectionId, records });
  }),
  get: asyncHandler(async (req, res) => res.json({ record: req.record.toObject() })),
  submit: asyncHandler(async (req, res) => {
    const result = await submitInspection(req.actor, req.body);
    res.status(result.result === 'duplicate' ? 200 : 201).json(result);
  }),
  resolve: asyncHandler(async (req, res) => res.status(201).json(await handleConflict(req.actor, req.record, req.body))),
};

module.exports = { IInspection, handlers, attachSubmission, attachInspection };
