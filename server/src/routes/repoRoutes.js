import express from 'express';
import { protect } from '../middleware/auth.js';
import {
  getGitHubRepositories,
  connectRepository,
  getConnectedRepositories,
  getRepositoryById,
  disconnectRepository,
  updateRepository,
  triggerReindex,
  askCodebase,
  getChatHistory,
  clearChatHistory,
  getFileTree,
  getFileContent,
  auditRepository,
  explainFile,
  fixCode,
  getRepositoryPRs,
  reviewPR,
  getPRReview,
} from '../controllers/repoController.js';

const router = express.Router();

// All routes require authentication
router.use(protect);

// GitHub repositories (live from GitHub API)
router.get('/github', getGitHubRepositories);

// Connected repositories (stored in our DB)
router.get('/', getConnectedRepositories);
router.post('/connect', connectRepository);
router.get('/:repoId', getRepositoryById);
router.patch('/:repoId', updateRepository);
router.delete('/:repoId', disconnectRepository);
router.post('/:repoId/reindex', triggerReindex);

// Chat history
router.get('/:repoId/chat', getChatHistory);
router.delete('/:repoId/chat', clearChatHistory);

// AI Chat with codebase
router.post('/:repoId/ask', askCodebase);

// File tree & content
router.get('/:repoId/tree', getFileTree);
router.get('/:repoId/file', getFileContent);

// AI Architecture Audit & File Explainer
router.post('/:repoId/audit', auditRepository);
router.post('/:repoId/explain-file', explainFile);
router.post('/:repoId/fix-code', fixCode);

// Pull Requests
router.get('/:repoId/prs', getRepositoryPRs);
router.post('/:repoId/review-pr', reviewPR);
router.get('/:repoId/prs/:prNumber/review', getPRReview);

export default router;