const express = require('express');
const { identify, requireRole } = require('../controller/support/identity');
const { handlers: h } = require('../controller/knowledgeComponent');

const router = express.Router();
router.use(identify);

router.get('/versions', h.search);
router.post('/versions', requireRole('KNOWLEDGE_AUTHOR', 'KNOWLEDGE_STEWARD'), h.submit);
router.get('/versions/:versionId', h.getVersion);
router.get('/versions/:versionId/status', h.versionStatus);
router.get('/versions/:versionId/projects', h.projectsUsing);
router.post('/versions/:versionId/draft', requireRole('KNOWLEDGE_AUTHOR', 'KNOWLEDGE_STEWARD'), h.saveDraft);
router.post('/versions/:versionId/submit', requireRole('KNOWLEDGE_AUTHOR', 'KNOWLEDGE_STEWARD'), h.submitDraft);
router.post('/versions/:versionId/reviews', requireRole('KNOWLEDGE_REVIEWER', 'KNOWLEDGE_STEWARD'), h.review);
router.get('/resources/:resourceId/history', h.history);

router.get('/withdrawals/impact', requireRole('KNOWLEDGE_AUTHOR', 'KNOWLEDGE_STEWARD'), h.impact);
router.post('/withdrawals/request', requireRole('KNOWLEDGE_AUTHOR', 'KNOWLEDGE_STEWARD'), h.requestWithdrawal);
router.post('/withdrawals/decide', requireRole('KNOWLEDGE_STEWARD'), h.decideWithdrawal);

module.exports = router;
