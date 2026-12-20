const Person = require('../../model/Person');
const { BusinessRuleError } = require('./errors');
const { config } = require('../../database/env');

/**
 * Simulated corporate single sign-on: the acting person is supplied in the x-person-id header
 * (the UI's role switcher). In production this is replaced by a verified token from the
 * corporate identity provider; every downstream check is unchanged.
 */
async function identify(req, res, next) {
  try {
    const personId = req.get('x-person-id');
    if (!personId) {
      throw new BusinessRuleError(401, 'IDENTITY_REQUIRED', 'Select who you are acting as (x-person-id header missing).', { rule: 'BR01' });
    }
    const person = await Person.findOne({ personId }).lean();
    if (!person) {
      throw new BusinessRuleError(401, 'UNKNOWN_IDENTITY', `Identity ${personId} is not recognised by corporate records.`, { rule: 'BR01' });
    }
    req.actor = person;
    next();
  } catch (err) {
    next(err);
  }
}

const requireRole = (...roles) => (req, res, next) => {
  if (roles.includes(req.actor.role)) return next();
  return next(
    new BusinessRuleError(403, 'ROLE_NOT_PERMITTED', `This action requires the role ${roles.join(' or ')}; you are acting as ${req.actor.role}.`, {
      rule: 'BR01',
    })
  );
};

/** System interface: an integration may call with x-api-key instead of a person identity. */
function identifyIntegrationOr(...roles) {
  return async (req, res, next) => {
    const key = req.get('x-api-key');
    if (key && config.apiKey && key === config.apiKey) {
      req.actor = { personId: 'INTEGRATION', role: 'SYSTEM', name: 'Corporate integration' };
      return next();
    }
    return identify(req, res, (err) => (err ? next(err) : requireRole(...roles)(req, res, next)));
  };
}

module.exports = { identify, requireRole, identifyIntegrationOr };
