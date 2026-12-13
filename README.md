# RepoMind AI

> **AI-Powered Codebase Intelligence & Automated PR Reviewer**

An intelligent platform that leverages Google's Gemini AI to analyze codebases, provide contextual insights, and automate pull request reviews — helping development teams ship higher-quality code faster.

---

## 🏗 Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              RepoMind AI Monorepo                           │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌──────────────┐         ┌──────────────┐         ┌──────────────┐         │
│  │   Client     │         │   Server     │         │   Redis      │         │
│  │  (React +    │◄───────►│  (Express +  │◄───────►│  (BullMQ)    │         │
│  │   Vite)      │  REST   │   Node.js)   │  Queue  │  7-alpine    │         │
│  └──────────────┘         └──────────────┘         └──────────────┘         │
│        │                           │                        │               │
│        │                           ▼                        │               │
│        │                 ┌──────────────┐                   │               │
│        │                 │  MongoDB     │                   │               │
│        └────────────────►│  (Atlas/     │                   │               │
│           WebSocket      │   Local)     │                   │               │
│                          └──────────────┘                   │               │
│                                 │                           │               │
│                                 ▼                           │               │
│                          ┌──────────────┐                   │               │
│                          │  Gemini AI   │                   │               │
│                          │  (LLM API)   │                   │               │
│                          └──────────────┘                   │               │
│                                                             │               │
└───────────────────────────────────────────────────────────┘                 │
```

### Technology Stack

| Layer | Technology | Purpose |
|-------|------------|---------|
| **Frontend** | React 18 + Vite + TypeScript | Modern SPA with fast HMR |
| **Backend** | Express.js + TypeScript | REST API + WebSocket server |
| **Database** | MongoDB (Mongoose ODM) | Persistent storage for repos, PRs, reviews |
| **Queue** | Redis 7 + BullMQ | Background job processing (analysis, reviews) |
| **AI/ML** | Google Gemini API | Code understanding, review generation |
| **Container** | Docker + Docker Compose | Local dev & production parity |
| **Auth** | JWT + OAuth (GitHub/GitLab) | Secure authentication & authorization |

---

## 🚀 Quick Start

### Prerequisites
- Docker & Docker Compose v2+
- Node.js 20+ (for local development)
- Google Gemini API key

### Local Development with Docker

```bash
# Start Redis (required for BullMQ background jobs)
docker-compose up -d redis

# Verify Redis is healthy
docker-compose exec redis redis-cli ping
# Expected: PONG
```

### Environment Setup

```bash
# Copy example env (to be created in Phase 1)
cp server/.env.example server/.env
# Add your GEMINI_API_KEY, MONGODB_URI, JWT_SECRET, etc.
```

---

## 📁 Project Structure

```
repomind-ai/
├── client/                 # React + Vite frontend (Phase 2+)
│   └── .gitkeep
├── server/                 # Express + TypeScript backend (Phase 1+)
│   └── .gitkeep
├── docker-compose.yml      # Redis + infrastructure
├── .gitignore              # Root ignore rules
└── README.md               # This file
```

---

## 🔧 Development Phases

| Phase | Focus | Status |
|-------|-------|--------|
| **0** | Monorepo Structure & Docker Infrastructure | ✅ Complete |
| **1** | Backend Foundation (Express, MongoDB, Auth, Gemini) | 🔄 Next |
| **2** | Frontend Foundation (React, Vite, Routing, State) | ⏳ Planned |
| **3** | Git Integration & Webhook Handling | ⏳ Planned |
| **4** | Code Analysis Engine (AST, Embeddings) | ⏳ Planned |
| **5** | Automated PR Review Pipeline | ⏳ Planned |
| **6** | Real-time UI & Dashboard | ⏳ Planned |
| **7** | Testing, CI/CD, Observability | ⏳ Planned |

---

## 🛡 Security Hardening & Fixes (Dec 2026)

This section documents all security improvements implemented following a comprehensive security audit.

### 🔴 Critical Fixes (P0) — Latest Audit (Dec 2026)

| # | Fix | Files Modified | Details |
|---|-----|----------------|---------|
| **1** | **AI Retry with Exponential Backoff** | `server/src/services/aiReviewService.js` | Added `withRetry()` utility with short exponential backoff (base 1s, max 30s, 3 retries) + jitter for transient Gemini errors (503, 429, 502, 504, quota exceeded, rate limit, overloaded). Applied to all AI methods: `generatePRReview`, `askCodebaseQuestion`/`answerCodebaseQuestion`, `fixCode`, `generateArchitectureAudit`. Prompt-injection sanitization (`sanitizeInput`, `sanitizeCodeInput`) remains intact. |
| **2** | **GitHub OAuth `state` Validation on Login Flow** | `server/src/controllers/authController.js` | CSRF protection via `state` parameter now validated on **both** standard GitHub OAuth login callback (`githubCallback`) **and** account linking callback. Generates cryptographically random CSRF token (32 bytes), stores in httpOnly cookie (`oauth_state`, 10-min TTL), validates on return. Fails fast with `invalid_state` redirect on mismatch. |
| **3** | **Dedicated `REFRESH_TOKEN_SECRET`** | `server/src/config/env.js`, `server/src/utils/jwt.js`, `server/src/controllers/authController.js` | Added `REFRESH_TOKEN_SECRET` env var (min 32 chars) — **separate from `JWT_SECRET`**. Production startup validates: not a placeholder, sufficient entropy (≥8 unique chars), and **differs from `JWT_SECRET`**. `jwt.js` uses dedicated secret for signing/verifying refresh tokens only. |
| **4** | **Hash Refresh Tokens and Email OTPs** | `server/src/models/User.js`, `server/src/controllers/authController.js` | **Refresh tokens**: bcrypt hash (12 rounds) before storage; verified via constant-time comparison (`verifyRefreshToken`). **Email OTPs**: bcrypt hash (10 rounds) before storage in `register`, `resendOtp`; verified via `verifyEmailOtp` in `verifyOtp`. Plaintext OTPs never touch MongoDB. |
| **5** | **Safer Git Clone Handling** | `server/src/services/codeAnalyzer.js` | Eliminated raw GitHub token embedding in clone URLs (`https://token@github.com/...`). Now uses **git credential helper** (`credential.helper` with ephemeral inline script) to supply `x-access-token`/`password` via stdin only when git requests auth. No token in process args, `.git/config`, shell history, or logs. Works for both public and private repos. |
| **6** | **Documentation & Env Var Log** | `README.md` | This table + updated environment variable reference with all P0 fixes and required `.env` values. |

### 🟡 Medium Fixes (P1) — Latest Audit (Dec 2026)

| # | Fix | Files Modified | Details |
|---|-----|----------------|---------|
| **7** | **Refresh Token Invalidation on Password Change** | `server/src/controllers/authController.js` | `changePassword` now clears `refreshToken` and clears cookie. |
| **8** | **Redis-Backed Rate Limiting + OTP Route Protection** | `server/src/app.js`, `server/src/controllers/contactController.js`, `server/src/config/redis.js` | Replaced in-memory `Map` with Redis-backed `rate-limit-redis` store (with safe in-memory fallback). Applied to global API (200 req/15min), auth routes (20 req/15min on `/login`, `/register`, `/refresh`), **and OTP endpoints** (`/verify-otp`, `/resend-otp`). Contact form also uses Redis-backed limiter with fallback. |
| **9** | **Webhook Secret Enforcement** | `server/src/config/env.js` | Production startup fails if `GITHUB_WEBHOOK_SECRET` is placeholder. |
| **10** | **Safer Cookie `sameSite` Settings** | `server/src/controllers/authController.js` | `sameSite: 'strict'` for same-site flows (email/password login, OTP verification, token refresh, logout, password change, account deletion). `sameSite: 'lax'` retained only where required for cross-site OAuth redirects (GitHub OAuth callback, `oauth_state` CSRF cookie). |
| **11** | **Mask PII in Contact Fallback Logs** | `server/src/controllers/contactController.js` | When SMTP is not configured, contact form logs mask email (`us***@domain.com`), name (`J***`), company (`provided`/`not provided`), and message (SHA256 hash prefix). No raw PII in logs. |

### 🔵 Polish & Hardening (P2) — Dec 2026

| # | Fix | Files Modified | Details |
|---|-----|----------------|---------|
| **12** | **Git Credential Helper Hardening** | `server/src/services/codeAnalyzer.js` | Fixed clone flow to configure credential helper **before** clone operation (not after). Uses `git.clone()` on configured instance instead of `simpleGit().clone()`. Proper escaping of tokens in helper script. Disables credential caching. No tokens in URLs, process args, or `.git/config`. |
| **13** | **AI Retry Logic Consolidation** | `server/src/services/aiReviewService.js` | Centralized `withRetry()` with shared defaults: `defaultIsRetryable()` detects Gemini error codes (`RESOURCE_EXHAUSTED`, `UNAVAILABLE`, `DEADLINE_EXCEEDED`, `INTERNAL`) + HTTP 429/502/503/504 + message patterns. `defaultOnRetry()` provides structured logging with status/code. All 4 AI methods (`generatePRReview`, `askCodebaseQuestion`, `fixCode`, `generateArchitectureAudit`) now use single-line config `{ operationName: '...' }`. Prompt-injection guards (`sanitizeInput`, `sanitizeCodeInput`) unchanged. |
| **14** | **Rate Limit & Contact Log Verification** | `server/src/app.js`, `server/src/controllers/contactController.js` | Verified defense-in-depth: global API (200/15min), auth (20/15min incl. OTP endpoints), contact form (dedicated Redis-backed limiter). Confirmed PII masking in fallback logs: email (`us***@domain.com`), name (`J***`), company (`provided`/`not provided`), message (SHA256 hash prefix). |

### ✅ Already Protected (No Changes Needed)

- **Password hashing**: bcrypt 12 rounds (`server/src/utils/password.js`)
- **JWT structure**: 15m access / 7d refresh with issuer/audience validation
- **Auth middleware**: `protect` on all `/api/repos/*` routes
- **Ownership checks**: `Repository.findOne({ _id, owner: user._id })` on all repo endpoints
- **Webhook verification**: HMAC-SHA256 with `timingSafeEqual`
- **CORS**: Restricted to `CLIENT_URL`, credentials allowed
- **Helmet headers**: CSP, HSTS, X-Frame-Options, Referrer-Policy
- **Body limits**: 10MB JSON/urlencoded
- **Webhook signature**: HMAC-SHA256 with `timingSafeEqual`
- **Password strength**: 8+ chars, uppercase, lowercase, number, special char
- **No eval/Function/innerHTML**: Client uses no dangerous patterns
- **No NoSQL injection**: Mongoose parameterized queries
- **No path traversal**: No user input in `path.join/resolve`

### 🔧 Configuration Changes — Required Environment Variables

| Variable | Required | Default | Notes |
|----------|----------|---------|-------|
| `REFRESH_TOKEN_SECRET` | **Yes** (prod) | — | Min 32 chars, **must differ from `JWT_SECRET`**, high entropy |
| `JWT_SECRET` | **Yes** | — | Min 32 chars, not a placeholder |
| `GITHUB_WEBHOOK_SECRET` | **Yes** (prod) | — | Not a placeholder |
| `GEMINI_API_KEY` | **Yes** | — | Valid Google AI key |
| `GITHUB_TOKEN` | Optional | — | Increases rate limit to 5k/hr |
| `SMTP_*` | Optional | — | Enables contact form emails |
| `MONGO_URI` | **Yes** | — | MongoDB connection string (use TLS/SSL in prod) |
| `REDIS_URL` | **Yes** | `redis://localhost:6379` | Use `rediss://` for TLS in prod |
| `CLIENT_URL` | **Yes** (prod) | `http://localhost:5173` | Frontend origin for CORS/callbacks |
| `GITHUB_CLIENT_ID` | Optional | — | GitHub OAuth app client ID |
| `GITHUB_CLIENT_SECRET` | Optional | — | GitHub OAuth app client secret |
| `GITHUB_CALLBACK_URL` | Optional | `http://localhost:5000/api/auth/github/callback` | OAuth callback URL |

### 📋 Deployment Checklist

- [ ] Generate strong `JWT_SECRET` (64+ random chars, e.g., `openssl rand -base64 48`)
- [ ] Generate strong `REFRESH_TOKEN_SECRET` (64+ random chars, **different from JWT_SECRET**)
- [ ] Set `GITHUB_WEBHOOK_SECRET` to secure random string (e.g., `openssl rand -hex 32`)
- [ ] Configure `SMTP_*` for contact form emails
- [ ] Set `NODE_ENV=production`
- [ ] Set `CLIENT_URL` to production frontend URL
- [ ] Verify `MONGO_URI` uses TLS/SSL (`mongodb+srv://` or `mongodb://` with `tls=true`)
- [ ] Verify `REDIS_URL` uses TLS (`rediss://`)
- [ ] Run `npm run build` in `client/` — zero errors
- [ ] Run `node --check` on all server entry points — zero errors

---

## 📝 Summary of Changed Files (P0 + P1 Fixes - Dec 2026)

| File | Changes |
|------|---------|
| `server/src/services/aiReviewService.js` | P0: `withRetry()` utility; P2: Consolidated retry logic with `defaultIsRetryable()` (Gemini error codes + HTTP statuses + message patterns), `defaultOnRetry()` (structured logging). All 4 AI methods use single-line `{ operationName }` config. |
| `server/src/controllers/authController.js` | P0: `githubOAuthStart`/`githubCallback` CSRF, OTP hashing; P1: `sameSite: 'strict'` for same-site auth flows, `lax` for OAuth redirects |
| `server/src/config/env.js` | Added `REFRESH_TOKEN_SECRET` schema (min 32 chars); production validation ensures non-placeholder, high entropy, differs from `JWT_SECRET` |
| `server/src/utils/jwt.js` | Uses dedicated `REFRESH_TOKEN_SECRET` for refresh token signing/verification (separate from `JWT_SECRET` for access tokens) |
| `server/src/models/User.js` | Added `EMAIL_OTP_HASH_ROUNDS = 10`; methods `hashEmailOtp()` and `verifyEmailOtp()` using bcrypt |
| `server/src/services/codeAnalyzer.js` | P0: `configureGitCredentials()` + clean URL clone; P2: Credential helper configured **before** clone, uses `git.clone()` on configured instance, proper escaping, caching disabled |
| `server/src/app.js` | Redis-backed `rate-limit-redis` store for global API (200 req/15min) and auth routes (20 req/15min) incl. OTP endpoints; safe in-memory fallback |
| `server/src/controllers/contactController.js` | Redis-backed contact form rate limiter with in-memory fallback; PII masking in fallback logs (email, name, message hash) |
| `server/src/config/redis.js` | Exported `createRedisClient()` for rate limiter store initialization |

---

## 🔄 Verification Commands

```bash
# Server syntax check (run from server/ directory)
node --check src/index.js
node --check src/services/aiReviewService.js
node --check src/controllers/authController.js
node --check src/config/env.js
node --check src/utils/jwt.js
node --check src/models/User.js
node --check src/services/codeAnalyzer.js

# Client build (run from client/ directory)
npm run build

# Expected: zero errors in both
```

## 📄 License

MIT License — feel free to use and modify for your own projects.

---

*Built with ❤️ for developers who want AI-powered code intelligence at their fingertips.*