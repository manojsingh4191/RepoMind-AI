import { Worker } from 'bullmq';
import { getRedisConnection } from '../config/redis.js';
import { AnalysisJob } from '../models/AnalysisJob.js';
import { Repository } from '../models/Repository.js';
import { User } from '../models/User.js';
import { codeAnalyzer } from '../services/codeAnalyzer.js';
import { env } from '../config/env.js';

const redisConnection = getRedisConnection();

/**
 * Repo Indexer Worker
 * Processes repository indexing jobs from the queue
 */
const repoIndexerWorker = new Worker('repo-indexing', async (job) => {
  const { analysisJobId, repositoryId, repoFullName, branch, commitSha, isIncremental } = job.data;

  console.log(`🔄 Processing repo indexing job: ${job.id} for ${repoFullName} ${isIncremental ? '(incremental)' : ''}`);

  // Update analysis job status
  const analysisJob = await AnalysisJob.findById(analysisJobId);
  if (!analysisJob) {
    throw new Error(`Analysis job not found: ${analysisJobId}`);
  }

  await analysisJob.markProcessing();
  await analysisJob.updateProgress('initializing', 1, 5);

  try {
    // Find repository
    const repository = await Repository.findById(repositoryId);
    if (!repository) {
      throw new Error(`Repository not found: ${repositoryId}`);
    }

    // Get repository owner for GitHub token
    const repoOwner = await User.findById(repository.owner).select('+githubAccessToken');
    if (!repoOwner?.githubAccessToken) {
      throw new Error('Repository owner has no GitHub access token');
    }

    // Build repo URL with token
    const repoUrl = `https://github.com/${repoFullName}.git`;
    const accessToken = repoOwner.githubAccessToken;

    // Update progress
    await analysisJob.updateProgress('analyzing', 2, 5);

    // Run analysis with embeddings
    const result = await codeAnalyzer.analyzeRepository({
      repoUrl,
      accessToken,
      branch: branch || repository.defaultBranch,
      repoPath: repositoryId,
      repoFullName,
      repositoryId,
    });

    // Update progress
    await analysisJob.updateProgress('saving', 4, 5);

    // Update repository with results
    if (isIncremental) {
      // For incremental, add to existing counts
      repository.totalFilesIndexed += result.filesAnalyzed;
      repository.totalChunksIndexed += result.chunksCreated;
    } else {
      // For full index, replace counts
      repository.totalFilesIndexed = result.filesAnalyzed;
      repository.totalChunksIndexed = result.chunksCreated;
    }

    repository.indexingStatus = 'completed';
    repository.lastIndexedAt = new Date();
    await repository.save();

    // Mark analysis job as completed
    await analysisJob.markCompleted({
      filesAnalyzed: result.filesAnalyzed,
      chunksCreated: result.chunksCreated,
      embeddingsGenerated: result.embeddingsGenerated,
    });

    await analysisJob.updateProgress('completed', 5, 5);

    console.log(`✅ Completed repo indexing: ${repoFullName} (${result.filesAnalyzed} files, ${result.chunksCreated} chunks, ${result.embeddingsGenerated} embeddings)`);

    return {
      success: true,
      filesAnalyzed: result.filesAnalyzed,
      chunksCreated: result.chunksCreated,
      embeddingsGenerated: result.embeddingsGenerated,
    };
  } catch (error) {
    console.error(`❌ Repo indexing failed for ${repoFullName}:`, error);

    // Update repository status
    await Repository.findByIdAndUpdate(repositoryId, {
      indexingStatus: 'failed',
    });

    // Mark analysis job as failed
    await analysisJob.markFailed(error);

    throw error;
  }
}, {
  connection: redisConnection,
  concurrency: 1, // Reduced concurrency due to AI API calls
  limiter: {
    max: 5,
    duration: 60000, // 5 jobs per minute (rate limit for AI)
  },
});

// Event handlers
repoIndexerWorker.on('completed', (job) => {
  console.log(`✅ Job completed: ${job.id}`);
});

repoIndexerWorker.on('failed', (job, err) => {
  console.error(`❌ Job failed: ${job?.id}`, err.message);
});

repoIndexerWorker.on('error', (err) => {
  console.error('❌ Worker error:', err);
});

repoIndexerWorker.on('stalled', (jobId) => {
  console.warn(`⚠️ Job stalled: ${jobId}`);
});

/**
 * Graceful shutdown
 */
export async function closeRepoIndexerWorker() {
  console.log('🔄 Shutting down repo indexer worker...');
  await repoIndexerWorker.close();
  console.log('✅ Repo indexer worker closed');
}

export { repoIndexerWorker };
export default repoIndexerWorker;