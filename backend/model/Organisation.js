const mongoose = require('mongoose');

const ORGANISATION_TYPES = ['INTERNAL_OFFICE', 'PARTNER', 'CLIENT'];

const organisationSchema = new mongoose.Schema(
  {
    organisationId: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ORGANISATION_TYPES, required: true },
    region: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

const Organisation = mongoose.model('Organisation', organisationSchema);
Organisation.TYPES = ORGANISATION_TYPES;
module.exports = Organisation;
