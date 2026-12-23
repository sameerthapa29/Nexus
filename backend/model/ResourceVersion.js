const mongoose = require('mongoose');
const { protectPaths } = require('./_guards');

const EDITABLE = ['DRAFT', 'REJECTED', 'CHANGES_REQUESTED'];
const VERSION_STATUSES = [...EDITABLE, 'IN_REVIEW', 'APPROVED', 'WITHDRAWN', 'SUPERSEDED'];
const REVIEW_OUTCOMES = ['APPROVED', 'REJECTED', 'CHANGES_REQUESTED'];

/** Contribution: who owns a section and under what reuse terms (BR04). */
const contributionSchema = new mongoose.Schema(
  {
    contributionId: { type: String, required: true },
    ownerOrganisationId: { type: String, required: true },
    contributorId: { type: String, default: null }, // person who wrote the section (BR03 conflict of interest)
    section: { type: String, default: '' },
    permissionStatus: { type: String, enum: ['GRANTED', 'RESTRICTED', 'REVOKED'], default: 'GRANTED' },
    withdrawn: { type: Boolean, default: false },
    withdrawnAt: { type: Date, default: null },
    withdrawalRequested: { type: Boolean, default: false },
    withdrawalRequestedBy: { type: String, default: null },
    restrictedReuse: { type: Boolean, default: false }, // may be consulted, not incorporated in shared guidance
    inheritedFrom: { type: String, default: null }, // versionId the section was carried forward from
    notes: { type: String, default: '' },
  },
  { _id: false }
);

/** ReviewDecision (BR03): exact version, reviewer, outcome and time. */
const reviewSchema = new mongoose.Schema(
  {
    reviewerId: { type: String, required: true },
    versionId: { type: String, required: true },
    outcome: { type: String, enum: REVIEW_OUTCOMES, required: true },
    reviewedAt: { type: Date, required: true, default: Date.now },
    notes: { type: String, default: '' },
  },
  { _id: false }
);

const statusChangeSchema = new mongoose.Schema(
  {
    status: { type: String, enum: VERSION_STATUSES, required: true },
    at: { type: Date, required: true, default: Date.now },
    by: { type: String, default: 'SYSTEM' },
    note: { type: String, default: '' },
  },
  { _id: false }
);

const resourceVersionSchema = new mongoose.Schema(
  {
    resourceId: { type: String, required: true, index: true, immutable: true },
    title: { type: String, required: true, trim: true },
    versionId: { type: String, required: true, unique: true, immutable: true }, // BR02
    versionNumber: { type: Number, required: true, immutable: true },
    variant: { type: String, default: 'BASE', trim: true, immutable: true },
    applicability: { type: String, default: '' },
    status: { type: String, enum: VERSION_STATUSES, default: 'DRAFT', index: true },
    restrictedClient: { type: String, default: null, immutable: true },
    projectId: { type: String, default: null },
    authorId: { type: String, required: true, immutable: true },
    basedOnVersionId: { type: String, default: null, immutable: true },
    content: { type: String, required: true },
    previousSubmissions: [{
      _id: false,
      title: String,
      applicability: String,
      content: String,
      reviews: [reviewSchema],
      archivedAt: Date,
    }],
    contributions: { type: [contributionSchema], default: [] },
    reviews: { type: [reviewSchema], default: [] },
    requiredApprovals: { type: Number, min: 1, max: 5, default: 1 },
    statusHistory: { type: [statusChangeSchema], default: [] },
    approvedAt: { type: Date, default: null },
    supersededBy: { type: String, default: null },
    withdrawalReason: { type: String, default: '' },
  },
  { timestamps: true, optimisticConcurrency: true }
);

resourceVersionSchema.index({ resourceId: 1, versionNumber: 1 }, { unique: true });

function rememberStatus(doc) {
  doc.$locals.savedStatus = doc.status;
}
resourceVersionSchema.post('init', rememberStatus);
resourceVersionSchema.post('save', rememberStatus);
resourceVersionSchema.statics.editableStatuses = EDITABLE;

protectPaths(
  resourceVersionSchema,
  ['resourceId', 'title', 'versionId', 'versionNumber', 'variant', 'applicability', 'content', 'authorId', 'basedOnVersionId', 'restrictedClient'],
  {
    code: 'VERSION_CONTENT_IMMUTABLE',
    message: 'Only unpublished drafts can be edited',
    rule: 'BR02',
    allowSave: (doc, field) => EDITABLE.includes(doc.$locals.savedStatus) && !doc.approvedAt &&
      ['title', 'applicability', 'content'].includes(field),
  }
);

/** Status of a version at a past moment (point-in-time evidence). */
resourceVersionSchema.statics.statusAt = function statusAt(version, at) {
  if (!version) return null;
  const t = new Date(at).getTime();
  let status = null;
  for (const change of version.statusHistory || []) {
    if (new Date(change.at).getTime() <= t) status = change.status;
  }
  return status;
};

const ResourceVersion = mongoose.model('ResourceVersion', resourceVersionSchema);
ResourceVersion.STATUSES = VERSION_STATUSES;
ResourceVersion.REVIEW_OUTCOMES = REVIEW_OUTCOMES;
module.exports = ResourceVersion;
