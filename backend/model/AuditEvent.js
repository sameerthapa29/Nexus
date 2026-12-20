const mongoose = require('mongoose');
const { protectPaths, forbidDelete } = require('./_guards');

/** Append-only, time-stamped audit trail (BR09). */
const auditEventSchema = new mongoose.Schema({
  eventId: { type: String, required: true, unique: true },
  actorId: { type: String, required: true, index: true },
  eventTime: { type: Date, required: true, default: Date.now, index: true },
  action: { type: String, required: true, index: true },
  subjectId: { type: String, required: true, index: true },
  projectId: { type: String, default: null, index: true },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
});

protectPaths(auditEventSchema, '*', {
  code: 'AUDIT_APPEND_ONLY',
  message: 'Audit events are append-only',
  rule: 'BR09',
});
forbidDelete(auditEventSchema, {
  code: 'AUDIT_APPEND_ONLY',
  message: 'Audit events are append-only and cannot be deleted.',
  rule: 'BR09',
});

module.exports = mongoose.model('AuditEvent', auditEventSchema);
