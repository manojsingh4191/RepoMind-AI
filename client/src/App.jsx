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
    <div className="app">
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
        <Route
          path="/repos/:repoId"
          element={
            <ProtectedRoute>
              <RepoWorkspace />
            </ProtectedRoute>
          }
        />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  )
}