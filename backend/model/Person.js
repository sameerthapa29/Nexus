const mongoose = require('mongoose');

const ROLES = [
  'PROJECT_USER',
  'PROJECT_LEAD',
  'KNOWLEDGE_AUTHOR',
  'KNOWLEDGE_REVIEWER',
  'KNOWLEDGE_STEWARD',
  'FIELD_ENGINEER',
  'DIRECTOR',
];

const personSchema = new mongoose.Schema(
  {
    personId: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    role: { type: String, enum: ROLES, required: true },
    organisationId: { type: String, required: true, index: true },
    experienceYears: { type: Number, min: 0, default: 0 },
    active: { type: Boolean, default: true },
    specialisms: { type: [String], default: [] },
    // Acquired offices kept their own staff identifiers; keep them for matching corporate feeds.
    legacyIds: { type: [String], default: [] },
  },
  { timestamps: true }
);

const Person = mongoose.model('Person', personSchema);
Person.ROLES = ROLES;
module.exports = Person;
