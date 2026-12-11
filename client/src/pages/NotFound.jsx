import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { Home, Search, LayoutDashboard, ArrowLeft, RotateCcw } from 'lucide-react'
import './NotFound.css'

export default function NotFound() {
  const { user } = useAuth()
  const navigate = useNavigate()

  const handleGoHome = () => navigate('/')
  const handleGoDashboard = () => navigate(user ? '/dashboard' : '/login?from=/dashboard')
  const handleRefresh = () => window.location.reload()

  return (
    <div className="not-found-page">
      <Navbar />

      <main className="not-found-main">
        <div className="not-found-container">
          <div className="not-found-visual" aria-hidden="true">
            <div className="error-code">404</div>
            <div className="error-glitch">Page not found</div>
          </div>

          <div className="not-found-content">
            <h1>Page Not Found</h1>
            <p>
              Sorry, we couldn&apos;t find the page you&apos;re looking for. It might have been moved,
              deleted, or never existed in the first place.
            </p>

            <div className="not-found-actions">
              <button className="btn btn-primary" onClick={handleGoHome}>
                <Home size={18} />
                <span>Go Home</span>
              </button>
              {user && (
                <button className="btn btn-secondary" onClick={handleGoDashboard}>
                  <LayoutDashboard size={18} />
                  <span>Open Dashboard</span>
                </button>
              )}
              <button className="btn btn-outline" onClick={handleRefresh}>
                <RotateCcw size={18} />
                <span>Retry</span>
              </button>
            </div>

            <div className="not-found-help">
              <p>Or try one of these:</p>
              <nav aria-label="Quick navigation">
                <Link to="/features" className="help-link">
                  <Search size={16} />
                  <span>Explore Features</span>
                </Link>
                <Link to="/solutions" className="help-link">
                  <LayoutDashboard size={16} />
                  <span>See Solutions</span>
                </Link>
                <Link to="/contact" className="help-link">
                  <ArrowLeft size={16} />
                  <span>Contact Support</span>
                </Link>
              </nav>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  )
}