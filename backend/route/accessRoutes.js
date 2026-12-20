const express = require('express');
const { identify, requireRole, identifyIntegrationOr } = require('../controller/support/identity');
const { handlers: h, requireProjectAccess } = require('../controller/accessComponent');

const router = express.Router();

// Identity directory used by the role switcher (simulated corporate SSO).
router.get('/persons', h.listPersons);
router.get('/organisations', h.listOrganisations);

router.get('/projects', identify, h.listMyProjects);
router.get('/check', identify, h.checkAccess);
router.get(
  '/lookup',
  identify,
  requireRole('PROJECT_LEAD', 'KNOWLEDGE_STEWARD'),
  requireProjectAccess((req) => req.query.projectId),
  h.corporateLookup
);
// ICorporateLookup feed: an integration (x-api-key) or a lead/steward simulating one.
router.post('/corporate-feed', identifyIntegrationOr('PROJECT_LEAD', 'KNOWLEDGE_STEWARD'), h.corporateFeed);
router.post(
  '/verify',
  identify,
  requireRole('PROJECT_LEAD'),
  requireProjectAccess((req) => req.body && req.body.projectId),
  h.verifyAccess
);

module.exports = router;
