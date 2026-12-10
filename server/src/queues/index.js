import { Queue } from 'bullmq';
import { getRedisConnection } from '../config/redis.js';

const redisConnection = getRedisConnection();

/**
 * Default job options for all queues
 */
const defaultJobOptions = {
  attempts: 3,
  backoff: {
    type: 'exponential',
    delay: 1000,
  },
  removeOnComplete: {
    age: 24 * 60 * 60 * 1000, // Keep completed jobs for 24 hours
    count: 1000,
  },
  removeOnFail: {
    age: 7 * 24 * 60 * 60 * 1000, // Keep failed jobs for 7 days
    count: 5000,
  },
};

/**
 * Repository Indexing Queue
 * Handles codebase analysis and embedding generation jobs
 */
export const repoIndexingQueue = new Queue('repo-indexing', {
  connection: redisConnection,
  defaultJobOptions,
});

/**
 * PR Analysis Queue
 * Handles PR analysis and AI review jobs
 */
export const prAnalysisQueue = new Queue('pr-analysis', {
  connection: redisConnection,
  defaultJobOptions: {
    ...defaultJobOptions,
    priority: 10, // Higher priority for PR analysis
  },
});

/**
 * Get queue statistics
 * @returns {Promise<Object>} Queue stats
 */
export async function getQueueStats() {
  const [repoStats, prStats] = await Promise.all([
    repoIndexingQueue.getJobCounts(),
    prAnalysisQueue.getJobCounts(),
  ]);

  return {
    repoIndexing: repoStats,
    prAnalysis: prStats,
  };
}

/**
 * Close all queues gracefully
 * @returns {Promise<void>}
 */
export async function closeQueues() {
  const queues = [repoIndexingQueue, prAnalysisQueue];

  await Promise.all(
    queues.map(async (queue) => {
      await queue.close();
      console.log(`📋 Queue closed: ${queue.name}`);
    })
  );
}

export default { repoIndexingQueue, prAnalysisQueue, closeQueues, getQueueStats };