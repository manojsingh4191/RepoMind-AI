import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import './Footer.css'

/**
 * Shared site footer used by all public pages (Landing, Features,
 * Solutions, About, Contact). Links only point at routes that exist.
 */
export default function Footer() {
  const { user, loginWithGitHub } = useAuth()
  const navigate = useNavigate()

  const handleGetStarted = () => {
    if (user) {
      navigate('/dashboard')
    } else {
      loginWithGitHub()
    }
  }

  return (
    <footer className="site-footer" role="contentinfo">
      <div className="footer-grid">
        <div className="footer-brand">
          <Link to="/" className="footer-brand-link" aria-label="RepoMind AI Home">
            <svg className="brand-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <circle cx="16" cy="16" r="14" stroke="currentColor" strokeWidth="2" />
              <path d="M10 16c0-3.3 2.7-6 6-6s6 2.7 6 6-2.7 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M16 10v12M10 16h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.6" />
            </svg>
            <span>RepoMind AI</span>
          </Link>
          <p className="footer-tagline">AI-powered codebase intelligence for developers who want to understand and improve any repository.</p>
          <div className="footer-social">
            <a href="https://github.com" target="_blank" rel="noopener noreferrer" aria-label="GitHub" className="social-link">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 0C5.374 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0112 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z"/>
              </svg>
            </a>
          </div>
        </div>

        <nav className="footer-nav" aria-label="Product">
          <h4>Product</h4>
          <ul>
            <li><Link to="/features">Features</Link></li>
            <li><Link to="/solutions">Solutions</Link></li>
            <li><Link to="/about">About</Link></li>
            <li><Link to="/contact">Contact</Link></li>
          </ul>
        </nav>

        <nav className="footer-nav" aria-label="App">
          <h4>App</h4>
          <ul>
            <li><Link to="/dashboard">Open Dashboard</Link></li>
            <li><Link to="/login">Sign in</Link></li>
            <li><a href="https://github.com" target="_blank" rel="noopener noreferrer">GitHub</a></li>
          </ul>
        </nav>

        <nav className="footer-nav" aria-label="Resources">
          <h4>Resources</h4>
          <ul>
            <li><Link to="/features">How indexing works</Link></li>
            <li><Link to="/solutions">Workflows</Link></li>
            <li><Link to="/contact">Support & FAQ</Link></li>
          </ul>
        </nav>

        <div className="footer-cta">
          <h4>Get Started</h4>
          <p>Connect your GitHub account and start exploring repositories in seconds — free for developers.</p>
          <button className="btn btn-primary btn-sm" onClick={handleGetStarted}>
            {user ? 'Open Dashboard' : 'Get Started with GitHub'}
          </button>
        </div>
      </div>

      <div className="footer-bottom">
        <p className="copyright">© 2026 RepoMind AI. All rights reserved.</p>
        <div className="footer-bottom-links">
          <Link to="/features">Features</Link>
          <Link to="/solutions">Solutions</Link>
          <Link to="/about">About</Link>
          <Link to="/contact">Contact</Link>
        </div>
      </div>
    </footer>
  )
}
