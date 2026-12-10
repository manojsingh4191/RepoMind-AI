import { Worker } from 'bullmq';
import { getRedisConnection } from '../config/redis.js';
import { AnalysisJob } from '../models/AnalysisJob.js';
import { PullRequest } from '../models/PullRequest.js';
import { Repository } from '../models/Repository.js';
import { User } from '../models/User.js';
import { codeAnalyzer } from '../services/codeAnalyzer.js';
import { env } from '../config/env.js';

const redisConnection = getRedisConnection();

/**
 * PR Analyzer Worker
 * Processes PR analysis jobs from the queue
 */
const prAnalyzerWorker = new Worker('pr-analysis', async (job) => {
  const {
    analysisJobId,
    repositoryId,
    pullRequestId,
    baseSha,
    headSha,
    prNumber,
    repoFullName,
    repoDefaultBranch,
    isPrivate,
    postReviewToGitHub = false,
  } = job.data;

  console.log(`🔄 Processing PR analysis job: ${job.id} for PR #${prNumber} (${repoFullName})`);

  // Update analysis job status
  const analysisJob = await AnalysisJob.findById(analysisJobId);
  if (!analysisJob) {
    throw new Error(`Analysis job not found: ${analysisJobId}`);
  }

  await analysisJob.markProcessing();
  await analysisJob.updateProgress('initializing', 1, 6);

  try {
    // Find repository
    const repository = await Repository.findById(repositoryId);
    if (!repository) {
      throw new Error(`Repository not found: ${repositoryId}`);
    }

    // Find PR
    const pr = await PullRequest.findById(pullRequestId);
    if (!pr) {
      throw new Error(`PR not found: ${pullRequestId}`);
    }

    // Get repository owner for GitHub token
    const repoOwner = await User.findById(repository.owner).select('+githubAccessToken');
    if (!repoOwner?.githubAccessToken) {
      throw new Error('Repository owner has no GitHub access token');
    }

    // Update PR status
    pr.aiReviewStatus = 'analyzing';
    await pr.save();

    // Update progress
    await analysisJob.updateProgress('analyzing', 2, 6);

    // Run PR analysis with AI review
    const result = await codeAnalyzer.analyzePR({
      repoUrl: `https://github.com/${repoFullName}.git`,
      accessToken: repoOwner.githubAccessToken,
      baseSha,
      headSha,
      repoPath: repositoryId,
      repoFullName,
      prNumber,
      repositoryId,
      prTitle: pr.title,
      prDescription: pr.description,
      baseBranch: pr.baseBranch,
      headBranch: pr.headBranch,
      postToGitHub: postReviewToGitHub,
    });

    // Update progress
    await analysisJob.updateProgress('reviewing', 4, 6);

    // Update PR with AI review
    pr.aiReviewStatus = 'completed';
    pr.aiReviewSummary = result.review?.summary || 'Review completed';
    pr.aiReviewDetails = result.review;
    pr.lastAnalyzedAt = new Date();
    await pr.save();

    // Update repository
    repository.lastIndexedAt = new Date();
    await repository.save();

    // Mark analysis job as completed
    await analysisJob.markCompleted({
      filesAnalyzed: result.filesAnalyzed,
      chunksCreated: result.chunksCreated,
      embeddingsGenerated: result.embeddingsGenerated,
      issuesFound: result.review?.issues?.length || 0,
      reviewSummary: result.review?.summary,
      reviewDetails: result.review,
    });

    await analysisJob.updateProgress('completed', 6, 6);

    console.log(`✅ Completed PR analysis: #${prNumber} (${repoFullName}) - ${result.review?.issues?.length || 0} issues found`);

    return {
      success: true,
      filesAnalyzed: result.filesAnalyzed,
      chunksCreated: result.chunksCreated,
      embeddingsGenerated: result.embeddingsGenerated,
      reviewSummary: result.review?.summary,
      issuesFound: result.review?.issues?.length || 0,
      rating: result.review?.rating,
    };
  } catch (error) {
    console.error(`❌ PR analysis failed for PR #${prNumber}:`, error);

    // Update PR status
    await PullRequest.findByIdAndUpdate(pullRequestId, {
      aiReviewStatus: 'failed',
    });

    // Mark analysis job as failed
    await analysisJob.markFailed(error);

    throw error;
  }
}, {
  connection: redisConnection,
  concurrency: 2, // Reduced concurrency due to AI API calls
  limiter: {
    max: 10,
    duration: 60000, // 10 jobs per minute (rate limit for AI)
  },
});

// Event handlers
prAnalyzerWorker.on('completed', (job) => {
  console.log(`✅ PR analysis job completed: ${job.id}`);
});

prAnalyzerWorker.on('failed', (job, err) => {
  console.error(`❌ PR analysis job failed: ${job?.id}`, err.message);
});

prAnalyzerWorker.on('error', (err) => {
  console.error('❌ PR analyzer worker error:', err);
});

prAnalyzerWorker.on('stalled', (jobId) => {
  console.warn(`⚠️ PR analysis job stalled: ${jobId}`);
});

/**
 * Graceful shutdown
 */
export async function closePRAnalyzerWorker() {
  console.log('🔄 Shutting down PR analyzer worker...');
  await prAnalyzerWorker.close();
  console.log('✅ PR analyzer worker closed');
}

export { prAnalyzerWorker };
export default prAnalyzerWorker;