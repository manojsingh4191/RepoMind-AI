import { z } from 'zod';
import dotenv from 'dotenv';

// Load environment variables from .env file
dotenv.config();

const envSchema = z.object({
  // Server Configuration
  PORT: z.coerce.number().int().positive().default(5000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CLIENT_URL: z.string().url().default('http://localhost:5173'),

  // Database
  MONGO_URI: z.string().min(1, 'MONGO_URI is required'),

  // Redis (BullMQ)
  REDIS_URL: z.string().url().default('redis://localhost:6379'),

  // Authentication
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),

  // AI Services
  GEMINI_API_KEY: z.string().min(1, 'GEMINI_API_KEY is required'),

  // GitHub OAuth & Webhooks — optional so the server can still boot without
  // them; /api/auth/github then redirects to /login?error=oauth_not_configured
  GITHUB_CLIENT_ID: z.string().default(''),
  GITHUB_CLIENT_SECRET: z.string().default(''),
  GITHUB_CALLBACK_URL: z.string().url().default('http://localhost:5000/api/auth/github/callback'),
  GITHUB_WEBHOOK_SECRET: z.string().min(1, 'GITHUB_WEBHOOK_SECRET is required'),

  // GitHub API fallback token (optional - raises rate limit from 60/hr to 5,000/hr)
  GITHUB_TOKEN: z.string().optional(),

  // SMTP / Email (for contact form) — optional, gracefully falls back to logging
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z.coerce.boolean().default(false), // true for 465, false for 587/2525
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  SMTP_FROM: z.string().email().default('noreply@repomind.ai'),
  CONTACT_EMAIL_TO: z.string().email().default('support@repomind.ai'),

  // Rate limiting for contact form
  CONTACT_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000), // 15 minutes
  CONTACT_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5), // 5 requests per window
});

// Parse and validate environment variables
const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment variables:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

// Helper to check if we're in development
export const isDev = env.NODE_ENV === 'development';

// Helper to check if we're in production
export const isProd = env.NODE_ENV === 'production';

// Helper to check if we're in test
export const isTest = env.NODE_ENV === 'test';

// Check if SMTP is configured
export const isSmtpConfigured = () =>
  Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);