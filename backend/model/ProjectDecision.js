const mongoose = require('mongoose');
const { protectPaths, forbidDelete } = require('./_guards');

/** ProjectDecision / temporary exception (UC06). Decisions are never edited: supersede them. */
const projectDecisionSchema = new mongoose.Schema({
  decisionId: { type: String, required: true, unique: true },
  projectId: { type: String, required: true, index: true },
  authorisedBy: { type: String, required: true },
  effectiveAt: { type: Date, required: true },
  expiresAt: { type: Date, default: null },
  guidanceVersionId: { type: String, default: null, index: true },
  guidanceStatusAtDecision: { type: String, default: null },
  scope: { type: String, required: true, trim: true },
  isTemporaryException: { type: Boolean, default: false },
  summary: { type: String, required: true, trim: true },
  justification: { type: String, default: '' },
  supersedesDecisionId: { type: String, default: null },
  recordedAt: { type: Date, required: true, default: Date.now },
});

protectPaths(projectDecisionSchema, '*', {
  code: 'DECISION_IMMUTABLE',
  message: 'Recorded decisions are evidence and cannot be changed; record a superseding decision',
  rule: 'BR09',
});
forbidDelete(projectDecisionSchema, {
  code: 'EVIDENCE_NOT_DELETABLE',
  message: 'Project decisions are retained as evidence and cannot be deleted.',
  rule: 'BR09',
});

module.exports = mongoose.model('ProjectDecision', projectDecisionSchema);
