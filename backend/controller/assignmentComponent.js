/**
 * AssignmentComponent - provides IAssignment, requires IAccess and IEvidence.
 * BR05 a booking is confirmed only when experience, certification valid for the whole period
 *      (including partial-day slots), availability and client acceptance all hold; no overlaps.
 * BR06 replacing a specialist or modifying an assignment needs fresh client acceptance.
 */
const { SpecialistBooking, Certification, Person } = require('../model');
const { fail, asyncHandler, BusinessRuleError } = require('./support/errors');
const { recordEvent } = require('./support/audit');
const { newId, toDate } = require('./support/ids');
const { IAccess } = require('./accessComponent');

const { SLOT_HOLDING } = SpecialistBooking;
const MAX_BOOKING_DAYS = 31;
const fmt = (d) => new Date(d).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

function parsePeriod(startTime, endTime) {
  const start = toDate(startTime, 'startTime');
  const end = toDate(endTime, 'endTime');
  if (!start || !end) fail(400, 'PERIOD_REQUIRED', 'startTime and endTime are required.', { rule: 'BR05' });
  if (end <= start) fail(400, 'INVALID_PERIOD', 'endTime must be after startTime.', { rule: 'BR05' });
  if (end - start > MAX_BOOKING_DAYS * 86400000) fail(400, 'PERIOD_TOO_LONG', `A booking may cover at most ${MAX_BOOKING_DAYS} days.`, { rule: 'BR05' });
  return { start, end };
}

/** Run every BR05 eligibility check and report each one (passed or not). */
async function evaluateEligibility({ specialistId, start, end, minExperienceYears = 0, requiredCertification = null, excludeBookingIds = [], viewerId }) {
  const checks = [];
  const add = (check, passed, detail) => checks.push({ check, passed, detail, rule: 'BR05' });

  const specialist = await Person.findOne({ personId: specialistId }).lean();
  if (!specialist) {
    add('identity', false, `Specialist ${specialistId} is not known to HR records.`);
    return { eligible: false, checks, specialist: null };
  }
  add('employment', specialist.active, specialist.active ? 'Currently engaged (HR).' : 'HR records the specialist as not currently engaged.');

  const minExp = Number(minExperienceYears) || 0;
  add('experience', specialist.experienceYears >= minExp, `${specialist.experienceYears} years recorded; ${minExp} required.`);

  const certFilter = { specialistId, verified: true };
  if (requiredCertification) certFilter.title = requiredCertification;
  const certs = await Certification.find(certFilter).sort({ validUntil: -1 }).lean();
  const covering = certs.find((c) => c.validFrom <= start && c.validUntil >= end);
  if (covering) {
    add('certification', true, `${covering.title} valid ${fmt(covering.validFrom)} to ${fmt(covering.validUntil)}.`);
  } else {
    const expiring = certs.find((c) => c.validUntil > start && c.validUntil < end);
    const notYet = certs.find((c) => c.validFrom > start && c.validFrom < end);
    let detail;
    if (expiring) detail = `${expiring.title} expires ${fmt(expiring.validUntil)}, during the booking (${fmt(start)} to ${fmt(end)}).`;
    else if (notYet) detail = `${notYet.title} only becomes valid ${fmt(notYet.validFrom)}.`;
    else if (certs.length) detail = `No ${requiredCertification || 'verified certification'} is valid for the booking period (latest expired ${fmt(certs[0].validUntil)}).`;
    else detail = `No verified ${requiredCertification || 'certification'} on record.`;
    add('certification', false, detail);
  }

  const overlaps = await SpecialistBooking.find({
    specialistId,
    status: { $in: SLOT_HOLDING },
    bookingId: { $nin: excludeBookingIds },
    startTime: { $lt: end },
    endTime: { $gt: start },
  }).lean();
  if (overlaps.length) {
    const label = viewerId ? await IAccess.projectLabeller(viewerId) : (id) => ({ label: id });
    add(
      'availability',
      false,
      `Overlaps ${overlaps
        .map((o) => `${o.bookingId} (${label(o.projectId).label}, ${fmt(o.startTime)} to ${fmt(o.endTime)}, ${o.status})`)
        .join('; ')}.`
    );
  } else {
    add('availability', true, 'No overlapping reservations.');
  }

  return { eligible: checks.every((c) => c.passed), checks, specialist, certification: covering || null };
}

/** Tie-break for two confirmations racing for the same slot: the earlier write wins. */
async function loseRaceIfNeeded(booking, excludeBookingIds = []) {
  const clash = await SpecialistBooking.findOne({
    _id: { $lt: booking._id },
    specialistId: booking.specialistId,
    status: { $in: SLOT_HOLDING },
    bookingId: { $nin: [booking.bookingId, ...excludeBookingIds] },
    startTime: { $lt: booking.endTime },
    endTime: { $gt: booking.startTime },
  }).lean();
  if (!clash) return;
  booking.status = 'REJECTED';
  booking.rejectionReason = `Another reservation (${clash.bookingId}) for the same period was recorded first.`;
  await booking.save();
  await recordEvent({ actorId: booking.requestedBy, action: 'BOOKING_REJECTED_CONCURRENT', subjectId: booking.bookingId, projectId: booking.projectId, metadata: { clash: clash.bookingId } });
  throw new BusinessRuleError(409, 'BOOKING_OVERLAP', booking.rejectionReason, { rule: 'BR05', details: { bookingId: booking.bookingId, clash: clash.bookingId } });
}

function acceptanceGiven(clientAcceptedPersonId, specialistId) {
  if (!clientAcceptedPersonId) return false;
  if (clientAcceptedPersonId !== specialistId) {
    fail(409, 'ACCEPTANCE_MISMATCH', `The client accepted ${clientAcceptedPersonId}, not ${specialistId}. Acceptance applies to a specific person.`, { rule: 'BR06' });
  }
  return true;
}

/* ------------------------------ IAssignment ------------------------------ */

async function confirmBooking(actor, body) {
  const {
    projectId,
    specialistId,
    startTime,
    endTime,
    minExperienceYears = 0,
    requiredCertification = null,
    clientAcceptedPersonId = null,
    dependentArrangements = [],
    notes = '',
  } = body || {};
  if (!specialistId) fail(400, 'SPECIALIST_REQUIRED', 'specialistId is required.');
  const { start, end } = parsePeriod(startTime, endTime);
  const accepted = acceptanceGiven(clientAcceptedPersonId, specialistId);

  const evaluation = await evaluateEligibility({ specialistId, start, end, minExperienceYears, requiredCertification, viewerId: actor.personId });
  const base = {
    bookingId: newId('BKG'),
    projectId,
    specialistId,
    requestedBy: actor.personId,
    startTime: start,
    endTime: end,
    minExperienceYears,
    requiredCertification: requiredCertification || null,
    dependentArrangements,
    notes,
    requestedAt: new Date(),
  };

  if (!evaluation.eligible) {
    const failed = evaluation.checks.filter((c) => !c.passed);
    const rejected = await SpecialistBooking.create({ ...base, status: 'REJECTED', rejectionReason: failed.map((c) => c.detail).join(' ') });
    await recordEvent({ actorId: actor.personId, action: 'BOOKING_REJECTED', subjectId: rejected.bookingId, projectId, metadata: { failed } });
    throw new BusinessRuleError(422, 'BOOKING_NOT_ELIGIBLE', `Booking cannot be confirmed: ${failed.map((c) => c.check).join(', ')} check failed.`, {
      rule: 'BR05',
      details: { bookingId: rejected.bookingId, checks: evaluation.checks },
    });
  }

  const now = new Date();
  const booking = await SpecialistBooking.create({
    ...base,
    status: accepted ? 'CONFIRMED' : 'PENDING_REAPPROVAL',
    clientAcceptedPersonId: accepted ? specialistId : null,
    clientAcceptedAt: accepted ? now : null,
    confirmedAt: accepted ? now : null,
  });
  await loseRaceIfNeeded(booking);
  await recordEvent({
    actorId: actor.personId,
    action: accepted ? 'BOOKING_CONFIRMED' : 'BOOKING_AWAITING_CLIENT_ACCEPTANCE',
    subjectId: booking.bookingId,
    projectId,
    metadata: { specialistId, startTime: start, endTime: end, checks: evaluation.checks },
  });
  return { booking: booking.toObject(), checks: evaluation.checks, clientAcceptanceRequired: !accepted };
}

async function modifyBooking(actor, original, body) {
  const { startTime, endTime, specialistId, clientAcceptedPersonId = null, reason = '' } = body || {};
  if (!['CONFIRMED', 'PENDING_REAPPROVAL'].includes(original.status)) {
    fail(409, 'NOT_MODIFIABLE', `Booking is ${original.status}; only confirmed or pending bookings can be modified.`);
  }
  const newSpecialist = specialistId || original.specialistId;
  const { start, end } = parsePeriod(startTime || original.startTime, endTime || original.endTime);
  const replacing = newSpecialist !== original.specialistId;
  if (!replacing && +start === +original.startTime && +end === +original.endTime) fail(400, 'NO_CHANGE', 'Nothing to modify.');
  const accepted = acceptanceGiven(clientAcceptedPersonId, newSpecialist);

  const evaluation = await evaluateEligibility({
    specialistId: newSpecialist,
    start,
    end,
    minExperienceYears: original.minExperienceYears,
    requiredCertification: original.requiredCertification,
    excludeBookingIds: [original.bookingId],
    viewerId: actor.personId,
  });
  if (!evaluation.eligible) {
    throw new BusinessRuleError(422, 'BOOKING_NOT_ELIGIBLE', 'The modified booking fails eligibility checks; the original booking is unchanged.', {
      rule: 'BR05',
      details: { checks: evaluation.checks },
    });
  }

  const now = new Date();
  const replacement = await SpecialistBooking.create({
    bookingId: newId('BKG'),
    projectId: original.projectId,
    specialistId: newSpecialist,
    requestedBy: actor.personId,
    startTime: start,
    endTime: end,
    minExperienceYears: original.minExperienceYears,
    requiredCertification: original.requiredCertification,
    // BR06: the client's earlier acceptance is never carried over.
    status: accepted ? 'CONFIRMED' : 'PENDING_REAPPROVAL',
    clientAcceptedPersonId: accepted ? newSpecialist : null,
    clientAcceptedAt: accepted ? now : null,
    confirmedAt: accepted ? now : null,
    replacesBookingId: original.bookingId,
    requestedAt: now,
    notes: reason,
  });
  await loseRaceIfNeeded(replacement, [original.bookingId]);

  const warnings = [];
  if (replacing && original.dependentArrangements.length) {
    warnings.push(
      `Arrangements issued for ${original.specialistId} must be revoked or reissued: ${original.dependentArrangements.join('; ')}.`
    );
  }
  if (!accepted) warnings.push(`Client acceptance of ${newSpecialist} is required before ${replacement.bookingId} is confirmed; ${original.bookingId} stays in force until then.`);
  if (accepted) {
    original.status = 'CANCELLED';
    original.notes = `${original.notes} Replaced by ${replacement.bookingId}.`.trim();
    await original.save();
  }
  await recordEvent({
    actorId: actor.personId,
    action: replacing ? 'SPECIALIST_REPLACEMENT_REQUESTED' : 'BOOKING_MODIFICATION_REQUESTED',
    subjectId: replacement.bookingId,
    projectId: original.projectId,
    metadata: { replaces: original.bookingId, from: original.specialistId, to: newSpecialist, accepted, reason },
  });
  return { booking: replacement.toObject(), replaced: original.toObject(), checks: evaluation.checks, warnings, clientAcceptanceRequired: !accepted };
}

async function recordClientAcceptance(actor, booking, { acceptedPersonId }) {
  if (booking.status !== 'PENDING_REAPPROVAL') fail(409, 'NOT_PENDING', `Booking is ${booking.status}; there is no acceptance pending.`, { rule: 'BR06' });
  if (!acceptedPersonId) fail(400, 'ACCEPTED_PERSON_REQUIRED', 'acceptedPersonId is required.', { rule: 'BR06' });
  acceptanceGiven(acceptedPersonId, booking.specialistId);
  const evaluation = await evaluateEligibility({
    specialistId: booking.specialistId,
    start: booking.startTime,
    end: booking.endTime,
    minExperienceYears: booking.minExperienceYears,
    requiredCertification: booking.requiredCertification,
    excludeBookingIds: [booking.bookingId, booking.replacesBookingId].filter(Boolean),
    viewerId: actor.personId,
  });
  if (!evaluation.eligible) {
    booking.status = 'REJECTED';
    booking.rejectionReason = evaluation.checks.filter((c) => !c.passed).map((c) => c.detail).join(' ');
    await booking.save();
    throw new BusinessRuleError(422, 'BOOKING_NOT_ELIGIBLE', 'Client accepted, but the specialist no longer meets the booking conditions.', {
      rule: 'BR05',
      details: { checks: evaluation.checks },
    });
  }
  const now = new Date();
  booking.status = 'CONFIRMED';
  booking.clientAcceptedPersonId = acceptedPersonId;
  booking.clientAcceptedAt = now;
  booking.confirmedAt = now;
  await booking.save();
  let replaced = null;
  if (booking.replacesBookingId) {
    replaced = await SpecialistBooking.findOne({ bookingId: booking.replacesBookingId });
    if (replaced && ['CONFIRMED', 'PENDING_REAPPROVAL', 'SUSPENDED'].includes(replaced.status)) {
      replaced.status = 'CANCELLED';
      replaced.notes = `${replaced.notes} Replaced by ${booking.bookingId}.`.trim();
      await replaced.save();
    }
  }
  await recordEvent({ actorId: actor.personId, action: 'CLIENT_ACCEPTANCE_RECORDED', subjectId: booking.bookingId, projectId: booking.projectId, metadata: { acceptedPersonId, replaced: replaced && replaced.bookingId } });
  return { booking: booking.toObject(), replaced: replaced && replaced.toObject(), checks: evaluation.checks };
}

/** IAssignment.checkAssignment - was the engineer validly assigned at a moment? */
async function checkAssignment(engineerId, projectId, at = new Date()) {
  const t = new Date(at);
  const slack = 12 * 3600000; // tolerate same-day signing outside the reserved hours
  const bookings = await SpecialistBooking.find({
    specialistId: engineerId,
    projectId,
    status: { $in: ['CONFIRMED', 'SUSPENDED'] },
    startTime: { $lte: new Date(t.getTime() + slack) },
    endTime: { $gte: new Date(t.getTime() - slack) },
  })
    .sort({ startTime: -1 })
    .lean();
  const confirmed = bookings.find((b) => b.status === 'CONFIRMED');
  if (confirmed) return { valid: true, status: 'CONFIRMED', bookingId: confirmed.bookingId, at: t, reason: 'Confirmed assignment covers this time.' };
  const suspended = bookings.find((b) => b.status === 'SUSPENDED');
  if (suspended) {
    return {
      valid: false,
      status: 'SUSPENDED',
      bookingId: suspended.bookingId,
      at: t,
      suspendedAt: suspended.suspendedAt,
      validWhenSigned: suspended.suspendedAt ? t < new Date(suspended.suspendedAt) : false,
      reason: `Assignment suspended ${suspended.suspendedAt ? fmt(suspended.suspendedAt) : ''}: ${suspended.suspensionReason || 'pending review'}.`,
    };
  }
  return { valid: false, status: 'NONE', bookingId: null, at: t, reason: 'No confirmed assignment covers this time.' };
}

const IAssignment = { confirmBooking, modifyBooking, recordClientAcceptance, checkAssignment, evaluateEligibility };

/* ------------------------------ HTTP handlers ------------------------------ */

async function loadBooking(bookingId) {
  const booking = await SpecialistBooking.findOne({ bookingId });
  if (!booking) fail(404, 'BOOKING_NOT_FOUND', `Booking ${bookingId} not found.`);
  return booking;
}

async function enrich(bookings) {
  const ids = [...new Set(bookings.map((b) => b.specialistId))];
  const [people, certs] = await Promise.all([
    Person.find({ personId: { $in: ids } }).lean(),
    Certification.find({ specialistId: { $in: ids }, verified: true }).lean(),
  ]);
  const byId = new Map(people.map((p) => [p.personId, p]));
  return bookings.map((b) => {
    const relevant = certs.filter((c) => c.specialistId === b.specialistId && (!b.requiredCertification || c.title === b.requiredCertification));
    const covering = relevant.find((c) => c.validFrom <= b.startTime && c.validUntil >= b.endTime);
    const soonest = relevant.sort((a, z) => new Date(z.validUntil) - new Date(a.validUntil))[0];
    const hours = (new Date(b.endTime) - new Date(b.startTime)) / 3600000;
    return {
      ...b,
      specialistName: byId.get(b.specialistId)?.name || b.specialistId,
      durationHours: Math.round(hours * 10) / 10,
      partialDay: hours < 8,
      certification: covering || soonest || null,
      certificationValidThroughout: !!covering,
      clientAccepted: !!b.clientAcceptedPersonId && b.clientAcceptedPersonId === b.specialistId,
    };
  });
}

const handlers = {
  listBookings: asyncHandler(async (req, res) => {
    const bookings = await SpecialistBooking.find({ projectId: req.projectId }).sort({ startTime: 1 }).lean();
    res.json({ bookings: await enrich(bookings) });
  }),
  listSpecialists: asyncHandler(async (req, res) => {
    const certs = await Certification.find().lean();
    const ids = [...new Set(certs.map((c) => c.specialistId))];
    const people = await Person.find({ personId: { $in: ids } }).sort({ name: 1 }).lean();
    const upcoming = await SpecialistBooking.find({ specialistId: { $in: ids }, status: { $in: SLOT_HOLDING }, endTime: { $gte: new Date(Date.now() - 86400000) } })
      .sort({ startTime: 1 })
      .lean();
    const label = await IAccess.projectLabeller(req.actor.personId);
    res.json({
      specialists: people.map((p) => ({
        personId: p.personId,
        name: p.name,
        role: p.role,
        organisationId: p.organisationId,
        experienceYears: p.experienceYears,
        active: p.active,
        specialisms: p.specialisms,
        certifications: certs
          .filter((c) => c.specialistId === p.personId)
          .map(({ certificationId, title, validFrom, validUntil, verified }) => ({ certificationId, title, validFrom, validUntil, verified })),
        // Project history is masked for restricted projects (case: expert history revealed a client).
        commitments: upcoming
          .filter((b) => b.specialistId === p.personId)
          .map((b) => ({ bookingId: label(b.projectId).masked ? null : b.bookingId, project: label(b.projectId), startTime: b.startTime, endTime: b.endTime, status: b.status })),
      })),
    });
  }),
  create: asyncHandler(async (req, res) => res.status(201).json(await confirmBooking(req.actor, { ...req.body, projectId: req.projectId }))),
  modify: asyncHandler(async (req, res) => res.status(201).json(await modifyBooking(req.actor, req.booking, req.body))),
  clientAcceptance: asyncHandler(async (req, res) => res.json(await recordClientAcceptance(req.actor, req.booking, req.body || {}))),
  suspend: asyncHandler(async (req, res) => {
    const b = req.booking;
    if (b.status !== 'CONFIRMED') fail(409, 'NOT_CONFIRMED', `Booking is ${b.status}; only confirmed bookings can be suspended.`);
    b.status = 'SUSPENDED';
    b.suspendedAt = new Date();
    b.suspensionReason = (req.body && req.body.reason) || 'Pending certification check';
    await b.save();
    await recordEvent({ actorId: req.actor.personId, action: 'ASSIGNMENT_SUSPENDED', subjectId: b.bookingId, projectId: b.projectId, metadata: { reason: b.suspensionReason } });
    res.json({ booking: b.toObject() });
  }),
  reinstate: asyncHandler(async (req, res) => {
    const b = req.booking;
    if (b.status !== 'SUSPENDED') fail(409, 'NOT_SUSPENDED', `Booking is ${b.status}.`);
    const evaluation = await evaluateEligibility({
      specialistId: b.specialistId,
      start: b.startTime,
      end: b.endTime,
      minExperienceYears: b.minExperienceYears,
      requiredCertification: b.requiredCertification,
      excludeBookingIds: [b.bookingId],
      viewerId: req.actor.personId,
    });
    if (!evaluation.eligible) {
      throw new BusinessRuleError(422, 'BOOKING_NOT_ELIGIBLE', 'The assignment cannot be reinstated.', { rule: 'BR05', details: { checks: evaluation.checks } });
    }
    b.status = 'CONFIRMED';
    await b.save();
    await recordEvent({ actorId: req.actor.personId, action: 'ASSIGNMENT_REINSTATED', subjectId: b.bookingId, projectId: b.projectId });
    res.json({ booking: b.toObject(), checks: evaluation.checks });
  }),
  cancel: asyncHandler(async (req, res) => {
    const b = req.booking;
    if (!SLOT_HOLDING.includes(b.status)) fail(409, 'NOT_CANCELLABLE', `Booking is ${b.status}.`);
    b.status = 'CANCELLED';
    b.notes = `${b.notes} Cancelled: ${(req.body && req.body.reason) || 'no reason given'}.`.trim();
    await b.save();
    await recordEvent({ actorId: req.actor.personId, action: 'BOOKING_CANCELLED', subjectId: b.bookingId, projectId: b.projectId, metadata: { reason: req.body && req.body.reason } });
    res.json({ booking: b.toObject() });
  }),
  checkAssignment: asyncHandler(async (req, res) => {
    const { engineerId, at } = req.query;
    if (!engineerId) fail(400, 'ENGINEER_REQUIRED', 'engineerId is required.');
    res.json(await checkAssignment(engineerId, req.projectId, toDate(at, 'at') || new Date()));
  }),
};

/** Route helper: load booking and expose its project for the BR01 guard. */
const attachBooking = asyncHandler(async (req, res, next) => {
  req.booking = await loadBooking(req.params.bookingId);
  next();
});

module.exports = { IAssignment, handlers, attachBooking };
