import { env, isSmtpConfigured } from '../config/env.js';
import nodemailer from 'nodemailer';
import crypto from 'crypto';
import { createRedisClient } from '../config/redis.js';

/**
 * Redis-backed rate limiter with in-memory fallback for contact form
 */
class ContactRateLimiter {
  constructor() {
    this.windowMs = env.CONTACT_RATE_LIMIT_WINDOW_MS;
    this.maxRequests = env.CONTACT_RATE_LIMIT_MAX;
    this.redisClient = null;
    this.memoryStore = new Map();
    this.useRedis = false;

    // Initialize Redis connection (non-blocking)
    if (env.NODE_ENV !== 'test') {
      this.initRedis();
    }
  }

  async initRedis() {
    try {
      this.redisClient = createRedisClient();
      await this.redisClient.connect();
      this.useRedis = true;
      console.log('[ContactRateLimit] Redis store connected');
    } catch (err) {
      console.warn('[ContactRateLimit] Redis unavailable, using in-memory fallback:', err.message);
      this.useRedis = false;
    }
  }

  async checkRateLimit(ip) {
    const now = Date.now();
    const windowStart = now - this.windowMs;
    const key = `ratelimit:contact:${ip}`;

    if (this.useRedis && this.redisClient) {
      try {
        // Use sorted set with timestamps as scores
        const multi = this.redisClient.multi();
        multi.zRemRangeByScore(key, 0, windowStart);
        multi.zCard(key);
        multi.zAdd(key, { score: now, value: `${now}:${Math.random()}` });
        multi.expire(key, Math.ceil(this.windowMs / 1000) + 1);
        const results = await multi.exec();

        const currentCount = results[1] || 0;
        if (currentCount >= this.maxRequests) {
          // Get oldest entry to calculate retryAfter
          const oldest = await this.redisClient.zRange(key, 0, 0, { withScores: true });
          const oldestTimestamp = oldest.length > 0 ? parseInt(oldest[0].value.split(':')[0]) : now;
          const retryAfter = Math.ceil((oldestTimestamp + this.windowMs - now) / 1000);
          return { allowed: false, retryAfter: Math.max(1, retryAfter) };
        }
        return { allowed: true };
      } catch (err) {
        console.warn('[ContactRateLimit] Redis error, falling back to memory:', err.message);
        this.useRedis = false;
      }
    }

    // In-memory fallback
    const userRequests = this.memoryStore.get(ip) || [];
    const recentRequests = userRequests.filter(timestamp => now - timestamp < this.windowMs);

    if (recentRequests.length >= this.maxRequests) {
      const oldestRequest = recentRequests[0];
      const retryAfter = Math.ceil((oldestRequest + this.windowMs - now) / 1000);
      return { allowed: false, retryAfter };
    }

    recentRequests.push(now);
    this.memoryStore.set(ip, recentRequests);

    // Cleanup old entries periodically
    if (this.memoryStore.size > 1000) {
      for (const [k, timestamps] of this.memoryStore.entries()) {
        const recent = timestamps.filter(t => now - t < this.windowMs);
        if (recent.length === 0) this.memoryStore.delete(k);
        else this.memoryStore.set(k, recent);
      }
    }

    return { allowed: true };
  }
}

// Singleton instance
const contactRateLimiter = new ContactRateLimiter();

/**
 * Check rate limit for contact form
 * @param {string} ip - Client IP address
 * @returns {Promise<{allowed: boolean, retryAfter?: number}>}
 */
async function checkRateLimit(ip) {
  return contactRateLimiter.checkRateLimit(ip);
}

/**
 * Create nodemailer transporter
 * Only created when SMTP is configured
 */
function createTransporter() {
  if (!isSmtpConfigured()) {
    return null;
  }

  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    },
    // Connection pool for better performance
    pool: true,
    maxConnections: 5,
    maxMessages: 100,
    rateDelta: 1000,
    rateLimit: 10,
  });
}

/**
 * Verify SMTP connection on startup (optional)
 */
export async function verifySmtpConnection() {
  const transporter = createTransporter();
  if (!transporter) {
    console.log('[Contact] SMTP not configured — contact form will log submissions instead of sending emails');
    return false;
  }

  try {
    await transporter.verify();
    console.log('[Contact] SMTP connection verified successfully');
    return true;
  } catch (error) {
    console.error('[Contact] SMTP verification failed:', error.message);
    return false;
  }
}

/**
 * Send contact form email
 */
async function sendContactEmail({ name, email, company, subject, message }) {
  const transporter = createTransporter();

  if (!transporter) {
    // Graceful fallback: log the submission instead of sending
    // Mask PII: email (keep domain), message (hash only)
    const maskedEmail = email ? email.replace(/(.{2}).+(@.+)/, '$1***$2') : 'unknown';
    const messageHash = message ? crypto.createHash('sha256').update(message).digest('hex').slice(0, 16) : 'empty';
    console.log('[Contact Form Submission]', {
      timestamp: new Date().toISOString(),
      name: name ? `${name[0]}***` : 'unknown',
      email: maskedEmail,
      company: company ? 'provided' : '(not provided)',
      subject,
      messageHash,
    });
    return { success: true, logged: true };
  }

  const subjectMap = {
    general: 'General Inquiry',
    feedback: 'Feedback & Suggestions',
    technical: 'Technical Support',
    security: 'Security Report',
    other: 'Other',
  };

  const subjectLabel = subjectMap[subject] || 'General Inquiry';
  const emailSubject = `[RepoMind AI] ${subjectLabel} — ${name}`;

  const emailText = `
Name: ${name}
Email: ${email}
${company ? `Company: ${company}` : ''}
Subject: ${subjectLabel}

${message}
  `.trim();

  const emailHtml = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { background: #0d1117; color: #e6edf3; padding: 20px; border-radius: 8px 8px 0 0; }
    .content { background: #f6f8fa; padding: 20px; border: 1px solid #d0d7de; border-top: none; border-radius: 0 0 8px 8px; }
    .field { margin-bottom: 16px; }
    .label { font-weight: 600; color: #57606a; font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px; }
    .value { color: #24292f; }
    .message { white-space: pre-wrap; background: #fff; padding: 16px; border: 1px solid #d0d7de; border-radius: 6px; }
    .footer { margin-top: 20px; padding-top: 16px; border-top: 1px solid #d0d7de; font-size: 12px; color: #656d76; }
  </style>
</head>
<body>
  <div class="header">
    <h2 style="margin: 0;">📧 New Contact Form Submission</h2>
  </div>
  <div class="content">
    <div class="field">
      <div class="label">Name</div>
      <div class="value">${escapeHtml(name)}</div>
    </div>
    <div class="field">
      <div class="label">Email</div>
      <div class="value"><a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></div>
    </div>
    ${company ? `
    <div class="field">
      <div class="label">Company</div>
      <div class="value">${escapeHtml(company)}</div>
    </div>
    ` : ''}
    <div class="field">
      <div class="label">Subject</div>
      <div class="value">${escapeHtml(subjectLabel)}</div>
    </div>
    <div class="field">
      <div class="label">Message</div>
      <div class="message">${escapeHtml(message)}</div>
    </div>
    <div class="footer">
      Sent from RepoMind AI contact form at ${new Date().toISOString()}
    </div>
  </div>
</body>
</html>
  `.trim();

  await transporter.sendMail({
    from: env.SMTP_FROM,
    to: env.CONTACT_EMAIL_TO,
    replyTo: email,
    subject: emailSubject,
    text: emailText,
    html: emailHtml,
  });

  return { success: true, sent: true };
}

function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Contact form handler
 * POST /api/contact
 */
export async function handleContact(req, res) {
  // Rate limiting
  const ip = req.ip || req.connection?.remoteAddress || 'unknown';
  const rateLimit = await checkRateLimit(ip);

  if (!rateLimit.allowed) {
    return res.status(429).json({
      status: 'error',
      code: 'RATE_LIMITED',
      message: `Too many requests. Please try again in ${rateLimit.retryAfter} seconds.`,
      retryAfter: rateLimit.retryAfter,
    });
  }

  // Validate request body
  const { name, email, company, subject, message, honeypot } = req.body;

  // Honeypot spam protection - if filled, it's likely a bot
  if (honeypot && honeypot.trim().length > 0) {
    // Pretend success to not reveal the honeypot
    return res.json({ status: 'success', message: 'Message sent successfully' });
  }

  // Validation
  const errors = {};

  if (!name || !name.trim()) {
    errors.name = 'Name is required';
  } else if (name.trim().length > 100) {
    errors.name = 'Name cannot exceed 100 characters';
  }

  if (!email || !email.trim()) {
    errors.email = 'Email is required';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    errors.email = 'Invalid email address';
  }

  if (company && company.trim().length > 100) {
    errors.company = 'Company cannot exceed 100 characters';
  }

  const validSubjects = ['general', 'feedback', 'technical', 'security', 'other'];
  if (!subject || !validSubjects.includes(subject)) {
    errors.subject = 'Valid subject is required';
  }

  if (!message || !message.trim()) {
    errors.message = 'Message is required';
  } else if (message.trim().length < 20) {
    errors.message = 'Message must be at least 20 characters';
  } else if (message.trim().length > 5000) {
    errors.message = 'Message cannot exceed 5000 characters';
  }

  if (Object.keys(errors).length > 0) {
    return res.status(400).json({
      status: 'error',
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      errors,
    });
  }

  try {
    const result = await sendContactEmail({
      name: name.trim(),
      email: email.trim(),
      company: company?.trim() || '',
      subject,
      message: message.trim(),
    });

    if (result.logged) {
      console.log('[Contact] Form submission logged (SMTP not configured)');
    }

    res.json({
      status: 'success',
      message: 'Message sent successfully',
    });
  } catch (error) {
    console.error('[Contact] Failed to send email:', error);
    res.status(500).json({
      status: 'error',
      code: 'EMAIL_SEND_FAILED',
      message: 'Failed to send message. Please try again later or email us directly.',
    });
  }
}