/**
 * IWebAPI - the system interface browsers use. Each sub-router fronts one business interface.
 */
const express = require('express');
const mongoose = require('mongoose');

const router = express.Router();

router.get('/', (req, res) => {
  res.json({
    name: 'Asterion Nexus API',
    interfaces: {
      IAccess: '/api/access',
      IKnowledge: '/api/knowledge',
      IAssignment: '/api/assignments',
      IInspection: '/api/inspections',
      IEvidence: '/api/evidence',
    },
    identity: 'Send the acting person in the x-person-id header.',
  });
});

router.get('/health', (req, res) => {
  const state = mongoose.connection.readyState; // 1 = connected
  res.status(state === 1 ? 200 : 503).json({ status: state === 1 ? 'ok' : 'degraded', database: state === 1 ? 'connected' : 'disconnected', time: new Date() });
});

router.use('/access', require('./accessRoutes'));
router.use('/knowledge', require('./knowledgeRoutes'));
router.use('/assignments', require('./assignmentRoutes'));
router.use('/inspections', require('./inspectionRoutes'));
router.use('/evidence', require('./evidenceRoutes'));

module.exports = router;
