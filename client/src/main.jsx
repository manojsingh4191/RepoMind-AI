import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './context/AuthContext'
import ErrorBoundary from './components/ErrorBoundary'
import './index.css'

// Root-level ErrorBoundary to catch any render failures
// and show a visible fallback instead of a blank white screen
function RootErrorFallback({ error, resetErrorBoundary }) {
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
      background: '#0d1117',
      color: '#e6edf3',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif',
      textAlign: 'center',
    }}>
      <div style={{
        width: '64px',
        height: '64px',
        borderRadius: '50%',
        background: 'rgba(248, 81, 73, 0.15)',
        border: '1px solid #f85149',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: '24px',
      }}>
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#f85149" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{margin: '0 auto'}}>
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="8" x2="12" y2="12" />
          <line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
      </div>
      <h1 style={{margin: '0 0 12px', fontSize: '24px', fontWeight: 600}}>Something went wrong</h1>
      <p style={{margin: '0 0 24px', color: '#8b949e', maxWidth: '400px'}}>
        The app failed to load. This can happen if a browser extension blocks essential resources.
      </p>
      <button
        onClick={resetErrorBoundary}
        style={{
          padding: '12px 24px',
          background: '#238636',
          color: '#fff',
          border: 'none',
          borderRadius: '8px',
          fontSize: '14px',
          fontWeight: 500,
          cursor: 'pointer',
        }}
      >
        Try Again
      </button>
      <p style={{marginTop: '24px', fontSize: '13px', color: '#6e7681'}}>
        If the problem persists, try disabling browser extensions or use a different browser.
      </p>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ErrorBoundary fallback={<RootErrorFallback />}>
          <App />
        </ErrorBoundary>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
)