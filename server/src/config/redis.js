import Redis from 'ioredis';
import { env } from './env.js';

let redisConnection = null;

/**
 * Create and configure Redis connection for BullMQ (singleton)
 * @returns {Redis}
 */
export function createRedisConnection() {
  if (redisConnection) {
    return redisConnection;
  }

  redisConnection = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null, // Required for BullMQ
    retryStrategy: (times) => {
      const delay = Math.min(times * 50, 2000);
      return delay;
    },
    enableReadyCheck: true,
    lazyConnect: false,
  });

  // Event listeners
  redisConnection.on('connect', () => {
    console.log('🔴 Redis connecting...');
  });

  redisConnection.on('ready', () => {
    console.log('🔴 Redis Ready');
  });

  redisConnection.on('error', (err) => {
    console.error('❌ Redis error:', err.message);
  });

  redisConnection.on('close', () => {
    console.log('🔴 Redis connection closed');
  });

  redisConnection.on('reconnecting', () => {
    console.log('🔴 Redis reconnecting...');
  });

  return redisConnection;
}

/**
 * Create a new Redis client instance (for rate limiter stores, etc.)
 * Unlike createRedisConnection(), this creates a fresh client each call.
 * @returns {Redis}
 */
export function createRedisClient() {
  return new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => {
      const delay = Math.min(times * 100, 3000);
      return delay;
    },
    enableReadyCheck: true,
    lazyConnect: true,
  });
}

/**
 * Get the singleton Redis connection instance
 * @returns {Redis}
 */
export function getRedisConnection() {
  if (!redisConnection) {
    return createRedisConnection();
  }
  return redisConnection;
}

/**
 * Disconnect Redis gracefully
 * @returns {Promise<void>}
 */
export async function disconnectRedis() {
  if (redisConnection) {
    await redisConnection.quit();
    redisConnection = null;
    console.log('🔴 Redis Disconnected');
  }
}

// Initialize connection on module load
createRedisConnection();

export { redisConnection };
export default { createRedisConnection, getRedisConnection, createRedisClient, disconnectRedis };