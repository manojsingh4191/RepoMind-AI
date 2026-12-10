import app from './app.js';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { disconnectRedis } from './config/redis.js';
import { closeQueues } from './queues/index.js';

// Import workers (they start automatically when imported)
import './workers/repoIndexer.js';
import './workers/prAnalyzer.js';

import { closeRepoIndexerWorker } from './workers/repoIndexer.js';
import { closePRAnalyzerWorker } from './workers/prAnalyzer.js';

// Confirm GitHub fallback token is loaded (without printing the secret value)
console.log('GitHub fallback token configured:', Boolean(process.env.GITHUB_TOKEN));
console.log('[GitHubService] Token active:', Boolean(process.env.GITHUB_TOKEN), 'length:', process.env.GITHUB_TOKEN?.length || 0);

let server;

/**
 * Start the HTTP server
 */
function startServer() {
  server = app.listen(env.PORT, () => {
    console.log(`
╔══════════════════════════════════════════════════════════════╗
║                                                              ║
║   🚀 RepoMind AI API Server Started                          ║
║                                                              ║
║   Environment:  ${env.NODE_ENV.padEnd(43)}║
║   Port:         ${String(env.PORT).padEnd(43)}║
║   Health Check: http://localhost:${env.PORT}/api/health${' '.repeat(19)}║
║                                                              ║
╚══════════════════════════════════════════════════════════════╝
    `);
  });

  // Handle server errors
  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`❌ Port ${env.PORT} is already in use`);
    } else {
      console.error('❌ Server error:', error);
    }
    process.exit(1);
  });
}

/**
 * Graceful shutdown handler
 * @param {string} signal - The signal received
 */
async function gracefulShutdown(signal) {
  console.log(`\n📥 Received ${signal}. Starting graceful shutdown...`);

  // Stop accepting new connections
  server.close((err) => {
    if (err) {
      console.error('❌ Error during server close:', err);
    } else {
      console.log('✅ HTTP server closed');
    }
  });

  try {
    // Close BullMQ workers
    await closeRepoIndexerWorker();
    await closePRAnalyzerWorker();
    console.log('✅ Workers closed');

    // Close BullMQ queues
    await closeQueues();
    console.log('✅ Queues closed');

    // Disconnect Redis
    await disconnectRedis();
    console.log('✅ Redis disconnected');

    // Disconnect MongoDB
    await disconnectDB();
    console.log('✅ MongoDB disconnected');

    console.log('👋 Goodbye!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Error during graceful shutdown:', error);
    process.exit(1);
  }

  // Force close after 20 seconds
  setTimeout(() => {
    console.error('⚠️  Forced shutdown after timeout');
    process.exit(1);
  }, 20000).unref();
}

// Handle termination signals
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  console.error('💥 Uncaught Exception:', error);
  gracefulShutdown('UNCAUGHT_EXCEPTION');
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  console.error('💥 Unhandled Rejection at:', promise, 'reason:', reason);
  gracefulShutdown('UNHANDLED_REJECTION');
});

/**
 * Initialize application
 */
async function init() {
  try {
    // Connect to MongoDB
    await connectDB();

    // Start HTTP server
    startServer();
  } catch (error) {
    console.error('❌ Failed to initialize application:', error);
    process.exit(1);
  }
}

// Start the application
init();