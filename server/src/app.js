import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import passport from 'passport';
import mongoose from 'mongoose';
import rateLimit from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import { getRedisConnection, createRedisClient } from './config/redis.js';
import { env, isSmtpConfigured } from './config/env.js';
import { verifySmtpConnection } from './controllers/contactController.js';

// Initialize passport config
import './config/passport.js';

// Import routes
import authRoutes from './routes/auth.js';
import repoRoutes from './routes/repoRoutes.js';
import webhookRoutes from './routes/webhookRoutes.js';
import contactRoutes from './routes/contactRoutes.js';

const app = express();
const redisConnection = getRedisConnection();

// Create dedicated Redis clients for rate limiting stores (one per limiter)
let rateLimitRedisClients = { api: null, auth: null };
let rateLimitStores = { api: null, auth: null };

// Initialize rate limiter Redis stores asynchronously
async function initRateLimitStores() {
  if (env.NODE_ENV === 'test') return;

  for (const key of ['api', 'auth']) {
    try {
      const client = createRedisClient();
      await client.connect();
      rateLimitRedisClients[key] = client;
      rateLimitStores[key] = new RedisStore({
        sendCommand: (...args) => client.sendCommand(args),
      });
      console.log(`[RateLimit] ${key} Redis store connected`);
    } catch (err) {
      console.warn(`[RateLimit] ${key} Redis store failed, using in-memory fallback:`, err.message);
      rateLimitRedisClients[key] = null;
      rateLimitStores[key] = null;
    }
  }
}

// Initialize stores (non-blocking, but we await for auth limiter which is used early)
initRateLimitStores().catch(err => {
  console.error('[RateLimit] Initialization error:', err.message);
});

// Trust proxy for accurate IP addresses behind load balancers
app.set('trust proxy', 1);

/**
 * Enhanced Security Headers with Helmet
 * Configures CSP, HSTS, X-Frame-Options, Referrer-Policy, etc.
 */
const cspDirectives = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", 'https://apis.google.com', 'https://www.googletagmanager.com'],
  styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
  imgSrc: ["'self'", 'data:', 'https:', 'blob:'],
  connectSrc: ["'self'", 'https://api.github.com', 'https://*.pinecone.io', 'https://generativelanguage.googleapis.com', 'wss:', 'ws:'],
  frameSrc: ["'none'"],
  objectSrc: ["'none'"],
  baseUri: ["'self'"],
  formAction: ["'self'"],
  frameAncestors: ["'none'"],
  upgradeInsecureRequests: env.NODE_ENV === 'production' ? [] : null,
};

app.use(helmet({
  // Content Security Policy
  contentSecurityPolicy: env.NODE_ENV === 'production' ? {
    directives: cspDirectives,
  } : false,

  // HTTP Strict Transport Security (HSTS) - only in production with HTTPS
  hsts: env.NODE_ENV === 'production' ? {
    maxAge: 31536000, // 1 year
    includeSubDomains: true,
    preload: true,
  } : false,

  // X-Frame-Options: DENY (prevents clickjacking)
  frameguard: { action: 'deny' },

  // X-Content-Type-Options: nosniff
  noSniff: true,

  // Referrer-Policy
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },

  // Cross-Origin Resource Policy
  crossOriginResourcePolicy: { policy: 'cross-origin' },

  // Cross-Origin Opener Policy
  crossOriginOpenerPolicy: { policy: 'same-origin' },

  // Cross-Origin Embedder Policy (relaxed for development)
  crossOriginEmbedderPolicy: env.NODE_ENV === 'production' ? { policy: 'require-corp' } : false,

  // X-Permitted-Cross-Domain-Policies
  permittedCrossDomainPolicies: { permittedPolicies: 'none' },

  // Hide X-Powered-By header
  hidePoweredBy: true,

  // DNS Prefetch Control
  dnsPrefetchControl: { allow: false },

  // Expect-CT (for HSTS preload)
  expectCt: env.NODE_ENV === 'production' ? { maxAge: 86400, enforce: true } : false,
}));

// CORS configuration - support multiple origins for cross-domain deployment
const allowedOrigins = [
  'https://repomind-ai-steel.vercel.app',
  'http://localhost:5173',
  env.CLIENT_URL.replace(/\/$/, ''), // trim trailing slash
].filter(Boolean); // remove empty strings

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, etc.)
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`CORS: Origin ${origin} not allowed`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  exposedHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset'],
  preflightContinue: false,
  optionsSuccessStatus: 204,
}));

// Rate limiting for API routes
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 200, // limit each IP to 200 requests per windowMs
  message: {
    status: 'error',
    code: 'RATE_LIMITED',
    message: 'Too many requests, please try again later.',
  },
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false,
  store: rateLimitStores.api,
  skip: (req) => {
    // Skip rate limiting for health checks
    return req.path === '/api/health';
  },
});

app.use('/api/', apiLimiter);

// Stricter rate limiting for auth routes
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // limit each IP to 20 requests per windowMs
  message: {
    status: 'error',
    code: 'RATE_LIMITED',
    message: 'Too many authentication attempts, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  store: rateLimitStores.auth,
});

app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/refresh', authLimiter);
app.use('/api/auth/verify-otp', authLimiter);
app.use('/api/auth/resend-otp', authLimiter);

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
app.use('/api', contactRoutes);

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

  // Rate limit errors
  if (err.name === 'RateLimitError') {
    return res.status(429).json({
      status: 'error',
      code: 'RATE_LIMITED',
      message: err.message,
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

// Verify SMTP connection on startup (non-blocking)
if (env.NODE_ENV !== 'test') {
  verifySmtpConnection().catch(err => {
    console.warn('[Contact] SMTP verification failed (non-fatal):', err.message);
  });
}

export default app;