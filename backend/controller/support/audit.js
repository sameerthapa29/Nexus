const AuditEvent = require('../../model/AuditEvent');
const { newId } = require('./ids');

/**
 * IEvidence.recordEvent - append an immutable, time-stamped audit event (BR09).
 * Lives in its own module so every component can depend on it without circular requires.
 */
async function recordEvent({ actorId, action, subjectId, projectId = null, metadata = {} }) {
  return AuditEvent.create({
    eventId: newId('EVT'),
    actorId: actorId || 'SYSTEM',
    eventTime: new Date(),
    action,
    subjectId: String(subjectId),
    projectId,
    metadata,
  });
}

module.exports = { recordEvent };
