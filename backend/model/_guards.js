/**
 * Schema guards used to make evidence records tamper-evident at the persistence layer.
 * They throw errors shaped like BusinessRuleError so the API reports the violated rule.
 */
function ruleError(status, code, message, rule) {
  const err = new Error(message);
  err.isBusinessRule = true;
  err.status = status;
  err.code = code;
  err.rule = rule;
  return err;
}

function updatedPaths(update) {
  if (!update) return [];
  const paths = [];
  for (const [key, value] of Object.entries(update)) {
    if (key.startsWith('$')) {
      if (value && typeof value === 'object') paths.push(...Object.keys(value));
    } else {
      paths.push(key);
    }
  }
  return paths.map((p) => p.split('.')[0]);
}

/** Reject query updates that touch any protected path. */
function protectPaths(schema, protectedPaths, { code, message, rule, allowSave }) {
  const ops = ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace'];
  schema.pre(ops, function guard(next) {
    const touched = updatedPaths(this.getUpdate()).filter((p) => protectedPaths === '*' || protectedPaths.includes(p));
    if (touched.length) return next(ruleError(409, code, `${message} (${touched.join(', ')})`, rule));
    return next();
  });
  schema.pre('save', function guardSave(next) {
    if (this.isNew) return next();
    const fields = protectedPaths === '*' ? Object.keys(schema.paths) : protectedPaths;
    const touched = fields.filter((p) => p !== '_id' && p !== '__v' && this.isModified(p) && !allowSave?.(this, p));
    if (touched.length) return next(ruleError(409, code, `${message} (${touched.join(', ')})`, rule));
    return next();
  });
}

/** Evidence must never be deleted through the application. */
function forbidDelete(schema, { code, message, rule }) {
  const ops = ['deleteOne', 'deleteMany', 'findOneAndDelete', 'findOneAndRemove'];
  schema.pre(ops, function guard(next) {
    next(ruleError(409, code, message, rule));
  });
  schema.pre('deleteOne', { document: true, query: false }, function guardDoc(next) {
    next(ruleError(409, code, message, rule));
  });
}

module.exports = { protectPaths, forbidDelete, ruleError };
