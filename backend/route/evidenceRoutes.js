const express = require('express');
const { identify, requireRole } = require('../controller/support/identity');
const { requireProjectAccess } = require('../controller/accessComponent');
const { handlers: h } = require('../controller/evidenceComponent');
const { attachSubmission } = require('../controller/inspectionComponent');

const router = express.Router();
router.use(identify);

router.post('/decisions', requireRole('PROJECT_LEAD'), requireProjectAccess((req) => req.body && req.body.projectId), h.createDecision);
router.get('/decisions', requireProjectAccess((req) => req.query.projectId), h.listDecisions);
router.get('/events', requireRole('PROJECT_LEAD', 'KNOWLEDGE_STEWARD'), requireProjectAccess((req) => req.query.projectId), h.events);
router.get('/inspections/:submissionId', attachSubmission, requireProjectAccess((req) => req.record.projectId), h.dossier);
router.get('/metrics', requireRole('DIRECTOR'), h.metrics);

module.exports = router;
