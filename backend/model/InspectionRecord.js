const mongoose = require('mongoose');
const { protectPaths, forbidDelete } = require('./_guards');

const INSPECTION_STATUSES = ['ACCEPTED', 'CONFLICT_REVIEW', 'RESOLVED'];

// Everything captured in the field and signed by the client is immutable (BR08).
const SIGNED_PATHS = [
  'inspectionId',
  'projectId',
  'submissionId',
  'revisionOf',
  'resourceVersionId',
  'guidanceVersionAtCapture',
  'engineerId',
  'observations',
  'clientSignatureRef',
  'clientSignatory',
  'signedAt',
  'capturedAt',
  'kind',
  'receivedAt',
];

const inspectionRecordSchema = new mongoose.Schema(
  {
    inspectionId: { type: String, required: true, index: true, immutable: true },
    projectId: { type: String, required: true, index: true, immutable: true },
    submissionId: { type: String, required: true, unique: true, immutable: true }, // idempotency key
    revisionOf: { type: String, default: null, immutable: true },
    resourceVersionId: { type: String, required: true, immutable: true },
    guidanceVersionAtCapture: {
      type: new mongoose.Schema(
        { versionId: String, status: String, downloadedAt: Date },
        { _id: false }
      ),
      immutable: true,
    },
    engineerId: { type: String, required: true, immutable: true },
    observations: { type: String, required: true, immutable: true },
    clientSignatureRef: { type: String, default: null, immutable: true }, // data URL or document reference
    clientSignatory: { type: String, default: null, immutable: true },
    signedAt: { type: Date, default: null, immutable: true },
    capturedAt: { type: Date, default: null, immutable: true },
    receivedAt: { type: Date, default: Date.now, immutable: true },
    kind: { type: String, enum: ['FIELD_SUBMISSION', 'RESOLUTION'], default: 'FIELD_SUBMISSION', immutable: true },
    status: { type: String, enum: INSPECTION_STATUSES, required: true, index: true },
    conflictNotes: { type: [String], default: [] },
    resolution: {
      type: new mongoose.Schema(
        { resolvedBy: String, resolvedAt: Date, decision: String, notes: String, signedOriginalSubmissionId: String },
        { _id: false }
      ),
      default: null,
    },
  },
  { timestamps: true }
);

protectPaths(inspectionRecordSchema, SIGNED_PATHS, {
  code: 'SIGNED_RECORD_IMMUTABLE',
  message: 'Client-signed inspection content cannot be modified; record a linked revision instead',
  rule: 'BR08',
});
forbidDelete(inspectionRecordSchema, {
  code: 'EVIDENCE_NOT_DELETABLE',
  message: 'Inspection records are retained as evidence and cannot be deleted.',
  rule: 'BR08',
});

const InspectionRecord = mongoose.model('InspectionRecord', inspectionRecordSchema);
InspectionRecord.STATUSES = INSPECTION_STATUSES;
InspectionRecord.SIGNED_PATHS = SIGNED_PATHS;
module.exports = InspectionRecord;
