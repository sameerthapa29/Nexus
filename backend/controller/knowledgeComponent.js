/**
 * KnowledgeComponent - provides IKnowledge, requires IAccess and IEvidence.
 * BR02 approved versions are uniquely identified and traceable after revision.
 * BR03 every review records the exact version, reviewer, outcome and time; no self-approval.
 * BR04 reuse respects ownership and client restrictions; withdrawn contributions cannot be
 *      reused in new work while authorised historical evidence is kept.
 */
const { ResourceVersion, Organisation, InspectionRecord, ProjectDecision, Project } = require('../model');
const { fail, asyncHandler } = require('./support/errors');
const { recordEvent } = require('./support/audit');
const { newId, escapeRegex, toDate } = require('./support/ids');
const { IAccess } = require('./accessComponent');

/* ------------------------------ helpers ------------------------------ */

function approvalsOf(version) {
  return new Set(version.reviews.filter((r) => r.outcome === 'APPROVED').map((r) => r.reviewerId)).size;
}

function usableForNewWork(version) {
  return version.status === 'APPROVED' && !(version.contributions || []).some((c) => c.withdrawn);
}

function currentStatus(v) {
  const last = v.reviews.at(-1)?.outcome;
  return v.status === 'DRAFT' && ['REJECTED', 'CHANGES_REQUESTED'].includes(last) ? last : v.status;
}

// Older servers resubmitted unchanged drafts without starting a fresh review round.
function separateLegacyReviews(v) {
  if (v.status !== 'IN_REVIEW' || !v.reviews.length) return;
  const submission = v.statusHistory.at(-1);
  if (submission?.status !== 'IN_REVIEW') return;
  const earlier = v.reviews.filter(r => r.reviewedAt < submission.at);
  if (!earlier.some(r => ['REJECTED', 'CHANGES_REQUESTED'].includes(r.outcome))) return;
  v.previousSubmissions ??= [];
  v.previousSubmissions.push({
    title: v.title, content: v.content, applicability: v.applicability,
    reviews: earlier, archivedAt: submission.at,
  });
  v.reviews = v.reviews.filter(r => r.reviewedAt >= submission.at);
}

function decorate(v) {
  separateLegacyReviews(v);
  return {
    ...v,
    status: currentStatus(v),
    approvals: approvalsOf(v),
    usableForNewWork: usableForNewWork(v),
    hasRestrictedReuse: (v.contributions || []).some((c) => c.restrictedReuse),
    hasWithdrawnContribution: (v.contributions || []).some((c) => c.withdrawn),
  };
}

async function visibleVersion(actor, versionId) {
  const version = await ResourceVersion.findOne({ versionId });
  const scope = await IAccess.clientScope(actor.personId);
  // Restricted material is reported as "not found" so titles never leak (BR01/BR04).
  if (!version || (version.restrictedClient && !scope.has(version.restrictedClient))) {
    fail(404, 'VERSION_NOT_FOUND', `Version ${versionId} was not found.`);
  }
  return { version, scope };
}

/* ------------------------------ IKnowledge ------------------------------ */

async function getVersionStatus(versionId, at = null) {
  const v = await ResourceVersion.findOne({ versionId }).lean();
  if (!v) return { versionId, exists: false, status: null, statusAt: null, usableForNewWork: false };
  return {
    versionId,
    exists: true,
    resourceId: v.resourceId,
    title: v.title,
    variant: v.variant,
    status: currentStatus(v),
    statusAt: at ? ResourceVersion.statusAt(v, at) : null,
    at: at || null,
    restrictedClient: v.restrictedClient,
    usableForNewWork: usableForNewWork(v),
  };
}

async function searchVersions(actor, { q, variant, status, resourceId } = {}) {
  const filter = {};
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ title: rx }, { resourceId: rx }, { versionId: rx }, { applicability: rx }, { content: rx }, { variant: rx }];
  }
  if (variant) filter.variant = variant;
  if (status) filter.status = ResourceVersion.editableStatuses.includes(status) ? { $in: [status, 'DRAFT'] } : status;
  if (resourceId) filter.resourceId = resourceId;
  const [versions, scope] = await Promise.all([
    ResourceVersion.find(filter).select('-previousSubmissions').sort({ resourceId: 1, versionNumber: -1 }).lean(),
    IAccess.clientScope(actor.personId),
  ]);
  // Hidden versions are dropped silently: no counts, no titles (BR01).
  const visible = versions.filter(v => (!status || currentStatus(v) === status) && (!v.restrictedClient || scope.has(v.restrictedClient)));
  const variants = [...new Set(visible.map((v) => v.variant))].sort();
  return { results: visible.map(decorate), variants };
}

async function submitVersion(actor, body) {
  const {
    resourceId: givenResourceId,
    title: givenTitle,
    variant = 'BASE',
    basedOnVersionId = null,
    content,
    applicability = '',
    restrictedClient = null,
    contributions = [],
    excludeContributionIds = [],
    requiredApprovals = 1,
    projectId = null,
    draft = false,
  } = body || {};

  if (!content || !String(content).trim()) fail(400, 'CONTENT_REQUIRED', 'Version content is required.');
  const scope = await IAccess.clientScope(actor.personId);
  if (restrictedClient && !scope.has(restrictedClient)) {
    fail(403, 'CLIENT_SCOPE', `You have no current access to material restricted to ${restrictedClient}.`, { rule: 'BR04' });
  }
  if (projectId) {
    const access = await IAccess.checkAccess(actor.personId, projectId, { purpose: 'submit-version' });
    if (access.accessStatus !== 'PERMITTED') fail(403, 'ACCESS_DENIED', access.reasons.join(' '), { rule: 'BR01', details: access });
  }

  let base = null;
  let resourceId = givenResourceId || null;
  if (basedOnVersionId) {
    base = (await visibleVersion(actor, basedOnVersionId)).version;
    if (resourceId && resourceId !== base.resourceId) {
      fail(400, 'RESOURCE_MISMATCH', 'basedOnVersionId must belong to the same resource.', { rule: 'BR02' });
    }
    resourceId = base.resourceId;
    if (base.status === 'WITHDRAWN') {
      fail(409, 'WITHDRAWN_BASE', `${base.versionId} has been withdrawn. It remains historical evidence but cannot be the basis for new guidance.`, {
        rule: 'BR04',
      });
    }
  }

  let title = givenTitle && String(givenTitle).trim();
  if (resourceId && !title) {
    const latest = await ResourceVersion.findOne({ resourceId }).sort({ versionNumber: -1 }).lean();
    if (!latest) fail(404, 'RESOURCE_NOT_FOUND', `Resource ${resourceId} does not exist.`);
    title = latest.title;
  }
  if (!title) fail(400, 'TITLE_REQUIRED', 'A title is required for a new resource.');
  if (!resourceId) resourceId = newId('RES');

  // Carry forward contributions from the base version under BR04.
  const carried = [];
  const excluded = [];
  for (const c of base ? base.contributions : []) {
    if (excludeContributionIds.includes(c.contributionId)) {
      excluded.push({ contributionId: c.contributionId, ownerOrganisationId: c.ownerOrganisationId, reason: 'excluded by author' });
      continue;
    }
    if (c.withdrawn) {
      excluded.push({ contributionId: c.contributionId, ownerOrganisationId: c.ownerOrganisationId, reason: 'withdrawn by owner (BR04)' });
      continue;
    }
    if (c.restrictedReuse && c.ownerOrganisationId !== restrictedClient) {
      fail(
        409,
        'RESTRICTED_REUSE',
        `Contribution ${c.contributionId} (${c.section || 'section'}) owned by ${c.ownerOrganisationId} may be consulted but not incorporated into shared guidance. Exclude it or restrict this version to ${c.ownerOrganisationId}.`,
        { rule: 'BR04', details: { contributionId: c.contributionId, ownerOrganisationId: c.ownerOrganisationId } }
      );
    }
    carried.push({ ...(c.toObject ? c.toObject() : c), inheritedFrom: c.inheritedFrom || base.versionId });
  }

  // New contributions declared by the author.
  const orgIds = new Set((await Organisation.find().lean()).map((o) => o.organisationId));
  const added = [];
  for (const c of contributions) {
    if (!c.ownerOrganisationId || !orgIds.has(c.ownerOrganisationId)) {
      fail(400, 'UNKNOWN_OWNER', `Unknown owner organisation ${c.ownerOrganisationId || '(missing)'}.`, { rule: 'BR04' });
    }
    if (c.sourceContributionId) {
      const src = await ResourceVersion.findOne({ 'contributions.contributionId': c.sourceContributionId }).lean();
      const srcC = src && src.contributions.find((x) => x.contributionId === c.sourceContributionId);
      if (!srcC) fail(404, 'SOURCE_CONTRIBUTION_NOT_FOUND', `Contribution ${c.sourceContributionId} not found.`);
      if (srcC.withdrawn) fail(409, 'WITHDRAWN_CONTRIBUTION', `Contribution ${c.sourceContributionId} was withdrawn by ${srcC.ownerOrganisationId} and cannot be reused.`, { rule: 'BR04' });
      if (srcC.restrictedReuse && srcC.ownerOrganisationId !== restrictedClient) {
        fail(409, 'RESTRICTED_REUSE', `Contribution ${c.sourceContributionId} may not be incorporated into shared guidance.`, { rule: 'BR04' });
      }
    }
    added.push({
      contributionId: newId('CON'),
      ownerOrganisationId: c.ownerOrganisationId,
      contributorId: actor.personId,
      section: c.section || '',
      permissionStatus: c.restrictedReuse ? 'RESTRICTED' : 'GRANTED',
      restrictedReuse: !!c.restrictedReuse,
      notes: c.notes || '',
    });
  }
  if (!carried.length && !added.length) {
    added.push({
      contributionId: newId('CON'),
      ownerOrganisationId: actor.organisationId,
      contributorId: actor.personId,
      section: 'Entire document',
      permissionStatus: 'GRANTED',
    });
  }

  const status = draft ? 'DRAFT' : 'IN_REVIEW';
  const approvalsNeeded = Math.min(5, Math.max(1, Number(requiredApprovals) || 1));
  // BR02: unique, sequential version identifiers; retry on a concurrent submission.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const last = await ResourceVersion.findOne({ resourceId }).sort({ versionNumber: -1 }).lean();
    const versionNumber = (last ? last.versionNumber : 0) + 1;
    try {
      const version = await ResourceVersion.create({
        resourceId,
        title,
        versionId: `${resourceId}-v${versionNumber}`,
        versionNumber,
        variant: String(variant || 'BASE').trim() || 'BASE',
        applicability,
        status,
        restrictedClient: restrictedClient || null,
        projectId,
        authorId: actor.personId,
        basedOnVersionId: base ? base.versionId : null,
        content,
        contributions: [...carried, ...added],
        requiredApprovals: approvalsNeeded,
        statusHistory: [{ status, at: new Date(), by: actor.personId, note: base ? `Derived from ${base.versionId}` : 'New resource' }],
      });
      await recordEvent({
        actorId: actor.personId,
        action: 'VERSION_SUBMITTED',
        subjectId: version.versionId,
        projectId,
        metadata: { resourceId, basedOnVersionId: version.basedOnVersionId, variant: version.variant, status, excluded },
      });
      return { version: decorate(version.toObject()), excludedContributions: excluded };
    } catch (err) {
      if (err.code !== 11000) throw err;
    }
  }
  return fail(409, 'VERSION_ID_CONFLICT', 'Could not allocate a unique version identifier; please retry.', { rule: 'BR02' });
}

async function updateDraft(actor, versionId, body, submit) {
  const { version } = await visibleVersion(actor, versionId);
  if (version.authorId !== actor.personId && actor.role !== 'KNOWLEDGE_STEWARD') {
    fail(403, 'NOT_AUTHOR', 'Only the author or a steward can edit this draft.', { rule: 'BR03' });
  }
  if (!ResourceVersion.editableStatuses.includes(version.status) || version.approvedAt) {
    fail(409, 'NOT_DRAFT', 'Only drafts and returned submissions can be edited.');
  }
  const unchanged = submit && currentStatus(version) === 'DRAFT' && !Object.keys(body || {}).length;
  if (unchanged) body = version;
  if (!unchanged && body?.revision !== (version.__v ?? 0)) fail(409, 'STALE_DRAFT', 'This draft changed. Reopen it before saving.');
  if (actor.personId !== version.authorId && (!submit || currentStatus(version) !== 'DRAFT' ||
      ['title', 'content', 'applicability'].some(key => body[key] !== version[key]))) {
    fail(403, 'NOT_AUTHOR', 'Only the author can change the draft.');
  }
  if (version.projectId) {
    const access = await IAccess.checkAccess(actor.personId, version.projectId, { purpose: 'submit-version' });
    if (access.accessStatus !== 'PERMITTED') fail(403, 'ACCESS_DENIED', access.reasons.join(' '));
  }
  const { title, content, applicability } = body;
  if (![title, content, applicability].every(v => typeof v === 'string') || !title.trim() || !content.trim()) {
    fail(400, 'INVALID_DRAFT', 'Enter a title and content.');
  }
  const now = new Date();
  if (version.reviews.length) {
    version.previousSubmissions ??= [];
    version.previousSubmissions.push({
      title: version.title, content: version.content, applicability: version.applicability,
      reviews: version.toObject().reviews, archivedAt: now,
    });
    version.reviews = [];
  }
  version.title = title.trim();
  version.content = content;
  version.applicability = applicability.trim();
  version.status = submit ? 'IN_REVIEW' : 'DRAFT';
  version.statusHistory.push({ status: version.status, at: now, by: actor.personId, note: submit ? 'Submitted for review' : 'Draft saved' });
  await version.save();
  await recordEvent({ actorId: actor.personId, action: submit ? 'VERSION_SUBMITTED_FOR_REVIEW' : 'DRAFT_UPDATED', subjectId: versionId, projectId: version.projectId });
  return decorate(version.toObject());
}

async function recordReview(actor, versionId, { outcome, reviewedVersionId, round = 0, notes = '' } = {}) {
  if (!['APPROVED', 'REJECTED', 'CHANGES_REQUESTED'].includes(outcome)) {
    fail(400, 'INVALID_OUTCOME', 'outcome must be APPROVED, REJECTED or CHANGES_REQUESTED.');
  }
  if (!reviewedVersionId) {
    fail(400, 'REVIEWED_VERSION_REQUIRED', 'reviewedVersionId must state the exact version that was read.', { rule: 'BR03' });
  }
  if (reviewedVersionId !== versionId) {
    fail(409, 'REVIEW_VERSION_MISMATCH', `You reviewed ${reviewedVersionId} but are deciding ${versionId}. A decision applies only to the exact copy reviewed.`, {
      rule: 'BR03',
    });
  }
  const { version } = await visibleVersion(actor, versionId);
  if (version.status !== 'IN_REVIEW') fail(409, 'NOT_IN_REVIEW', `Version is ${version.status}; only IN_REVIEW versions can be reviewed.`, { rule: 'BR03' });
  separateLegacyReviews(version);
  if (round !== (version.previousSubmissions?.length ?? 0)) fail(409, 'STALE_REVIEW', 'This submission changed. Reopen it and review the latest copy.');
  if (version.authorId === actor.personId) {
    fail(403, 'SELF_APPROVAL', 'Authors cannot review their own version.', { rule: 'BR03' });
  }
  const ownSections = version.contributions.filter((c) => c.contributorId === actor.personId);
  if (ownSections.length) {
    fail(403, 'CONFLICT_OF_INTEREST', `You contributed ${ownSections.map((c) => c.section || c.contributionId).join(', ')} to this version and cannot review it.`, {
      rule: 'BR03',
    });
  }
  if (version.reviews.some((r) => r.reviewerId === actor.personId)) {
    fail(409, 'ALREADY_REVIEWED', 'You have already recorded a review for this version.', { rule: 'BR03' });
  }

  const now = new Date();
  version.reviews.push({ reviewerId: actor.personId, versionId: version.versionId, outcome, reviewedAt: now, notes });
  const superseded = [];
  let released = false;

  if (outcome === 'APPROVED') {
    if (approvalsOf(version) >= version.requiredApprovals) {
      released = true;
      version.status = 'APPROVED';
      version.approvedAt = now;
      version.statusHistory.push({ status: 'APPROVED', at: now, by: actor.personId, note: `${approvalsOf(version)} approval(s) recorded` });
    }
  } else {
    version.status = outcome;
    version.statusHistory.push({ status: outcome, at: now, by: actor.personId, note: notes });
  }
  await version.save(); // optimistic concurrency guards simultaneous reviews

  if (released) {
    // Only the same variant is superseded: approved regional variants coexist.
    const previous = await ResourceVersion.find({
      resourceId: version.resourceId,
      variant: version.variant,
      status: 'APPROVED',
      versionId: { $ne: version.versionId },
    });
    for (const p of previous) {
      p.status = 'SUPERSEDED';
      p.supersededBy = version.versionId;
      p.statusHistory.push({ status: 'SUPERSEDED', at: now, by: actor.personId, note: `Superseded by ${version.versionId}` });
      await p.save();
      superseded.push(p.versionId);
      await recordEvent({ actorId: actor.personId, action: 'VERSION_SUPERSEDED', subjectId: p.versionId, projectId: p.projectId, metadata: { supersededBy: version.versionId } });
    }
  }

  await recordEvent({
    actorId: actor.personId,
    action: released ? 'VERSION_APPROVED' : 'VERSION_REVIEWED',
    subjectId: version.versionId,
    projectId: version.projectId,
    metadata: { outcome, approvals: approvalsOf(version), required: version.requiredApprovals, superseded },
  });

  return {
    version: decorate(version.toObject()),
    released,
    approvalsRecorded: approvalsOf(version),
    approvalsRequired: version.requiredApprovals,
    superseded,
  };
}

async function resourceHistory(actor, resourceId) {
  const scope = await IAccess.clientScope(actor.personId);
  const versions = (await ResourceVersion.find({ resourceId }).sort({ versionNumber: 1 }).lean()).filter(
    (v) => !v.restrictedClient || scope.has(v.restrictedClient)
  );
  if (!versions.length) fail(404, 'RESOURCE_NOT_FOUND', `Resource ${resourceId} was not found.`);
  return {
    resourceId,
    title: versions[versions.length - 1].title,
    versions: versions.map((v) => ({
      versionId: v.versionId,
      versionNumber: v.versionNumber,
      variant: v.variant,
      status: v.status,
      basedOnVersionId: v.basedOnVersionId,
      supersededBy: v.supersededBy,
      authorId: v.authorId,
      approvedAt: v.approvedAt,
      createdAt: v.createdAt,
      statusHistory: v.statusHistory,
    })),
  };
}

/* --------------------------- withdrawal (UC05) --------------------------- */

async function withdrawalImpact(actor, resourceId, ownerOrganisationId) {
  const scope = await IAccess.clientScope(actor.personId);
  const versions = (await ResourceVersion.find({ resourceId, 'contributions.ownerOrganisationId': ownerOrganisationId }).lean()).filter(
    (v) => !v.restrictedClient || scope.has(v.restrictedClient)
  );
  if (!versions.length) fail(404, 'NO_CONTRIBUTIONS', `${ownerOrganisationId} has no contributions in ${resourceId}.`);
  const versionIds = versions.map((v) => v.versionId);
  const label = await IAccess.projectLabeller(actor.personId);
  const now = new Date();

  const inspections = await InspectionRecord.find({ resourceVersionId: { $in: versionIds } }).lean();
  const decisions = await ProjectDecision.find({ guidanceVersionId: { $in: versionIds } }).lean();

  return {
    resourceId,
    ownerOrganisationId,
    affectedVersions: versions.map((v) => ({
      versionId: v.versionId,
      variant: v.variant,
      status: v.status,
      willBecome: ['APPROVED', 'IN_REVIEW', ...ResourceVersion.editableStatuses].includes(v.status) ? 'WITHDRAWN' : v.status,
      sections: v.contributions.filter((c) => c.ownerOrganisationId === ownerOrganisationId).map((c) => c.section || c.contributionId),
    })),
    retainedEvidence: inspections
      .filter((i) => i.status !== 'CONFLICT_REVIEW')
      .map((i) => ({ submissionId: i.submissionId, inspectionId: i.inspectionId, project: label(i.projectId), status: i.status, resourceVersionId: i.resourceVersionId })),
    activeUseFlagged: [
      ...inspections
        .filter((i) => i.status === 'CONFLICT_REVIEW')
        .map((i) => ({ type: 'INSPECTION_IN_REVIEW', id: i.submissionId, project: label(i.projectId) })),
      ...decisions
        .filter((d) => !d.expiresAt || new Date(d.expiresAt) > now)
        .map((d) => ({ type: 'PROJECT_DECISION', id: d.decisionId, project: label(d.projectId) })),
    ],
    rule: 'BR04',
  };
}

async function requestWithdrawal(actor, { resourceId, ownerOrganisationId, reason = '' }) {
  if (actor.role !== 'KNOWLEDGE_STEWARD' && actor.organisationId !== ownerOrganisationId) {
    fail(403, 'NOT_OWNER', 'Only the owning organisation or a steward can request withdrawal of a contribution.', { rule: 'BR04' });
  }
  const impact = await withdrawalImpact(actor, resourceId, ownerOrganisationId);
  const versions = await ResourceVersion.find({ resourceId, 'contributions.ownerOrganisationId': ownerOrganisationId });
  for (const v of versions) {
    let changed = false;
    for (const c of v.contributions) {
      if (c.ownerOrganisationId === ownerOrganisationId && !c.withdrawn) {
        c.withdrawalRequested = true;
        c.withdrawalRequestedBy = actor.personId;
        changed = true;
      }
    }
    if (changed) await v.save();
  }
  await recordEvent({ actorId: actor.personId, action: 'WITHDRAWAL_REQUESTED', subjectId: resourceId, metadata: { ownerOrganisationId, reason } });
  return { requested: true, impact };
}

async function decideWithdrawal(actor, { resourceId, ownerOrganisationId, reason = '' }) {
  if (!reason.trim()) fail(400, 'REASON_REQUIRED', 'A reason is required to withdraw a contribution.');
  const impact = await withdrawalImpact(actor, resourceId, ownerOrganisationId);
  const now = new Date();
  const versions = await ResourceVersion.find({ resourceId, 'contributions.ownerOrganisationId': ownerOrganisationId });
  const withdrawnVersions = [];
  for (const v of versions) {
    for (const c of v.contributions) {
      if (c.ownerOrganisationId === ownerOrganisationId && !c.withdrawn) {
        c.withdrawn = true;
        c.withdrawnAt = now;
        c.permissionStatus = 'REVOKED';
      }
    }
    if (['APPROVED', 'IN_REVIEW', ...ResourceVersion.editableStatuses].includes(v.status)) {
      v.status = 'WITHDRAWN';
      v.withdrawalReason = reason;
      v.statusHistory.push({ status: 'WITHDRAWN', at: now, by: actor.personId, note: `Contribution of ${ownerOrganisationId} withdrawn: ${reason}` });
      withdrawnVersions.push(v.versionId);
    }
    await v.save();
  }
  await recordEvent({
    actorId: actor.personId,
    action: 'CONTRIBUTION_WITHDRAWN',
    subjectId: resourceId,
    metadata: { ownerOrganisationId, reason, withdrawnVersions, retainedEvidence: impact.retainedEvidence.length },
  });
  for (const item of impact.activeUseFlagged) {
    await recordEvent({
      actorId: actor.personId,
      action: 'ACTIVE_USE_FLAGGED_FOR_REVIEW',
      subjectId: item.id,
      projectId: item.project.masked ? null : item.project.projectId,
      metadata: { resourceId, ownerOrganisationId },
    });
  }
  return { withdrawnVersions, impact };
}

const IKnowledge = { getVersionStatus, searchVersions, submitVersion, recordReview, resourceHistory, withdrawalImpact };

/* ------------------------------ HTTP handlers ------------------------------ */

const handlers = {
  search: asyncHandler(async (req, res) => res.json(await searchVersions(req.actor, req.query))),
  getVersion: asyncHandler(async (req, res) => {
    const { version } = await visibleVersion(req.actor, req.params.versionId);
    res.json({ version: decorate(version.toObject()) });
  }),
  versionStatus: asyncHandler(async (req, res) => {
    await visibleVersion(req.actor, req.params.versionId);
    res.json(await getVersionStatus(req.params.versionId, toDate(req.query.at, 'at')));
  }),
  history: asyncHandler(async (req, res) => res.json(await resourceHistory(req.actor, req.params.resourceId))),
  submit: asyncHandler(async (req, res) => res.status(201).json(await submitVersion(req.actor, req.body))),
  saveDraft: asyncHandler(async (req, res) => res.json({ version: await updateDraft(req.actor, req.params.versionId, req.body, false) })),
  submitDraft: asyncHandler(async (req, res) => res.json({ version: await updateDraft(req.actor, req.params.versionId, req.body, true) })),
  review: asyncHandler(async (req, res) => res.status(201).json(await recordReview(req.actor, req.params.versionId, req.body))),
  impact: asyncHandler(async (req, res) => {
    const { resourceId, ownerOrganisationId } = req.query;
    if (!resourceId || !ownerOrganisationId) fail(400, 'MISSING_PARAMETERS', 'resourceId and ownerOrganisationId are required.');
    res.json(await withdrawalImpact(req.actor, resourceId, ownerOrganisationId));
  }),
  requestWithdrawal: asyncHandler(async (req, res) => res.status(202).json(await requestWithdrawal(req.actor, req.body || {}))),
  decideWithdrawal: asyncHandler(async (req, res) => res.json(await decideWithdrawal(req.actor, req.body || {}))),
  projectsUsing: asyncHandler(async (req, res) => {
    // Small helper for the UI: which visible projects reference a version.
    const label = await IAccess.projectLabeller(req.actor.personId);
    const ids = await InspectionRecord.distinct('projectId', { resourceVersionId: req.params.versionId });
    const projects = await Project.find({ projectId: { $in: ids } }).lean();
    res.json({ projects: projects.map((p) => label(p.projectId)) });
  }),
};

module.exports = { IKnowledge, handlers };
