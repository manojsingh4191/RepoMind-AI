import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import {
  Users, Shield, Zap, Brain, Code, Server, Database,
  Network, Layers, GitBranch, Terminal, CheckCircle, ArrowRight,
  Heart, Star, Award, Target, Lightbulb, BookOpen
} from 'lucide-react'
import './About.css'

// ============================================================
// Tech Stack Item
// ============================================================
function TechItem({ icon: Icon, name, category, description, color }) {
  const [hovered, setHovered] = useState(false)

  return (
    <article
      className="tech-item"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{ '--accent-color': color }}
    >
      <div className="tech-icon" style={{ background: `${color}15`, borderColor: `${color}40` }}>
        <Icon size={20} style={{ color }} />
      </div>
      <div className="tech-info">
        <div className="tech-header">
          <h3>{name}</h3>
          <span className="tech-category" style={{ background: `${color}15`, color }}>{category}</span>
        </div>
        <p>{description}</p>
      </div>
      <div className="tech-arrow">
        <ArrowRight size={18} />
      </div>
    </article>
  )
}

// ============================================================
// Team Member Card
// ============================================================
function TeamMember({ name, role, bio, avatar, github, linkedin }) {
  return (
    <article className="team-card">
      <div className="team-avatar">
        {avatar ? (
          <img src={avatar} alt={name} />
        ) : (
          <div className="avatar-placeholder">
            {name.split(' ').map(n => n[0]).join('')}
          </div>
        )}
      </div>
      <div className="team-info">
        <h3>{name}</h3>
        <p className="team-role">{role}</p>
        <p className="team-bio">{bio}</p>
        <div className="team-links">
          {github && (
            <a href={github} target="_blank" rel="noopener noreferrer" className="team-link" aria-label={`${name} on GitHub`}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 0C5.374 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0112 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z"/>
              </svg>
            </a>
          )}
          {linkedin && (
            <a href={linkedin} target="_blank" rel="noopener noreferrer" className="team-link" aria-label={`${name} on LinkedIn`}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>
            </a>
          )}
        </div>
      </div>
    </article>
  )
}

// ============================================================
// Value Card
// ============================================================
function ValueCard({ icon: Icon, title, description, index }) {
  return (
    <article className="value-card" style={{ animationDelay: `${index * 100}ms` }}>
      <div className="value-icon">
        <Icon size={24} />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
    </article>
  )
}

// ============================================================
// Main About Page
// ============================================================
export default function About() {
  // Intersection Observer for scroll reveals — applies `.revealed` directly
  // to the element so the CSS transition plays.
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

  const techStack = [
    { icon: Brain, name: 'Google Gemini', category: 'LLM', description: 'gemini-3.5-flash-lite for reviews & chat, gemini-embedding-001 for vectors', color: '#58a6ff' },
    { icon: Code, name: 'Tree-sitter AST', category: 'Parsing', description: 'Precise symbol parsing for JS/TS, Python, Go, Rust, Java, and C++', color: '#a371f7' },
    { icon: Network, name: 'Pinecone + Embeddings', category: 'Search', description: 'Semantic code search with 768-dim Gemini embeddings', color: '#3fb950' },
    { icon: Database, name: 'MongoDB + Mongoose', category: 'Storage', description: 'Document storage for users, repositories, PRs, and chat history', color: '#f78166' },
    { icon: Server, name: 'Node.js + Express', category: 'Backend', description: 'REST API with JWT auth and background job processing', color: '#6e7681' },
    { icon: Code, name: 'GitHub API + Webhooks', category: 'Integration', description: 'GitHub OAuth login and push webhooks that trigger re-indexing', color: '#238636' },
    { icon: Zap, name: 'React 18 + Vite', category: 'Frontend', description: 'Modern SPA with a GitHub-Primer-style dark UI', color: '#d29922' },
    { icon: Terminal, name: 'BullMQ + Redis', category: 'Queue', description: 'Reliable background queue for indexing, reviews, and audits', color: '#8b5cf6' },
    { icon: Layers, name: 'Custom CSS Design System', category: 'Design', description: 'Hand-rolled GitHub dark theme tokens, no framework', color: '#ec4899' },
  ]

  const values = [
    { icon: Heart, title: 'Developer First', description: 'Every decision starts with: does this make developers more productive and happier?' },
    { icon: Shield, title: 'Your Account, Your Code', description: 'Repositories are accessed only through your own GitHub OAuth token, and you can disconnect anytime from the Account Center.' },
    { icon: Zap, title: 'Speed Matters', description: 'Incremental indexing and zero-config setup. We respect your time.' },
    { icon: Lightbulb, title: 'Transparency', description: 'Open roadmap, open dialogue. No black boxes.' },
    { icon: Target, title: 'Precision Over Hype', description: 'We show confidence scores, cite sources, and admit uncertainty.' },
    { icon: BookOpen, title: 'Learn Continuously', description: 'We share what we build and learn from the community.' },
  ]

  const team = [
    {
      name: 'RepoMind Contributors',
      role: 'Independent open-source project',
      bio: 'RepoMind AI is built by an independent developer who loves developer tools. Contributions and feedback are welcome — get in touch via the Contact page.',
    }
  ]

  return (
    <div className="about-page">
      <Navbar />
      {/* Hero */}
      <section className="about-hero" data-reveal id="about-hero">
        <div className="hero-bg">
          <div className="hero-gradient" />
          <div className="hero-grid" />
        </div>
        <div className="hero-content">
          <span className="hero-badge">
            <Lightbulb size={14} />
            Our Mission
          </span>
          <h1>Making codebases <span className="text-accent">understandable</span> for every developer</h1>
          <p>
            We believe the biggest bottleneck in software development isn't writing code —
            it's understanding existing code. RepoMind AI was founded to give every developer
            the power to navigate, review, and improve any codebase with confidence.
          </p>
          <div className="hero-stats">
            <div className="hero-stat">
              <span className="stat-number">7</span>
              <span className="stat-label">Languages Parsed</span>
            </div>
            <div className="hero-stat">
              <span className="stat-number">768</span>
              <span className="stat-label">Embedding Dims</span>
            </div>
            <div className="hero-stat">
              <span className="stat-number">RAG</span>
              <span className="stat-label">Semantic Search</span>
            </div>
            <div className="hero-stat">
              <span className="stat-number">1-click</span>
              <span className="stat-label">GitHub OAuth</span>
            </div>
          </div>
        </div>
      </section>

      {/* Values */}
      <section className="values-section" data-reveal id="values-section">
        <div className="section-header">
          <span className="section-badge">Our Principles</span>
          <h2>Built on <span className="text-accent">strong values</span></h2>
          <p>These aren't just words on a wall — they guide every product decision we make.</p>
        </div>
        <div className="values-grid">
          {values.map((value, i) => (
            <ValueCard key={value.title} {...value} index={i} />
          ))}
        </div>
      </section>

      {/* Tech Stack & Architecture */}
      <section className="tech-section" data-reveal id="tech-section">
        <div className="section-header">
          <span className="section-badge">Technology</span>
          <h2>Modern <span className="text-accent">tech stack</span> for code intelligence</h2>
          <p>We use the best tools for the job — and contribute back to the open source ecosystem.</p>
        </div>

        <div className="tech-categories">
          <div className="tech-category" data-reveal>
            <h3><Server size={18} /> AI & Machine Learning</h3>
            <div className="tech-items">
              {techStack.filter(t => ['LLM', 'Search'].includes(t.category)).map(item => (
                <TechItem key={item.name} {...item} />
              ))}
            </div>
          </div>

          <div className="tech-category" data-reveal>
            <h3><Code size={18} /> Parsing & Analysis</h3>
            <div className="tech-items">
              {techStack.filter(t => t.category === 'Parsing').map(item => (
                <TechItem key={item.name} {...item} />
              ))}
            </div>
          </div>

          <div className="tech-category" data-reveal>
            <h3><Database size={18} /> Data & Storage</h3>
            <div className="tech-items">
              {techStack.filter(t => t.category === 'Storage').map(item => (
                <TechItem key={item.name} {...item} />
              ))}
            </div>
          </div>

          <div className="tech-category" data-reveal>
            <h3><Layers size={18} /> Infrastructure</h3>
            <div className="tech-items">
              {techStack.filter(t => ['Backend', 'Integration', 'Frontend', 'Queue', 'Design'].includes(t.category)).map(item => (
                <TechItem key={item.name} {...item} />
              ))}
            </div>
          </div>
        </div>

        {/* Architecture Diagram */}
        <div className="architecture-diagram" data-reveal>
          <h3><GitBranch size={18} /> System Architecture</h3>
          <div className="arch-flow">
            <div className="arch-node source">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 0C5.374 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0112 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z"/>
              </svg>
              <span>GitHub Webhooks</span>
            </div>
            <ArrowRight size={20} className="arch-arrow" />
            <div className="arch-node process">
              <Zap size={20} />
              <span>BullMQ Queue</span>
            </div>
            <ArrowRight size={20} className="arch-arrow" />
            <div className="arch-node process">
              <Code size={20} />
              <span>Tree-sitter AST</span>
            </div>
            <ArrowRight size={20} className="arch-arrow" />
            <div className="arch-node process">
              <Brain size={20} />
              <span>Embeddings</span>
            </div>
            <ArrowRight size={20} className="arch-arrow" />
            <div className="arch-node storage">
              <Database size={20} />
              <span>MongoDB + Pinecone</span>
            </div>
            <ArrowRight size={20} className="arch-arrow" />
            <div className="arch-node api">
              <Server size={20} />
              <span>REST API</span>
            </div>
            <ArrowRight size={20} className="arch-arrow" />
            <div className="arch-node ui">
              <Layers size={20} />
              <span>React Dashboard</span>
            </div>
          </div>
        </div>
      </section>

      {/* Team */}
      <section className="team-section" data-reveal id="team-section">
        <div className="section-header">
          <span className="section-badge">Team</span>
          <h2>The people behind <span className="text-accent">RepoMind AI</span></h2>
          <p>An independent project built by developers, for developers.</p>
        </div>
        <div className="team-grid">
          {team.map((member, i) => (
            <TeamMember key={member.name} {...member} index={i} />
          ))}
        </div>
      </section>

      {/* Open Source */}
      <section className="oss-section" data-reveal id="oss-section">
        <div className="oss-card">
          <div className="oss-content">
            <div className="oss-icon">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 0C5.374 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0112 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z"/>
              </svg>
            </div>
            <h2>One monorepo, MIT licensed</h2>
            <p>
              RepoMind AI is developed in the open: the React client and the Express
              server live together in a single monorepo under the MIT license, so you
              can read, run, and modify every part of the stack.
            </p>
            <Link to="/dashboard" className="btn btn-primary">
              <Zap size={18} />
              Open the Dashboard
            </Link>
          </div>
          <div className="oss-visual">
            <div className="github-repo-card">
              <div className="repo-header">
                <div className="repo-avatar" />
                <div className="repo-info">
                  <h4>Quick start</h4>
                  <p>Run the stack locally in two commands</p>
                </div>
              </div>
              <div className="repo-stats">
                <span><Star size={14} /> MIT</span>
                <span><GitBranch size={14} /> monorepo</span>
                <span><Code size={14} /> Node 20+</span>
              </div>
              <div className="repo-topics">
                <span>react</span>
                <span>express</span>
                <span>mongodb</span>
                <span>redis</span>
                <span>gemini</span>
                <span>tree-sitter</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="about-cta" data-reveal id="about-cta">
        <h2>Want to explore your codebase with AI?</h2>
        <p>Connect your GitHub account and start asking questions in seconds — free for developers.</p>
        <Link to="/dashboard" className="btn btn-primary btn-lg">
          Open the Dashboard
          <ArrowRight size={18} />
        </Link>
      </section>

      <Footer />
    </div>
  )
}