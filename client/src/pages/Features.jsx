import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import {
  Search, GitPullRequest, Shield, Terminal, RefreshCw,
  CheckCircle, ArrowRight, Zap, Layers, Database, Code
} from 'lucide-react'
import './Features.css'

// ============================================================
// Feature Detail Row
// ============================================================
function FeatureDetail({ icon: Icon, badge, title, description, points, visual, reverse = false, index }) {
  return (
    <article className={`feature-detail ${reverse ? 'feature-detail--reverse' : ''}`} data-reveal>
      <div className="feature-detail-content">
        <div className="feature-detail-icon">
          <Icon size={26} />
        </div>
        <span className="feature-detail-badge">{badge}</span>
        <h3>{title}</h3>
        <p>{description}</p>
        <ul className="feature-detail-points">
          {points.map((point, i) => (
            <li key={i}>
              <CheckCircle size={16} className="feature-check" />
              <span>{point}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="feature-detail-visual" aria-hidden="true">
        <div className="mini-window">
          <div className="mini-window-header">
            <span className="mini-dot red" />
            <span className="mini-dot yellow" />
            <span className="mini-dot green" />
            <span className="mini-window-title">{badge}</span>
          </div>
          <pre className="mini-window-body"><code>{visual}</code></pre>
        </div>
      </div>
    </article>
  )
}

// ============================================================
// Main Features Page
// ============================================================
export default function Features() {
  const { user, loginWithGitHub } = useAuth()
  const navigate = useNavigate()

  // Scroll reveal — applies `.revealed` directly to observed elements
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('revealed')
            observer.unobserve(entry.target)
          }
        })
      },
      { threshold: 0.1, rootMargin: '0px 0px -50px 0px' }
    )
    document.querySelectorAll('[data-reveal]').forEach(el => observer.observe(el))
    return () => observer.disconnect()
  }, [])

  const handleGetStarted = () => {
    if (user) {
      navigate('/dashboard')
    } else {
      loginWithGitHub()
    }
  }

  const features = [
    {
      icon: Search,
      badge: 'RAG Powered',
      title: 'Semantic Code Search (RAG)',
      description: 'Ask questions in plain English and get answers grounded in your actual code. RepoMind parses every file into an AST with tree-sitter, embeds the chunks with Google Gemini, and retrieves the most relevant ones at query time.',
      points: [
        'Natural-language questions with cited source files',
        'Relevance score on every source + confidence on every answer',
        'Chat history saved per repository',
        'Powered by tree-sitter AST + Gemini embeddings in Pinecone',
      ],
      visual: `$ ask "how does authentication work?"

🔍 Searching indexed code...
📁 src/auth/jwt.ts        (94%)
📁 server/middleware/auth.js (91%)
📁 src/auth/refresh.ts     (87%)

💡 JWT access tokens are verified in
   middleware/auth.js; refresh tokens are
   rotated on every use and stored hashed.

Confidence: 96%`
    },
    {
      icon: GitPullRequest,
      badge: 'GitHub Native',
      title: 'Automated PR Reviews',
      description: 'Run an AI review on any pull request — from the list or by PR number. Every review is structured, severity-tagged, and pinned to exact files and lines so reviewers can verify in seconds.',
      points: [
        'Severity-tagged issues with file:line references',
        'Summary + positive findings, not just complaints',
        'Trigger by PR number or from the PR list',
        'Re-run reviews and compare results over time',
      ],
      visual: `PR #247 — AI Review

🔴 critical  SQL injection risk
   src/api/users.ts:42
🟡 major     Missing input validation
   src/routes/search.ts:18
🟢 minor     Unused import
   src/utils/format.ts:3

✅ 4 positives: tests, naming, docs...
Summary: solid PR, fix the query builder.`
    },
    {
      icon: Shield,
      badge: 'AI Powered',
      title: 'Architecture & Dependency Audits',
      description: 'Get a whole-codebase health check in one click: a code quality score with per-dimension breakdown, detected tech stack, security findings with recommendations, and prioritized improvements.',
      points: [
        'Code quality score with a per-metric breakdown',
        'Automatic tech stack detection',
        'Security findings with severity + recommendation',
        'Improvement list prioritized by impact and effort',
      ],
      visual: `Architecture & Security Audit

📊 Code Quality   87/100
🔒 Security       92/100
⚡ Performance    78/100

🧰 Tech stack: React, Express, MongoDB, Redis
🔍 3 security findings (1 high)
💡 12 recommendations (3 high priority)`
    },
    {
      icon: Terminal,
      badge: 'Live',
      title: 'Interactive Code Explorer with AI Explain & Fix',
      description: 'A VS Code-style workspace in the browser: searchable file tree, line-numbered viewer with copy, and one-click AI actions that explain what a file does or generate an improved version of it.',
      points: [
        'File tree with instant fuzzy search',
        'Line-numbered code viewer with breadcrumbs',
        'Explain: purpose, key components, complexity, dependencies, issues',
        'Fix: AI-generated improved code with the issues it addresses',
      ],
      visual: `src/services/vectorDb.ts
─────────────────────────────
1  import { Pinecone } from '@pinecone-database/pinecone'
2  ...

[Explain file]  [Generate fix]

💡 Purpose: wraps the Pinecone index
   (upsert / query code embeddings).
⚠ Potential issue: no retry on
   transient 5xx from the API.`
    },
    {
      icon: RefreshCw,
      badge: 'Automatic',
      title: 'Real-time GitHub Sync',
      description: 'Connect a repository with one GitHub OAuth click. GitHub webhooks feed pushes into a Redis/BullMQ queue, and only the changed files are re-parsed and re-indexed — your code intelligence stays fresh without manual work.',
      points: [
        'One-click connect with GitHub OAuth',
        'Webhook-driven re-indexing on every push',
        'Incremental AST parsing — only changed files re-indexed',
        'Manual re-index anytime from repo settings',
      ],
      visual: `repomind/repo  •  connected ✅

📡 webhook: push → BullMQ queue
🌳 tree-sitter: 3 files changed
🧠 41 chunks re-embedded
🗄  vectors upserted to Pinecone

Last sync: 12s ago • Status: completed`
    },
  ]

  const steps = [
    {
      icon: Zap,
      step: '1',
      title: 'Connect',
      description: 'Sign in with GitHub OAuth and connect any repository you have access to — public or private.'
    },
    {
      icon: Database,
      step: '2',
      title: 'Index',
      description: 'We clone the repo, parse every file with tree-sitter, chunk the AST, embed it with Gemini, and store vectors in Pinecone.'
    },
    {
      icon: Layers,
      step: '3',
      title: 'Explore',
      description: 'Ask questions, run PR reviews and audits, and browse files with one-click AI Explain & Fix.'
    },
  ]

  return (
    <div className="features-page">
      <Navbar />

      <main>
        {/* Hero */}
        <section className="page-hero" data-reveal>
          <div className="hero-bg">
            <div className="hero-gradient" />
            <div className="hero-grid" />
          </div>
          <div className="page-hero-content">
            <span className="page-badge">
              <Code size={14} />
              Features
            </span>
            <h1>Everything you need to <span className="text-accent">understand your codebase</span></h1>
            <p>
              Semantic search, automated PR reviews, architecture audits, an interactive
              code explorer, and automatic GitHub sync — all in one workspace, powered by
              Google Gemini and grounded in your real code.
            </p>
            <div className="page-ctas">
              <button className="btn btn-primary btn-lg" onClick={handleGetStarted}>
                {user ? 'Open Dashboard' : 'Get Started with GitHub'}
                <ArrowRight size={18} />
              </button>
              <Link to="/solutions" className="btn btn-outline btn-lg">
                See Solutions
                <ArrowRight size={18} />
              </Link>
            </div>
          </div>
        </section>

        {/* Feature Details */}
        <section className="features-detail-section" aria-labelledby="features-detail-title">
          <div className="section-header" data-reveal>
            <span className="section-badge">Core Capabilities</span>
            <h2 id="features-detail-title" className="section-title">Five ways RepoMind AI <span className="text-accent">works for you</span></h2>
            <p className="section-description">
              Each feature is built on the same foundation — your repository parsed into
              a semantic index — so answers always cite real files.
            </p>
          </div>

          <div className="features-detail-list">
            {features.map((feature, i) => (
              <FeatureDetail key={feature.title} {...feature} reverse={i % 2 === 1} index={i} />
            ))}
          </div>
        </section>

        {/* How it works */}
        <section className="steps-section" aria-labelledby="steps-title">
          <div className="section-header" data-reveal>
            <span className="section-badge">How It Works</span>
            <h2 id="steps-title" className="section-title">From connect to insight in <span className="text-accent">three steps</span></h2>
            <p className="section-description">No configuration, no YAML, no pipeline to babysit.</p>
          </div>
          <div className="steps-grid">
            {steps.map((step, i) => (
              <article className="step-card" key={step.step} data-reveal style={{ transitionDelay: `${i * 100}ms` }}>
                <span className="step-number">{step.step}</span>
                <div className="step-icon">
                  <step.icon size={22} />
                </div>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </article>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="cta-section" data-reveal>
          <div className="cta-card">
            <div className="cta-content">
              <h2>Try every feature on your own repositories</h2>
              <p>Connect your GitHub account and start exploring repositories in seconds — Free for developers.</p>
            </div>
            <div className="cta-actions">
              <button className="btn btn-primary btn-lg" onClick={handleGetStarted}>
                {user ? 'Open Dashboard' : 'Get Started with GitHub'}
                <ArrowRight size={18} />
              </button>
              <Link to="/solutions" className="btn btn-outline btn-lg">
                Explore Solutions
                <ArrowRight size={18} />
              </Link>
            </div>
            <div className="cta-trust">
              <span>GitHub OAuth only • No credit card required • Free for developers</span>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  )
}
