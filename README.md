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
│  ┌──────────────┐         ┌──────────────┐         ┌──────────────┐        │
│  │   Client     │         │   Server     │         │   Redis      │        │
│  │  (React +    │◄───────►│  (Express +  │◄───────►│  (BullMQ)    │        │
│  │   Vite)      │  REST   │   Node.js)   │  Queue  │  7-alpine    │        │
│  └──────────────┘         └──────────────┘         └──────────────┘        │
│        │                           │                        │                │
│        │                           ▼                        │                │
│        │                  ┌──────────────┐                  │                │
│        │                  │  MongoDB     │                  │                │
│        └────────────────►│  (Atlas/     │                  │                │
│           WebSocket      │   Local)     │                  │                │
│                          └──────────────┘                  │                │
│                                 │                         │                │
│                                 ▼                         │                │
│                        ┌──────────────┐                   │                │
│                        │  Gemini AI   │                   │                │
│                        │  (LLM API)   │                   │                │
│                        └──────────────┘                   │                │
│                                                           │                │
└───────────────────────────────────────────────────────────┘                │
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

## 📄 License

MIT License — feel free to use and modify for your own projects.

---

*Built with ❤️ for developers who want AI-powered code intelligence at their fingertips.*