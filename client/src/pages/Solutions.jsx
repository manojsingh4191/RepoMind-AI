import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import {
  GraduationCap, GitFork, Users, Bug,
  CheckCircle, ArrowRight, ArrowRightLeft, MessagesSquare
} from 'lucide-react'
import './Solutions.css'

// ============================================================
// Solution Card
// ============================================================
function SolutionCard({ icon: Icon, title, description, points, index }) {
  return (
    <article className="solution-detail" data-reveal style={{ transitionDelay: `${index * 90}ms` }}>
      <div className="solution-detail-icon">
        <Icon size={26} />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      <ul className="solution-detail-points">
        {points.map((point, i) => (
          <li key={i}>
            <CheckCircle size={16} className="feature-check" />
            <span>{point}</span>
          </li>
        ))}
      </ul>
    </article>
  )
}

// ============================================================
// Main Solutions Page
// ============================================================
export default function Solutions() {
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

  const solutions = [
    {
      icon: GraduationCap,
      title: 'Solo Developers & Students',
      description: 'Jump into any codebase — your own projects, a course assignment, or an open-source repo you want to contribute to — and get up to speed without reading every file.',
      points: [
        'Ask "what does this project do?" and get a grounded answer with file references',
        'Explain any unfamiliar file in one click',
        'Audit a repo before deciding to build on it',
      ],
    },
    {
      icon: GitFork,
      title: 'Open-Source Maintainers',
      description: 'Triage pull requests faster. RepoMind runs a structured first-pass review on every PR so you can spend your time on design and logic instead of syntax and security basics.',
      points: [
        'Severity-tagged findings pinned to file:line on every PR',
        'Positive findings too — reviews that only complain burn people out',
        'Re-run reviews as the PR evolves and compare results',
      ],
    },
    {
      icon: Users,
      title: 'Engineering Teams Onboarding',
      description: 'New hires ask the codebase directly instead of interrupting seniors. The architecture audit doubles as a living map of the system for the whole team.',
      points: [
        'Natural-language Q&A with cited sources — a self-serve onboarding buddy',
        'Architecture & audit view: tech stack, quality score, security posture',
        'Code explorer with AI Explain makes any module approachable',
      ],
    },
    {
      icon: Bug,
      title: 'Debugging & Refactoring Workflows',
      description: 'Describe the symptom in plain English, get the relevant files and a likely root cause, then generate a fix — and run an audit before and after a refactor to prove quality improved.',
      points: [
        'Semantic search surfaces the files related to a bug report or stack trace',
        'AI Explain pinpoints the components involved; Fix generates improved code',
        'Audits before/after a refactor show the quality delta',
      ],
    },
  ]

  const flows = [
    { icon: MessagesSquare, label: 'Describe the problem', hint: 'Ask Codebase tab' },
    { icon: ArrowRightLeft, label: 'Get root-cause files', hint: 'Cited sources with relevance %' },
    { icon: Bug, label: 'Explain & fix', hint: 'AI Explain / Fix in the explorer' },
  ]

  return (
    <div className="solutions-page">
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
              <Users size={14} />
              Solutions
            </span>
            <h1>Built for how <span className="text-accent">you actually work</span></h1>
            <p>
              Whether you're learning a new codebase, reviewing a teammate's PR, onboarding
              to a team, or hunting a production bug — RepoMind AI fits into the workflow
              you already have.
            </p>
            <div className="page-ctas">
              <button className="btn btn-primary btn-lg" onClick={handleGetStarted}>
                {user ? 'Open Dashboard' : 'Get Started with GitHub'}
                <ArrowRight size={18} />
              </button>
              <Link to="/features" className="btn btn-outline btn-lg">
                Explore Features
                <ArrowRight size={18} />
              </Link>
            </div>
          </div>
        </section>

        {/* Solutions Grid */}
        <section className="solutions-detail-section" aria-labelledby="solutions-detail-title">
          <div className="section-header" data-reveal>
            <span className="section-badge">Who It's For</span>
            <h2 id="solutions-detail-title" className="section-title">One tool, <span className="text-accent">many workflows</span></h2>
            <p className="section-description">
              RepoMind AI adapts to how you use it — no workflow changes required.
            </p>
          </div>

          <div className="solutions-detail-grid">
            {solutions.map((solution, i) => (
              <SolutionCard key={solution.title} {...solution} index={i} />
            ))}
          </div>
        </section>

        {/* Debug flow strip */}
        <section className="flow-section" aria-labelledby="flow-title">
          <div className="section-header" data-reveal>
            <span className="section-badge">Example Flow</span>
            <h2 id="flow-title" className="section-title">From bug report to fix in <span className="text-accent">three moves</span></h2>
          </div>
          <div className="flow-strip" data-reveal>
            {flows.map((flow, i) => (
              <div className="flow-step" key={flow.label}>
                <div className="flow-step-icon">
                  <flow.icon size={20} />
                </div>
                <div>
                  <span className="flow-step-label">{flow.label}</span>
                  <span className="flow-step-hint">{flow.hint}</span>
                </div>
                {i < flows.length - 1 && <ArrowRight size={18} className="flow-arrow" />}
              </div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="cta-section" data-reveal>
          <div className="cta-card">
            <div className="cta-content">
              <h2>Find your workflow</h2>
              <p>Connect your GitHub account and start exploring repositories in seconds — Free for developers.</p>
            </div>
            <div className="cta-actions">
              <button className="btn btn-primary btn-lg" onClick={handleGetStarted}>
                {user ? 'Open Dashboard' : 'Get Started with GitHub'}
                <ArrowRight size={18} />
              </button>
              <Link to="/features" className="btn btn-outline btn-lg">
                See All Features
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
