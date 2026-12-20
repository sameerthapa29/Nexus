const mongoose = require('mongoose');

/**
 * Project (business concept "Project", represented by projectId in the type model).
 * `restricted` projects never contribute to metrics and their names are masked for
 * anyone without current access (BR01, BR09).
 */
const projectSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    clientOrganisationId: { type: String, default: null, index: true },
    leadOfficeId: { type: String, required: true },
    region: { type: String, required: true },
    restricted: { type: Boolean, default: false },
    status: { type: String, enum: ['ACTIVE', 'CLOSED'], default: 'ACTIVE' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Project', projectSchema);
