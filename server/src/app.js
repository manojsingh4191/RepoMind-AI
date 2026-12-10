import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import passport from 'passport';
import mongoose from 'mongoose';
import { getRedisConnection } from './config/redis.js';

// Initialize passport config
import './config/passport.js';

// Import routes
import authRoutes from './routes/auth.js';
import repoRoutes from './routes/repoRoutes.js';
import webhookRoutes from './routes/webhookRoutes.js';

import { env } from './config/env.js';

const app = express();
const redisConnection = getRedisConnection();

// Trust proxy for accurate IP addresses behind load balancers
app.set('trust proxy', 1);

// Security headers
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: env.NODE_ENV === 'production' ? undefined : false,
}));

// CORS configuration
app.use(cors({
  origin: env.CLIENT_URL,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
}));

// Body parser with size limit
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Request logging
app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Cookie parser
app.use(cookieParser());

// Passport initialization
app.use(passport.initialize());

/**
 * Health check endpoint
 * @route GET /api/health
 * @returns {Object} Health status with dependency checks
 */
app.get('/api/health', (_req, res) => {
  const mongoStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  const redisStatus = redisConnection.status; // 'wait', 'connecting', 'ready', 'close', 'end'

  const isHealthy = mongoStatus === 'connected' && redisStatus === 'ready';

  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? 'ok' : 'degraded',
    service: 'RepoMind AI API',
    timestamp: new Date().toISOString(),
    environment: env.NODE_ENV,
    dependencies: {
      mongodb: mongoStatus,
      redis: redisStatus,
    },
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/repos', repoRoutes);
app.use('/api/webhooks', webhookRoutes);

// 404 handler for undefined routes
app.use((_req, _res, next) => {
  const error = new Error('Route not found');
  error.statusCode = 404;
  error.code = 'NOT_FOUND';
  next(error);
});

// Centralized error handling middleware
app.use((err, _req, res, _next) => {
  // Default error values
  const statusCode = err.statusCode || 500;
  const code = err.code || 'INTERNAL_SERVER_ERROR';
  const message = err.message || 'An unexpected error occurred';

  // Log error details in development
  if (env.NODE_ENV !== 'production') {
    console.error('💥 Error:', {
      message: err.message,
      stack: err.stack,
      statusCode,
      code,
    });
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    return res.status(400).json({
      status: 'error',
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      details: Object.values(err.errors).map(e => e.message),
    });
  }

  // Mongoose duplicate key error
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue)[0];
    return res.status(409).json({
      status: 'error',
      code: 'DUPLICATE_ERROR',
      message: `${field} already exists`,
    });
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    return res.status(401).json({
      status: 'error',
      code: 'INVALID_TOKEN',
      message: 'Invalid authentication token',
    });
  }

  if (err.name === 'TokenExpiredError') {
    return res.status(401).json({
      status: 'error',
      code: 'TOKEN_EXPIRED',
      message: 'Authentication token has expired',
    });
  }

  // Zod validation errors
  if (err.name === 'ZodError') {
    return res.status(400).json({
      status: 'error',
      code: 'VALIDATION_ERROR',
      message: 'Invalid request data',
      details: err.errors.map(e => `${e.path.join('.')}: ${e.message}`),
    });
  }

  // Generic error response
  res.status(statusCode).json({
    status: 'error',
    code,
    message: env.NODE_ENV === 'production' && statusCode === 500
      ? 'Internal server error'
      : message,
    ...(env.NODE_ENV !== 'production' && { stack: err.stack }),
  });
});

export default app;