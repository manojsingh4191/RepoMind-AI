import express from 'express';
import { handleGitHubWebhook, getWebhookStatus } from '../controllers/webhookController.js';
import { optionalAuth } from '../middleware/auth.js';

const router = express.Router();

// Webhook endpoint - public but verified by signature
// We need raw body for signature verification
router.post('/github', express.raw({ type: 'application/json' }), handleGitHubWebhook);

// Protected routes for webhook status
router.use(optionalAuth);
router.get('/github/:repoId/status', getWebhookStatus);

export default router;