import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Rocket, ChevronDown, Settings, Shield, LogOut } from 'lucide-react'
import ProfileModal from '../pages/ProfileModal'
import './Navbar.css'

const NAV_LINKS = [
  { to: '/features', label: 'Features' },
  { to: '/solutions', label: 'Solutions' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
]

/**
 * Single shared navbar used by every page (Landing, Features, Solutions,
 * About, Contact — and the app shell). The same 4 links and logo render
 * everywhere. The right-hand action slot is context-aware:
 *  - On /dashboard (logged in): the user profile / Account Center menu
 *    replaces "Open Dashboard", since the user is already there.
 *  - On every other page (logged in): "Open Dashboard".
 *  - When logged out: Sign in + Get Started with GitHub.
 */
export default function Navbar() {
  const { user, loginWithGitHub, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [scrollY, setScrollY] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [accountCenterTab, setAccountCenterTab] = useState('profile')
  const [showAccountCenter, setShowAccountCenter] = useState(false)
  const menuRef = useRef(null)

  const isDashboard = location.pathname.startsWith('/dashboard')

  useEffect(() => {
    const handleScroll = () => setScrollY(window.scrollY)
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  // Close the user menu whenever the route changes
  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  // Close the user menu on outside click / Escape
  useEffect(() => {
    if (!menuOpen) return
    const handlePointerDown = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false)
      }
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen])

  const handleGetStarted = () => {
    if (user) {
      navigate('/dashboard')
    } else {
      loginWithGitHub()
    }
  }

  const openAccountCenter = (tab = 'profile') => {
    setAccountCenterTab(tab)
    setShowAccountCenter(true)
    setMenuOpen(false)
  }

  const handleSignOut = async () => {
    setMenuOpen(false)
    await logout()
    navigate('/login', { replace: true })
  }

  const avatarUrl = user?.avatar || user?.avatarUrl
  const initial = user?.name?.charAt(0).toUpperCase() || user?.email?.charAt(0).toUpperCase()

  const userAvatar = (
    <span className="nav-user-avatar" aria-hidden="true">
      {avatarUrl ? (
        <img src={avatarUrl} alt="" className="nav-user-avatar-img" />
      ) : (
        <span className="nav-user-initials">{initial}</span>
      )}
    </span>
  )

  return (
    <header className={`sticky-navbar ${scrollY > 20 ? 'scrolled' : ''}`} role="banner">
      <nav className="nav-container" aria-label="Main navigation">
        <Link to="/" className="nav-brand" aria-label="RepoMind AI Home">
          <svg className="brand-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="14" stroke="currentColor" strokeWidth="2" />
            <path d="M10 16c0-3.3 2.7-6 6-6s6 2.7 6 6-2.7 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M16 10v12M10 16h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.6" />
          </svg>
          <span className="brand-text">RepoMind AI</span>
        </Link>

        <div className="nav-links" role="navigation" aria-label="Primary">
          {NAV_LINKS.map(link => (
            <Link key={link.to} to={link.to} className="nav-link">{link.label}</Link>
          ))}
        </div>

        <div className="nav-actions">
          {user ? (
            isDashboard ? (
              <div className="nav-user-menu" ref={menuRef}>
                <button
                  type="button"
                  className={`btn btn-secondary nav-user-trigger ${menuOpen ? 'open' : ''}`}
                  onClick={() => setMenuOpen(open => !open)}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  aria-label={`User menu for ${user?.name || user?.email || 'user'}`}
                >
                  {userAvatar}
                  <span className="nav-user-name">{user?.name || 'Profile'}</span>
                  <ChevronDown size={16} className={`nav-user-chevron ${menuOpen ? 'open' : ''}`} aria-hidden="true" />
                </button>

                {menuOpen && (
                  <div className="nav-user-dropdown" role="menu" aria-label="User menu">
                    <div className="nav-user-dropdown-header">
                      {userAvatar}
                      <div className="nav-user-dropdown-id">
                        <span className="nav-user-dropdown-name">{user?.name || 'Profile'}</span>
                        {user?.email && (
                          <span className="nav-user-dropdown-email">{user.email}</span>
                        )}
                      </div>
                    </div>
                    <div className="nav-user-dropdown-divider" role="separator" />
                    <button
                      type="button"
                      role="menuitem"
                      className="nav-user-dropdown-item"
                      onClick={() => openAccountCenter('profile')}
                    >
                      <Settings size={16} aria-hidden="true" />
                      <span>Account Center</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="nav-user-dropdown-item"
                      onClick={() => openAccountCenter('security')}
                    >
                      <Shield size={16} aria-hidden="true" />
                      <span>Security</span>
                    </button>
                    <div className="nav-user-dropdown-divider" role="separator" />
                    <button
                      type="button"
                      role="menuitem"
                      className="nav-user-dropdown-item danger"
                      onClick={handleSignOut}
                    >
                      <LogOut size={16} aria-hidden="true" />
                      <span>Sign out</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link to="/dashboard" className="btn btn-primary">
                <Rocket size={16} />
                <span className="nav-cta-text">Open Dashboard</span>
              </Link>
            )
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost nav-signin">
                Sign in
              </Link>
              <button className="btn btn-primary" onClick={handleGetStarted}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 0C5.374 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0112 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z"/>
                </svg>
                <span className="nav-cta-text">Get Started with GitHub</span>
              </button>
            </>
          )}
        </div>
      </nav>

      <ProfileModal
        isOpen={showAccountCenter}
        initialTab={accountCenterTab}
        onClose={() => setShowAccountCenter(false)}
      />
    </header>
  )
}
