# RepoMind AI

> **AI-Powered Codebase Intelligence & Automated PR Reviewer**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-green)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![Express](https://img.shields.io/badge/Express.js-4.x-black?logo=express&logoColor=white)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white)](https://www.mongodb.com/atlas)
[![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)](https://redis.io/)
[![Vercel](https://img.shields.io/badge/Deployed%20on-Vercel-000?logo=vercel&logoColor=white)](https://vercel.com/)
[![Render](https://img.shields.io/badge/Deployed%20on-Render-46E3B7?logo=render&logoColor=white)](https://render.com/)

An intelligent platform that leverages **Google's Gemini AI** to analyze codebases, provide contextual insights, and automate pull request reviews — helping development teams ship higher-quality code faster.

---

## 🌐 Live Deployment

| Environment | URL | Platform |
|-------------|-----|----------|
| **Frontend** | <https://repomind-ai-steel.vercel.app> | Vercel |
| **Backend API** | <https://repomind-ai-o8d2.onrender.com> | Render |
| **Health Check** | <https://repomind-ai-o8d2.onrender.com/api/health> | Render |

---

## ✨ Key Features

| Category | Features |
|----------|----------|
| **Authentication** | Email/Password with OTP verification, GitHub OAuth 2.0, Account linking/unlinking, JWT access (15min) + refresh (7d) tokens |
| **Repository Management** | Connect/disconnect GitHub repos, async indexing via BullMQ, real-time status polling |
| **Code Analysis** | Tree-sitter AST parsing (13 languages), semantic chunking, vector embeddings (Gemini embedding-001, 768-dim), Pinecone vector DB |
| **AI-Powered Intelligence** | Architecture audits, PR reviews with line-level comments, codebase Q&A with citations, code fix generation |
| **Interactive Explorer** | File tree navigation, syntax-highlighted code view, semantic search across indexed repos |
| **Security** | bcrypt password hashing, hashed refresh tokens & OTPs, CSRF-protected OAuth, rate limiting (Redis-backed), Helmet CSP, PII-masked logs |
| **Background Jobs** | Redis + BullMQ workers for repo indexing & PR analysis |

---

## 🏗 System Architecture

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│                                    RepoMind AI Architecture                               │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│                                                                                          │
│   ┌─────────────┐         HTTPS/REST          ┌─────────────┐                            │
│   │   Client    │ ◄─────────────────────────► │   Server    │                            │
│   │  (Vercel)   │    API Calls + Cookies      │  (Render)   │                            │
│   │ React + Vite│                             │ Express.js  │                            │
│   └──────┬──────┘                             └──────┬──────┘                            │
│          │                                         │                                     │
│          │          ┌──────────────────────────────┼──────────────────────────────┐      │
│          │          │                              │                              │      │
│          ▼          ▼                              ▼                              ▼      │
│   ┌─────────────┐ ┌─────────────┐         ┌─────────────┐                 ┌─────────────┐
│   │  MongoDB    │ │    Redis    │         │   GitHub    │                 │   Google    │
│   │   Atlas     │ │  (BullMQ)   │         │   OAuth     │                 │   Gemini    │
│   │             │ │             │         │             │                 │             │
│   │ • Users     │ │ • Queue     │         │ • Login     │                 │ • Embeddings│
│   │ • Repos     │ │ • Workers   │         │ • Webhooks  │                 │ • Chat/     │
│   │ • PRs       │ │ • Rate Limit│         │ • API       │                 │   Review    │
│   │ • Chats     │ │ • Sessions  │         │             │                 │ • Audit     │
│   └─────────────┘ └─────────────┘         └─────────────┘                 └─────────────┘
│          ▲              ▲                      ▲                              ▲          │
│          │              │                      │                              │          │
│          └──────────────┴──────────────────────┴──────────────────────────────┘          │
│                                                                                          │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

### Data Flow Overview

1. **User Authentication** → GitHub OAuth or Email/OTP → JWT + httpOnly refresh cookie
2. **Repository Connection** → User grants GitHub access → Async BullMQ job clones & indexes repo
3. **Indexing Pipeline** → Clone → Tree-sitter AST parse → Semantic chunks → Gemini embeddings → Pinecone upsert
4. **AI Queries** → User asks question / requests review → Vector search (Pinecone) → Context + Prompt → Gemini → Structured response
5. **PR Review** → GitHub webhook → BullMQ job → Fetch diff → AST + AI review → Post comments via GitHub API

---

## 🛠 Tech Stack

| Layer | Technology | Purpose |
|-------|------------|---------|
| **Frontend** | React 18, Vite 7, React Router 7, Lucide React | Modern SPA, fast HMR, client-side routing |
| **Backend** | Express.js 4, Node.js 20+, ES Modules | REST API, cookie-based auth, middleware |
| **Database** | MongoDB Atlas, Mongoose ODM | Users, repos, PRs, chats, analysis jobs |
| **Queue** | Redis 7, BullMQ 5 | Background jobs (indexing, PR analysis), rate limiting |
| **AI/ML** | Google Gemini API (gemini-3.5-flash-lite, embedding-001), Pinecone | Code understanding, embeddings, reviews, audits |
| **Parsing** | Tree-sitter (13 grammars: JS/TS, Python, Go, Rust, Java, C++, etc.) | AST parsing, semantic chunking |
| **Auth** | JWT (access 15m / refresh 7d), bcrypt 12, GitHub OAuth 2.0 (passport-github2) | Secure auth, token rotation, account linking |
| **Security** | Helmet (CSP, HSTS), express-rate-limit (Redis), cors, cookie-parser | Production-grade hardening |
| **Email** | Nodemailer (SMTP) | Contact form, OTP emails |
| **Validation** | Zod | Schema validation (request/response) |
| **Deployment** | Vercel (client), Render (server), Docker Compose (local Redis) | CI/CD ready |

---

## 📁 Project Structure

```
repomind-ai/
├── client/                          # React + Vite Frontend
│   ├── public/                      # Static assets (vercel.json, og-image.svg, sitemap.xml, robots.txt)
│   ├── src/
│   │   ├── components/              # Reusable UI (Navbar, Footer, Toast, SEO, Modals, etc.)
│   │   ├── context/                 # AuthContext (JWT, GitHub OAuth, OTP)
│   │   ├── pages/                   # Route pages (Landing, Dashboard, RepoWorkspace, Login, etc.)
│   │   ├── services/                # API client (api.js with credentials: include)
│   │   ├── utils/                   # Helpers (searchFiles.js)
│   │   ├── App.jsx                  # Routes + providers (Toast, ErrorBoundary, SEO)
│   │   ├── main.jsx                 # Entry point
│   │   └── index.css                # Global styles, CSS variables, responsive
│   ├── vercel.json                  # SPA rewrites + asset caching
│   ├── vite.config.js               # Dev proxy (/api → localhost:5000)
│   └── package.json
│
├── server/                          # Express.js Backend
│   ├── src/
│   │   ├── config/                  # env.js (Zod validation), db.js, redis.js, passport.js
│   │   ├── controllers/             # authController, contactController, repoController, webhookController
│   │   ├── middleware/              # auth.js (JWT verification)
│   │   ├── models/                  # User, Repository, PullRequest, ChatMessage, AnalysisJob
│   │   ├── queues/                  # BullMQ queue setup (indexing, pr-analysis)
│   │   ├── routes/                  # auth.js, repoRoutes.js, contactRoutes.js, webhookRoutes.js
│   │   ├── services/                # aiReviewService, codeAnalyzer, githubService, embeddingService, vectorDbService, githubReviewService, astParser
│   │   ├── utils/                   # jwt.js, password.js
│   │   ├── workers/                 # repoIndexer.js, prAnalyzer.js (BullMQ processors)
│   │   ├── app.js                   # Express setup, CORS, Helmet, rate limiters, routes
│   │   └── index.js                 # Entry point, graceful shutdown, MongoDB/Redis connect
│   ├── package.json
│   └── .env.example
│
├── docker-compose.yml               # Redis 7 (local dev)
├── .env.example                     # Server environment template
├── .gitignore
└── README.md
```

---

## ⚙️ Setup & Development

### Prerequisites

- **Node.js 20+** (LTS recommended)
- **Redis** (via Docker or local)
- **MongoDB Atlas** account (or local MongoDB)
- **Google Gemini API Key** (from [Google AI Studio](https://aistudio.google.com/))
- **GitHub OAuth App** (from [GitHub Developer Settings](https://github.com/settings/developers))

### Local Development

```bash
# 1. Clone repository
git clone https://github.com/manojsingh4191/RepoMind-AI.git
cd RepoMind-AI

# 2. Start Redis (required for BullMQ)
docker-compose up -d redis
# Verify: docker-compose exec redis redis-cli ping  → PONG

# 3. Configure server environment
cd server
cp .env.example .env
# Edit .env with your values (see Environment Variables below)

# 4. Install server dependencies
npm install

# 5. Install client dependencies
cd ../client
npm install

# 6. Start development servers (two terminals)
# Terminal 1 - Server (with auto-reload)
cd server && npm run dev

# Terminal 2 - Client (Vite dev server)
cd client && npm run dev

# 7. Open http://localhost:5173
```

### Running Workers (for indexing/PR analysis)

```bash
# In server/ directory, workers auto-start with the server
# They connect to Redis and process BullMQ jobs:
#   - repo-indexer: clones repo, AST parses, embeds, upserts to Pinecone
#   - pr-analyzer:  fetches PR diff, runs AI review, posts to GitHub
```

---

## 🔐 Environment Variables

### Server (`server/.env`)

| Variable | Required | Example | Description |
|----------|:--------:|---------|-------------|
| `PORT` | Yes | `5000` | Server port |
| `NODE_ENV` | Yes | `development` / `production` | Environment mode |
| `CLIENT_URL` | Yes | `http://localhost:5173` | Frontend origin (CORS, OAuth redirects) |
| `MONGO_URI` | Yes | `mongodb+srv://user:pass@cluster.mongodb.net/repomind` | MongoDB connection string (use `tls=true` in prod) |
| `REDIS_URL` | Yes | `redis://localhost:6379` | Redis connection (use `rediss://` for TLS in prod) |
| `JWT_SECRET` | Yes | `openssl rand -base64 48` | Access token secret (min 32 chars) |
| `REFRESH_TOKEN_SECRET` | Yes | `openssl rand -base64 48` | **Separate** refresh token secret (min 32 chars, ≠ JWT_SECRET) |
| `GEMINI_API_KEY` | Yes | `AIza...` | Google Gemini API key |
| `GITHUB_CLIENT_ID` | Yes | `Iv1.xxx` | GitHub OAuth App Client ID |
| `GITHUB_CLIENT_SECRET` | Yes | `xxx` | GitHub OAuth App Client Secret |
| `GITHUB_CALLBACK_URL` | Yes | `https://repomind-ai-o8d2.onrender.com/api/auth/github/callback` | **Must match GitHub OAuth App settings exactly** |
| `GITHUB_WEBHOOK_SECRET` | Yes | `openssl rand -hex 32` | GitHub webhook secret for push events |
| `GITHUB_TOKEN` | Optional | `ghp_xxx` | GitHub PAT for higher rate limits (5k/hr) |
| `SMTP_HOST` | Optional | `smtp.sendgrid.net` | SMTP server for contact form / OTP emails |
| `SMTP_PORT` | Optional | `587` | SMTP port (465=SSL, 587=TLS) |
| `SMTP_SECURE` | Optional | `false` | `true` for port 465 |
| `SMTP_USER` | Optional | `apikey` | SMTP username |
| `SMTP_PASS` | Optional | `SG.xxx` | SMTP password / API key |
| `SMTP_FROM` | Optional | `noreply@repomind.ai` | From email address |
| `CONTACT_EMAIL_TO` | Optional | `support@repomind.ai` | Contact form destination |
| `CONTACT_RATE_LIMIT_WINDOW_MS` | Optional | `900000` | 15 min window |
| `CONTACT_RATE_LIMIT_MAX` | Optional | `5` | Max requests per window |

### Client (`client/.env`)

| Variable | Required | Example | Description |
|----------|:--------:|---------|-------------|
| `VITE_API_URL` | Yes | `https://repomind-ai-o8d2.onrender.com` | **No trailing slash** — full backend origin |

---

## 🚀 Production Deployment

### Vercel (Frontend)

1. Connect GitHub repo to Vercel
2. **Framework Preset**: Vite
3. **Build Command**: `npm run build`
4. **Output Directory**: `dist`
5. **Environment Variables** (Project Settings → Environment Variables):
   - `VITE_API_URL` = `https://repomind-ai-o8d2.onrender.com` (no trailing slash)
6. **vercel.json** (already in repo) handles:
   - SPA fallback rewrites (`/* → /index.html`)
   - Immutable asset caching (`/assets/* → max-age=31536000`)

### Render (Backend)

1. Create **Web Service** from GitHub repo
2. **Root Directory**: `server`
3. **Build Command**: `npm install --legacy-peer-deps` (required for `rate-limit-redis` peer deps)
4. **Start Command**: `npm start`
5. **Environment Variables** (all from Server table above):
   - `NODE_ENV=production`
   - `CLIENT_URL=https://repomind-ai-steel.vercel.app`
   - `GITHUB_CALLBACK_URL=https://repomind-ai-o8d2.onrender.com/api/auth/github/callback`
   - `REDIS_URL=rediss://...` (Render Redis TLS)
   - `MONGO_URI=mongodb+srv://...` (Atlas with TLS)
6. **GitHub OAuth App Settings** (https://github.com/settings/developers):
   - **Authorization callback URL**: `https://repomind-ai-o8d2.onrender.com/api/auth/github/callback`

### Cross-Domain Cookie Auth (Vercel + Render)

The backend uses `sameSite: 'none'` and `secure: true` in production (see `authController.js:getCookieOptions()`):

- **Access Token**: JWT in memory (short-lived, sent via `Authorization: Bearer` header)
- **Refresh Token**: httpOnly cookie, `sameSite: 'none'`, `secure: true` → works across Vercel ↔ Render
- **Frontend**: `fetch(..., { credentials: 'include' })` in `api.js`

---

## 🔒 Security Highlights

| Area | Implementation |
|------|----------------|
| **Passwords** | bcrypt 12 rounds |
| **Refresh Tokens** | bcrypt 12 rounds, stored hashed, constant-time verify |
| **Email OTPs** | bcrypt 10 rounds, stored hashed |
| **JWT** | 15m access / 7d refresh, issuer/audience validation, separate secrets |
| **OAuth CSRF** | Cryptographically random `state` (32 bytes), httpOnly cookie, validated on callback |
| **Rate Limiting** | Redis-backed (`rate-limit-redis`) with in-memory fallback; global 200/15min, auth 20/15min, contact form dedicated limiter |
| **Headers** | Helmet: CSP, HSTS, X-Frame-Options, Referrer-Policy, COOP, CORP, Permissions-Policy |
| **CORS** | Dynamic origin allowlist (Vercel, localhost, `CLIENT_URL`), credentials enabled |
| **Git Clone** | Credential helper via stdin (no token in URL, process args, or `.git/config`) |
| **PII Logging** | Contact form fallback masks email, name, message (SHA256 hash) |
| **Input Validation** | Zod schemas on all routes, prompt-injection sanitization for AI |

---

## 📜 License

MIT License — feel free to use and modify for your own projects.

---

## 🙏 Acknowledgments

- **Google Gemini** for AI code understanding
- **Tree-sitter** for multi-language AST parsing
- **Pinecone** for vector search
- **BullMQ** for reliable background jobs
- **Vercel & Render** for seamless deployment

---

*Built with ❤️ for developers who want AI-powered code intelligence at their fingertips.*