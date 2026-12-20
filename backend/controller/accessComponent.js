/**
 * AccessComponent - provides IAccess, requires ICorporateLookup (simulated here).
 * BR01: only authorised users may view project content, titles and histories;
 *       conflicting or missing authority records never grant access.
 */
const { Person, Organisation, Project, ProjectPermission } = require('../model');
const { BusinessRuleError, fail, asyncHandler } = require('./support/errors');
const { recordEvent } = require('./support/audit');
const { toDate } = require('./support/ids');

const DECISION = {
  PERMITTED: 'permitted',
  DENIED: 'denied',
  VERIFICATION_REQUIRED: 'verification-required',
};

/* ------------------------------------------------------------------ */
/* ICorporateLookup (simulation of HR, project system and client lists) */
/* ------------------------------------------------------------------ */

function latestBySource(records) {
  const latest = {};
  for (const r of records || []) {
    if (r.superseded) continue;
    if (!latest[r.source] || new Date(r.issuedAt) > new Date(latest[r.source].issuedAt)) latest[r.source] = r;
  }
  return latest;
}

/** Derive access status from the latest message of each source. */
function reconcile(permission) {
  const latest = latestBySource(permission.sourceRecords);
  const hr = latest.HR ? latest.HR.granted : undefined;
  const membership = latest.PROJECT ? latest.PROJECT.granted : undefined;
  const client = latest.CLIENT ? latest.CLIENT.granted : undefined;

  if (client !== undefined) permission.clientAuthorized = client;

  // A manual verification stands until a newer corporate message arrives.
  const newest = Object.values(latest).reduce((m, r) => Math.max(m, new Date(r.issuedAt).getTime()), 0);
  if (permission.verifiedAt && new Date(permission.verifiedAt).getTime() >= newest) return permission;

  if (hr === false && (membership === true || client === true)) {
    permission.hasConflict = true;
    permission.accessStatus = 'VERIFICATION_REQUIRED';
    permission.reason = 'HR reports the engagement has ended while project/client records still list the person.';
  } else if (membership === false || hr === false) {
    permission.hasConflict = false;
    permission.accessStatus = 'DENIED';
    permission.reason = membership === false ? 'Removed from the project by the project system.' : 'HR reports the engagement has ended.';
  } else if (hr === true || membership === true) {
    permission.hasConflict = false;
    permission.accessStatus = 'PERMITTED';
    permission.reason = '';
  }
  return permission;
}

const ICorporateLookup = {
  async lookup(personId, projectId) {
    const [person, project, permission] = await Promise.all([
      Person.findOne({ personId }).lean(),
      projectId ? Project.findOne({ projectId }).lean() : null,
      projectId ? ProjectPermission.findOne({ personId, projectId }).lean() : null,
    ]);
    const organisation = person ? await Organisation.findOne({ organisationId: person.organisationId }).lean() : null;
    const latest = latestBySource(permission ? permission.sourceRecords : []);
    return {
      person,
      organisation,
      project,
      permission,
      sources: {
        HR: { active: person ? person.active : null, lastMessage: latest.HR || null },
        PROJECT: { member: !!permission && permission.accessStatus !== 'DENIED', lastMessage: latest.PROJECT || null },
        CLIENT: {
          required: !!(project && project.clientOrganisationId),
          authorised: permission ? permission.clientAuthorized : false,
          lastMessage: latest.CLIENT || null,
        },
      },
    };
  },

  /** Ingest a (possibly late or contradictory) message from a corporate source. */
  async ingest({ source, personId, projectId, granted, issuedAt, note = '' }) {
    if (!['HR', 'PROJECT', 'CLIENT'].includes(source)) fail(400, 'INVALID_SOURCE', 'source must be HR, PROJECT or CLIENT.');
    if (typeof granted !== 'boolean') fail(400, 'INVALID_FEED', 'granted must be true or false.');
    const person = await Person.findOne({ $or: [{ personId }, { legacyIds: personId }] });
    if (!person) fail(404, 'UNKNOWN_IDENTITY', `No person matches identifier ${personId}.`, { rule: 'BR01' });
    const issued = toDate(issuedAt, 'issuedAt') || new Date();

    // HR status applies to every project of the person; other sources to one project.
    const filter = { personId: person.personId };
    if (source !== 'HR' || projectId) {
      if (!projectId) fail(400, 'PROJECT_REQUIRED', 'projectId is required for PROJECT and CLIENT feeds.');
      filter.projectId = projectId;
    }
    let permissions = await ProjectPermission.find(filter);
    if (!permissions.length && source === 'PROJECT' && granted) {
      const project = await Project.findOne({ projectId }).lean();
      if (!project) fail(404, 'PROJECT_NOT_FOUND', `Project ${projectId} does not exist.`);
      permissions = [new ProjectPermission({ personId: person.personId, projectId, accessStatus: 'VERIFICATION_REQUIRED' })];
    }

    const results = [];
    for (const perm of permissions) {
      const latest = latestBySource(perm.sourceRecords)[source];
      const late = !!latest && new Date(latest.issuedAt) > issued;
      perm.sourceRecords.push({ source, granted, issuedAt: issued, receivedAt: new Date(), superseded: late, note });
      if (!late) reconcile(perm);
      await perm.save();
      results.push({ projectId: perm.projectId, lateMessageIgnored: late, accessStatus: perm.accessStatus, hasConflict: perm.hasConflict });
    }
    return { personId: person.personId, source, results };
  },
};

/* ------------------------------------------------------------------ */
/* IAccess                                                              */
/* ------------------------------------------------------------------ */

async function checkAccess(personId, projectId, { audit = false, silent = false, actorId = null, purpose = 'access-check' } = {}) {
  const l = await ICorporateLookup.lookup(personId, projectId);
  const reasons = [];
  let accessStatus = 'PERMITTED';
  const deny = (msg) => { accessStatus = 'DENIED'; reasons.push(msg); };
  const verify = (msg) => { accessStatus = 'VERIFICATION_REQUIRED'; reasons.push(msg); };

  if (!l.person) deny('Identity is not recognised by HR records.');
  else if (!l.project) deny('Project not found or not visible to you.');
  else if (!l.person.active) deny('HR records show this person is not currently engaged.');
  else if (!l.organisation) verify('Organisation affiliation is missing from corporate records.');
  else if (!l.permission) deny('Not a member of this project.');
  else if (l.permission.hasConflict) verify(l.permission.reason || 'Corporate sources disagree about this person\'s authority.');
  else if (l.permission.accessStatus === 'DENIED') deny(l.permission.reason || 'Project membership has been revoked.');
  else if (l.permission.accessStatus === 'VERIFICATION_REQUIRED') verify(l.permission.reason || 'Membership awaits verification.');
  else if (
    l.project.clientOrganisationId &&
    l.organisation.organisationId !== l.project.clientOrganisationId &&
    !l.permission.clientAuthorized
  ) {
    deny('Not on the client\'s list of authorised personnel for this project.');
  }

  const result = {
    personId,
    projectId,
    accessStatus,
    decision: DECISION[accessStatus],
    reasons,
    isMember: !!l.permission,
    restrictedProject: !!(l.project && l.project.restricted),
    checkedAt: new Date(),
    rule: 'BR01',
  };

  // Refusals are always evidence; internal scope checks (silent) are not logged.
  if (audit || (accessStatus !== 'PERMITTED' && !silent)) {
    await recordEvent({
      actorId: actorId || personId,
      action: accessStatus === 'PERMITTED' ? 'ACCESS_PERMITTED' : accessStatus === 'DENIED' ? 'ACCESS_DENIED' : 'ACCESS_VERIFICATION_REQUIRED',
      subjectId: personId,
      projectId: l.project ? projectId : null,
      metadata: { purpose, reasons },
    });
  }
  return result;
}

/** Projects the person may currently access (used for restricted-content filtering). */
async function permittedProjects(personId) {
  const perms = await ProjectPermission.find({ personId }).lean();
  const out = [];
  for (const p of perms) {
    const r = await checkAccess(personId, p.projectId, { purpose: 'scope', silent: true });
    if (r.accessStatus === 'PERMITTED') out.push(p.projectId);
  }
  return out;
}

/** Client organisations whose restricted material the person may see. */
async function clientScope(personId) {
  const ids = await permittedProjects(personId);
  const projects = await Project.find({ projectId: { $in: ids } }).lean();
  const scope = new Set(projects.map((p) => p.clientOrganisationId).filter(Boolean));
  const person = await Person.findOne({ personId }).lean();
  if (person) scope.add(person.organisationId); // a client sees its own material
  return scope;
}

/** Label for a project that hides restricted names from people without access. */
async function projectLabeller(personId) {
  const allowed = new Set(await permittedProjects(personId));
  const projects = await Project.find().lean();
  const byId = new Map(projects.map((p) => [p.projectId, p]));
  return (projectId) => {
    const p = byId.get(projectId);
    if (!p) return { projectId, label: projectId, masked: false };
    if (p.restricted && !allowed.has(projectId)) return { projectId: 'RESTRICTED', label: 'Restricted project', masked: true };
    return { projectId, label: p.name, masked: false };
  };
}

const IAccess = { checkAccess, permittedProjects, clientScope, projectLabeller, DECISION };

/* ------------------------------------------------------------------ */
/* Middleware + HTTP handlers (IWebAPI)                                 */
/* ------------------------------------------------------------------ */

/** Guard a route on BR01 for the project returned by getProjectId(req). */
function requireProjectAccess(getProjectId) {
  return asyncHandler(async (req, res, next) => {
    const projectId = await getProjectId(req);
    if (!projectId) throw new BusinessRuleError(400, 'PROJECT_REQUIRED', 'projectId is required.');
    const access = await checkAccess(req.actor.personId, projectId, { purpose: `${req.method} ${req.baseUrl}${req.path}` });
    if (access.accessStatus !== 'PERMITTED') {
      throw new BusinessRuleError(
        403,
        access.accessStatus === 'DENIED' ? 'ACCESS_DENIED' : 'ACCESS_VERIFICATION_REQUIRED',
        `Access ${access.decision}: ${access.reasons.join(' ')}`,
        { rule: 'BR01', details: access }
      );
    }
    req.access = access;
    req.projectId = projectId;
    next();
  });
}

const listPersons = asyncHandler(async (req, res) => {
  const [persons, orgs] = await Promise.all([Person.find().sort({ role: 1, name: 1 }).lean(), Organisation.find().lean()]);
  const orgById = new Map(orgs.map((o) => [o.organisationId, o]));
  res.json({
    persons: persons.map((p) => ({
      personId: p.personId,
      name: p.name,
      role: p.role,
      organisationId: p.organisationId,
      organisationName: orgById.get(p.organisationId)?.name || p.organisationId,
      organisationType: orgById.get(p.organisationId)?.type || null,
      active: p.active,
    })),
  });
});

const listOrganisations = asyncHandler(async (req, res) => {
  const orgs = await Organisation.find().sort({ type: 1, name: 1 }).lean();
  res.json({ organisations: orgs.map(({ organisationId, name, type, region }) => ({ organisationId, name, type, region })) });
});

const listMyProjects = asyncHandler(async (req, res) => {
  const perms = await ProjectPermission.find({ personId: req.actor.personId }).lean();
  const projects = await Project.find({ projectId: { $in: perms.map((p) => p.projectId) } }).lean();
  const out = [];
  for (const project of projects) {
    const access = await checkAccess(req.actor.personId, project.projectId, { purpose: 'project-list', silent: true });
    const visible = access.accessStatus === 'PERMITTED' || !project.restricted;
    out.push({
      projectId: project.projectId,
      name: visible ? project.name : 'Restricted project (access not current)',
      region: visible ? project.region : null,
      restricted: project.restricted,
      clientOrganisationId: visible ? project.clientOrganisationId : null,
      accessStatus: access.accessStatus,
    });
  }
  out.sort((a, b) => a.projectId.localeCompare(b.projectId));
  res.json({ projects: out });
});

const checkAccessHandler = asyncHandler(async (req, res) => {
  const { projectId } = req.query;
  if (!projectId) fail(400, 'PROJECT_REQUIRED', 'projectId query parameter is required.');
  const result = await checkAccess(req.actor.personId, projectId, { audit: true, purpose: 'explicit-check' });
  res.json(result);
});

const corporateLookupHandler = asyncHandler(async (req, res) => {
  const { personId, projectId } = req.query;
  if (!personId || !projectId) fail(400, 'MISSING_PARAMETERS', 'personId and projectId are required.');
  const l = await ICorporateLookup.lookup(personId, projectId);
  const access = await checkAccess(personId, projectId, { purpose: 'lookup', silent: true });
  res.json({
    personId,
    projectId,
    person: l.person && { name: l.person.name, role: l.person.role, organisationId: l.person.organisationId, active: l.person.active },
    sources: l.sources,
    sourceRecords: l.permission ? l.permission.sourceRecords : [],
    access,
  });
});

const corporateFeedHandler = asyncHandler(async (req, res) => {
  const result = await ICorporateLookup.ingest(req.body || {});
  await recordEvent({
    actorId: req.actor.personId,
    action: 'CORPORATE_FEED_RECEIVED',
    subjectId: result.personId,
    projectId: req.body.projectId || null,
    metadata: { source: req.body.source, granted: req.body.granted, issuedAt: req.body.issuedAt, results: result.results },
  });
  res.status(202).json(result);
});

/** A project lead resolves a conflicting/missing record after checking with the sources. */
const verifyAccessHandler = asyncHandler(async (req, res) => {
  const { personId, accessStatus, note = '' } = req.body || {};
  const projectId = req.projectId;
  if (!['PERMITTED', 'DENIED'].includes(accessStatus)) fail(400, 'INVALID_STATUS', 'accessStatus must be PERMITTED or DENIED.');
  if (personId === req.actor.personId) fail(403, 'SELF_VERIFICATION', 'You cannot verify your own access.', { rule: 'BR01' });
  const person = await Person.findOne({ personId }).lean();
  if (!person) fail(404, 'UNKNOWN_IDENTITY', `Person ${personId} not found.`);
  if (accessStatus === 'PERMITTED' && !person.active) {
    fail(409, 'HR_INACTIVE', 'HR records the person as inactive; access cannot be granted until HR is corrected.', { rule: 'BR01' });
  }
  const perm = await ProjectPermission.findOne({ personId, projectId });
  if (!perm) fail(404, 'NOT_A_MEMBER', `${personId} has no membership record on ${projectId}.`);
  perm.accessStatus = accessStatus;
  perm.hasConflict = false;
  perm.reason = note || `Verified by ${req.actor.personId}`;
  perm.verifiedBy = req.actor.personId;
  perm.verifiedAt = new Date();
  await perm.save();
  await recordEvent({
    actorId: req.actor.personId,
    action: 'ACCESS_VERIFIED',
    subjectId: personId,
    projectId,
    metadata: { accessStatus, note },
  });
  res.json({ personId, projectId, accessStatus: perm.accessStatus, verifiedBy: perm.verifiedBy, verifiedAt: perm.verifiedAt });
});

module.exports = {
  IAccess,
  ICorporateLookup,
  requireProjectAccess,
  handlers: {
    listPersons,
    listOrganisations,
    listMyProjects,
    checkAccess: checkAccessHandler,
    corporateLookup: corporateLookupHandler,
    corporateFeed: corporateFeedHandler,
    verifyAccess: verifyAccessHandler,
  },
};
