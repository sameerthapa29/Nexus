const crypto = require('crypto');

/** Collision-resistant, human-readable identifiers, e.g. EVT-M3K2ZQ1A-9F3C */
function newId(prefix) {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toDate(value, field) {
  if (value === undefined || value === null || value === '') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    const { BusinessRuleError } = require('./errors');
    throw new BusinessRuleError(400, 'INVALID_DATE', `${field} is not a valid date/time.`);
  }
  return d;
}

module.exports = { newId, escapeRegex, toDate };
