/**
 * Business-rule aware errors. Every rejection carries the business rule (BR01-BR09)
 * it enforces so that the client UI can show which invariant blocked the action.
 */
class BusinessRuleError extends Error {
  constructor(status, code, message, { rule = null, details = null } = {}) {
    super(message);
    this.name = 'BusinessRuleError';
    this.isBusinessRule = true;
    this.status = status;
    this.code = code;
    this.rule = rule;
    this.details = details;
  }
}

function fail(status, code, message, opts) {
  throw new BusinessRuleError(status, code, message, opts);
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function notFound(req, res) {
  res.status(404).json({ error: { code: 'ROUTE_NOT_FOUND', message: `No route for ${req.method} ${req.originalUrl}` } });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err && err.isBusinessRule) {
    return res.status(err.status || 409).json({
      error: { code: err.code, message: err.message, rule: err.rule || null, details: err.details || null },
    });
  }
  if (err && err.name === 'ValidationError') {
    const fields = Object.fromEntries(Object.entries(err.errors || {}).map(([k, v]) => [k, v.message]));
    return res.status(400).json({ error: { code: 'VALIDATION_FAILED', message: 'Request data is invalid.', details: { fields } } });
  }
  if (err && err.name === 'CastError') {
    return res.status(400).json({ error: { code: 'INVALID_VALUE', message: `Invalid value for ${err.path}.` } });
  }
  if (err && err.name === 'VersionError') {
    return res.status(409).json({
      error: { code: 'CONCURRENT_UPDATE', message: 'The record was changed by someone else. Reload and try again.' },
    });
  }
  if (err && err.code === 11000) {
    return res.status(409).json({
      error: { code: 'DUPLICATE_KEY', message: 'A record with the same unique identifier already exists.', details: { key: err.keyValue } },
    });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON.' } });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' } });
  }
  console.error('[error]', err);
  return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error.' } });
}

module.exports = { BusinessRuleError, fail, asyncHandler, notFound, errorHandler };
