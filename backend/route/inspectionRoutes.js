const express = require('express');
const { identify, requireRole } = require('../controller/support/identity');
const { requireProjectAccess } = require('../controller/accessComponent');
const { handlers: h, attachSubmission, attachInspection } = require('../controller/inspectionComponent');

const router = express.Router();
router.use(identify);

router.get('/', requireProjectAccess((req) => req.query.projectId), h.list);
router.get('/:inspectionId/chain', attachInspection, requireProjectAccess((req) => req.inspectionProjectId), h.chain);
// Access is evaluated inside submitInspection so signed field evidence is preserved even when
// the engineer's authority changed while offline (it is flagged rather than lost).
router.post('/submissions', requireRole('FIELD_ENGINEER'), h.submit);
router.get('/submissions/:submissionId', attachSubmission, requireProjectAccess((req) => req.record.projectId), h.get);
router.post(
  '/submissions/:submissionId/resolve',
  requireRole('PROJECT_LEAD'),
  attachSubmission,
  requireProjectAccess((req) => req.record.projectId),
  h.resolve
);

module.exports = router;
