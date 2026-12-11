import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import RepoWorkspace from './pages/RepoWorkspace'
import Landing from './pages/Landing'
import Features from './pages/Features'
import Solutions from './pages/Solutions'
import About from './pages/About'
import Contact from './pages/Contact'
import NotFound from './pages/NotFound'
import SEO, { Breadcrumbs } from './components/SEO'
import { ToastProvider } from './components/Toast'
import PrivacyNotice from './components/PrivacyNotice'
import ErrorBoundary from './components/ErrorBoundary'
import './App.css'

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="app-loading">
        <div className="loading-spinner" />
        <p>Loading...</p>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: window.location.pathname }} />
  }

  return children
}

function PublicRoute({ children }) {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="app-loading">
        <div className="loading-spinner" />
        <p>Loading...</p>
      </div>
    )
  }

  if (user) {
    return <Navigate to="/dashboard" replace />
  }

  return children
}

function PublicOrAuthedRoute({ children }) {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="app-loading">
        <div className="loading-spinner" />
        <p>Loading...</p>
      </div>
    )
  }

  return children
}

export default function App() {
  return (
    <ToastProvider>
      <ErrorBoundary>
        <div className="app">
          {/* SEO/Head management - must be at root level */}
          <SEO />

          {/* Privacy notice banner */}
          <PrivacyNotice />

          {/* Global breadcrumbs (renders on nested routes) */}
          <Breadcrumbs className="global-breadcrumbs" />

          <Routes>
          {/* Public marketing pages - accessible to everyone */}
          <Route
            path="/"
            element={
              <PublicOrAuthedRoute>
                <Landing />
              </PublicOrAuthedRoute>
            }
          />
          <Route
            path="/features"
            element={
              <PublicOrAuthedRoute>
                <Features />
              </PublicOrAuthedRoute>
            }
          />
          <Route
            path="/solutions"
            element={
              <PublicOrAuthedRoute>
                <Solutions />
              </PublicOrAuthedRoute>
            }
          />
          <Route
            path="/about"
            element={
              <PublicOrAuthedRoute>
                <About />
              </PublicOrAuthedRoute>
            }
          />
          <Route
            path="/contact"
            element={
              <PublicOrAuthedRoute>
                <Contact />
              </PublicOrAuthedRoute>
            }
          />

          {/* Auth pages */}
          <Route
            path="/login"
            element={
              <PublicRoute>
                <Login />
              </PublicRoute>
            }
          />

          {/* GitHub OAuth callback — the server redirects here with ?token=... */}
          <Route
            path="/auth/callback"
            element={
              <PublicOrAuthedRoute>
                <Login />
              </PublicOrAuthedRoute>
            }
          />

          {/* Protected app routes */}
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          {/* Redirect /repos to /dashboard (covers direct navigation and breadcrumb link) */}
          <Route path="/repos" element={<Navigate to="/dashboard" replace />} />
          <Route
            path="/repos/:repoId"
            element={
              <ProtectedRoute>
                <RepoWorkspace />
              </ProtectedRoute>
            }
          />

          {/* 404 Not Found */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </div>
    </ErrorBoundary>
    </ToastProvider>
  )
}