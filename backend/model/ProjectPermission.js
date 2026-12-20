const mongoose = require('mongoose');

const ACCESS_STATUSES = ['PERMITTED', 'DENIED', 'VERIFICATION_REQUIRED'];

/** A message received from a corporate source (simulated ICorporateLookup feed). */
const sourceRecordSchema = new mongoose.Schema(
  {
    source: { type: String, enum: ['HR', 'PROJECT', 'CLIENT'], required: true },
    granted: { type: Boolean, required: true },
    issuedAt: { type: Date, required: true },
    receivedAt: { type: Date, default: Date.now },
    superseded: { type: Boolean, default: false }, // a late message older than one already applied
    note: { type: String, default: '' },
  },
  { _id: false }
);

const projectPermissionSchema = new mongoose.Schema(
  {
    personId: { type: String, required: true, index: true },
    projectId: { type: String, required: true, index: true },
    accessStatus: { type: String, enum: ACCESS_STATUSES, default: 'VERIFICATION_REQUIRED' },
    hasConflict: { type: Boolean, default: false },
    clientAuthorized: { type: Boolean, default: false },
    reason: { type: String, default: '' },
    sourceRecords: { type: [sourceRecordSchema], default: [] },
    verifiedBy: { type: String, default: null },
    verifiedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

projectPermissionSchema.index({ personId: 1, projectId: 1 }, { unique: true });

const ProjectPermission = mongoose.model('ProjectPermission', projectPermissionSchema);
ProjectPermission.ACCESS_STATUSES = ACCESS_STATUSES;
module.exports = ProjectPermission;
