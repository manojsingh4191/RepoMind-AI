import crypto from 'crypto';
import { Repository } from '../models/Repository.js';
import { PullRequest } from '../models/PullRequest.js';
import { AnalysisJob } from '../models/AnalysisJob.js';
import { repoIndexingQueue, prAnalysisQueue } from '../queues/index.js';
import { env } from '../config/env.js';

/**
 * Verify GitHub webhook signature
 * @param {string} payload - Raw request body
 * @param {string} signature - X-Hub-Signature-256 header
 * @param {string} secret - Webhook secret
 * @returns {boolean} True if signature is valid
 */
function verifySignature(payload, signature, secret) {
  const expectedSignature = `sha256=${crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex')}`;

  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature));
}

/**
 * Handle GitHub webhook events
 * @route POST /api/webhooks/github
 */
export async function handleGitHubWebhook(req, res, next) {
  try {
    const signature = req.headers['x-hub-signature-256'];
    const event = req.headers['x-github-event'];
    const deliveryId = req.headers['x-github-delivery'];
    const payload = req.body;

    // Verify webhook signature
    if (!signature || !verifySignature(JSON.stringify(payload), signature, env.GITHUB_WEBHOOK_SECRET)) {
      console.warn('❌ Invalid webhook signature', { deliveryId, event });
      return res.status(401).json({
        status: 'error',
        code: 'INVALID_SIGNATURE',
        message: 'Invalid webhook signature',
      });
    }

    console.log(`📨 Received GitHub webhook: ${event} (${deliveryId})`);

    // Handle different event types
    switch (event) {
      case 'pull_request':
        await handlePullRequestEvent(payload, deliveryId);
        break;
      case 'push':
        await handlePushEvent(payload, deliveryId);
        break;
      case 'repository':
        await handleRepositoryEvent(payload, deliveryId);
        break;
      case 'installation':
        await handleInstallationEvent(payload, deliveryId);
        break;
      case 'ping':
        // GitHub sends ping event to verify webhook
        return res.json({ status: 'success', message: 'pong' });
      default:
        console.log(`ℹ️ Unhandled webhook event: ${event}`);
    }

    res.json({ status: 'success', message: 'Webhook processed' });
  } catch (error) {
    console.error('❌ Webhook processing error:', error);
    next(error);
  }
}

/**
 * Handle pull_request events (opened, synchronize, reopened, closed, etc.)
 */
async function handlePullRequestEvent(payload, deliveryId) {
  const { action, pull_request, repository } = payload;

  // Only process relevant actions
  const relevantActions = ['opened', 'synchronize', 'reopened', 'ready_for_review', 'closed'];
  if (!relevantActions.includes(action)) {
    console.log(`ℹ️ Skipping PR action: ${action}`);
    return;
  }

  // Skip draft PRs unless they're marked ready_for_review
  if (pull_request.draft && action !== 'ready_for_review') {
    console.log(`ℹ️ Skipping draft PR: #${pull_request.number}`);
    return;
  }

  // Find the repository in our database
  const repo = await Repository.findOne({ githubRepoId: repository.id });
  if (!repo) {
    console.log(`ℹ️ Repository not tracked: ${repository.full_name}`);
    return;
  }

  // Find or create PR
  let pr = await PullRequest.findByGithubId(repo._id, pull_request.id);

  if (!pr) {
    // Create new PR
    pr = await PullRequest.create({
      repository: repo._id,
      githubPrId: pull_request.id,
      number: pull_request.number,
      title: pull_request.title,
      description: pull_request.body || '',
      state: pull_request.state === 'closed' && pull_request.merged ? 'merged' : pull_request.state,
      isDraft: pull_request.draft,
      baseBranch: pull_request.base.ref,
      headBranch: pull_request.head.ref,
      baseSha: pull_request.base.sha,
      headSha: pull_request.head.sha,
      additions: pull_request.additions || 0,
      deletions: pull_request.deletions || 0,
      changedFiles: pull_request.changed_files || 0,
      author: {
        login: pull_request.user?.login,
        id: pull_request.user?.id,
        avatarUrl: pull_request.user?.avatar_url,
        type: pull_request.user?.type,
      },
      htmlUrl: pull_request.html_url,
      diffUrl: pull_request.diff_url,
      patchUrl: pull_request.patch_url,
    });
    console.log(`✅ Created new PR record: #${pr.number} (${repo.fullName})`);
  } else {
    // Update existing PR
    await pr.updateFromGithub(pull_request);
    console.log(`🔄 Updated PR record: #${pr.number} (${repo.fullName})`);
  }

  // Add webhook event to PR
  await pr.addWebhookEvent(action, deliveryId, payload);

  // If PR is closed/merged, update status
  if (action === 'closed') {
    pr.state = pull_request.merged ? 'merged' : 'closed';
    pr.reviewStatus = pull_request.merged ? 'merged' : 'closed';
    await pr.save();
  }

  // Queue PR analysis for opened/synchronize/reopened/ready_for_review
  if (['opened', 'synchronize', 'reopened', 'ready_for_review'].includes(action)) {
    // Update PR aiReviewStatus
    pr.aiReviewStatus = 'pending';
    await pr.save();

    // Create analysis job record
    const analysisJob = await AnalysisJob.create({
      repository: repo._id,
      pullRequest: pr._id,
      type: 'pr_analysis',
      priority: 10, // High priority for PR analysis
      input: {
        baseSha: pr.baseSha,
        headSha: pr.headSha,
        prNumber: pr.number,
      },
      status: 'queued',
    });

    // Add to BullMQ queue
    const job = await prAnalysisQueue.add('analyze-pr', {
      analysisJobId: analysisJob._id.toString(),
      repositoryId: repo._id.toString(),
      pullRequestId: pr._id.toString(),
      baseSha: pr.baseSha,
      headSha: pr.headSha,
      prNumber: pr.number,
      repoFullName: repo.fullName,
      repoDefaultBranch: repo.defaultBranch,
      isPrivate: repo.isPrivate,
    });

    // Update analysis job with Bull job ID
    analysisJob.bullJobId = job.id;
    await analysisJob.save();

    console.log(`📋 Queued PR analysis job: ${job.id} for PR #${pr.number}`);
  }
}

/**
 * Handle push events (for branch updates, potential re-indexing)
 */
async function handlePushEvent(payload, deliveryId) {
  const { repository, ref, before, after, commits } = payload;

  // Find the repository in our database
  const repo = await Repository.findOne({ githubRepoId: repository.id });
  if (!repo) {
    console.log(`ℹ️ Repository not tracked: ${repository.full_name}`);
    return;
  }

  // Check if push is to default branch
  const branchName = ref.replace('refs/heads/', '');
  if (branchName !== repo.defaultBranch) {
    console.log(`ℹ️ Push to non-default branch: ${branchName}`);
    return;
  }

  // If repo is not currently indexing, queue incremental index
  if (repo.indexingStatus !== 'indexing') {
    console.log(`📋 Queueing incremental index for ${repo.fullName} (${branchName})`);

    // Update repo status
    repo.indexingStatus = 'pending';
    await repo.save();

    // Create analysis job
    const analysisJob = await AnalysisJob.create({
      repository: repo._id,
      type: 'incremental_index',
      priority: 5,
      input: {
        branch: branchName,
        commitSha: after,
      },
      status: 'queued',
    });

    // Add to BullMQ queue
    const job = await repoIndexingQueue.add('index-repo', {
      analysisJobId: analysisJob._id.toString(),
      repositoryId: repo._id.toString(),
      repoFullName: repo.fullName,
      branch: branchName,
      commitSha: after,
      isIncremental: true,
    });

    analysisJob.bullJobId = job.id;
    await analysisJob.save();

    console.log(`📋 Queued incremental index job: ${job.id}`);
  }
}

/**
 * Handle repository events (created, deleted, archived, etc.)
 */
async function handleRepositoryEvent(payload, deliveryId) {
  const { action, repository } = payload;

  if (action === 'deleted') {
    // Mark repository as deleted/archived in our DB
    const repo = await Repository.findOne({ githubRepoId: repository.id });
    if (repo) {
      repo.isPrivate = true; // Mark as inaccessible
      repo.indexingStatus = 'failed';
      await repo.save();
      console.log(`🗑️ Repository deleted: ${repository.full_name}`);
    }
  } else if (action === 'archived') {
    const repo = await Repository.findOne({ githubRepoId: repository.id });
    if (repo) {
      repo.isPrivate = true;
      await repo.save();
      console.log(`📦 Repository archived: ${repository.full_name}`);
    }
  }
}

/**
 * Handle installation events (app installed/uninstalled)
 */
async function handleInstallationEvent(payload, deliveryId) {
  const { action, installation, repositories } = payload;

  if (action === 'deleted') {
    // App uninstalled - mark all repositories as inaccessible
    const repoIds = repositories.map(r => r.id);
    await Repository.updateMany(
      { githubRepoId: { $in: repoIds } },
      { $set: { isPrivate: true, indexingStatus: 'failed' } }
    );
    console.log(`🗑️ GitHub App uninstalled for ${repositories.length} repos`);
  }
}

/**
 * Get webhook status for a repository
 * @route GET /api/webhooks/github/:repoId/status
 */
export async function getWebhookStatus(req, res, next) {
  try {
    const user = req.user;
    const { repoId } = req.params;

    const repository = await Repository.findOne({ _id: repoId, owner: user._id });

    if (!repository) {
      return res.status(404).json({
        status: 'error',
        code: 'REPOSITORY_NOT_FOUND',
        message: 'Repository not found',
      });
    }

    // Check if webhook exists on GitHub (would need githubService)
    // For now, return basic status
    res.json({
      status: 'success',
      data: {
        repositoryId: repository._id,
        githubRepoId: repository.githubRepoId,
        fullName: repository.fullName,
        indexingStatus: repository.indexingStatus,
        lastIndexedAt: repository.lastIndexedAt,
      },
    });
  } catch (error) {
    next(error);
  }
}

export default {
  handleGitHubWebhook,
  getWebhookStatus,
};