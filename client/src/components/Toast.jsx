import { createContext, useContext, useState, useCallback, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X, CheckCircle, AlertCircle, Info } from 'lucide-react'
import './Toast.css'

const ToastContext = createContext(null)

const TOAST_LIMIT = 5
const TOAST_DURATION = 5000

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const addToast = useCallback((message, type = 'info', options = {}) => {
    const id = Date.now() + Math.random()
    const toast = {
      id,
      message,
      type,
      duration: options.duration ?? TOAST_DURATION,
      action: options.action,
      ...options,
    }

    setToasts(prev => [...prev.slice(-TOAST_LIMIT + 1), toast])

    if (toast.duration > 0) {
      setTimeout(() => {
        removeToast(id)
      }, toast.duration)
    }

    return id
  }, [])

  const removeToast = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])

  const toast = useCallback((message, options) => addToast(message, 'default', options), [addToast])
  toast.success = (message, options) => addToast(message, 'success', options)
  toast.error = (message, options) => addToast(message, 'error', options)
  toast.warning = (message, options) => addToast(message, 'warning', options)
  toast.info = (message, options) => addToast(message, 'info', options)

  return (
    <ToastContext.Provider value={{ toasts, addToast, removeToast, toast }}>
      {children}
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </ToastContext.Provider>
  )
}

function ToastContainer({ toasts, onRemove }) {
  if (toasts.length === 0) return null

  return createPortal(
    <div className="toast-container" role="region" aria-label="Notifications" aria-live="polite">
      {toasts.map(toast => (
        <ToastItem key={toast.id} toast={toast} onRemove={onRemove} />
      ))}
    </div>,
    document.body
  )
}

function ToastItem({ toast, onRemove }) {
  const icons = {
    success: <CheckCircle size={20} />,
    error: <AlertCircle size={20} />,
    warning: <AlertCircle size={20} />,
    info: <Info size={20} />,
    default: <Info size={20} />,
  }

  const handleClose = () => onRemove(toast.id)

  return (
    <div className={`toast toast-${toast.type} animate-slide-in`} role="alert">
      <div className="toast-icon">{icons[toast.type]}</div>
      <div className="toast-content">
        <span className="toast-message">{toast.message}</span>
        {toast.action && (
          <button className="toast-action" onClick={toast.action.onClick}>
            {toast.action.label}
          </button>
        )}
      </div>
      <button className="toast-close" onClick={handleClose} aria-label="Dismiss">
        <X size={16} />
      </button>
    </div>
  )
}

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider')
  }
  return context.toast
}

// Utility for tracking events (only fires after privacy preference accepted)
export function trackEvent(eventName, properties = {}) {
  // Check privacy preference
  const pref = localStorage.getItem('privacy-preference')
  if (pref !== 'accepted') return

  // Strip PII
  const safeProperties = { ...properties }
  const piiKeys = ['email', 'password', 'token', 'authorization', 'code', 'secret', 'key']
  piiKeys.forEach(key => {
    if (safeProperties[key]) safeProperties[key] = '[REDACTED]'
  })

  // In production, send to your analytics endpoint
  // fetch('/api/analytics/event', { method: 'POST', body: JSON.stringify({ eventName, properties: safeProperties }) })
  console.log('[Analytics]', eventName, safeProperties)
}

// Pre-defined tracking helpers
export const analytics = {
  signup: (method) => trackEvent('signup', { method }),
  login: (method) => trackEvent('login', { method }),
  repoConnect: (repoId) => trackEvent('repo_connect', { repoId }),
  repoDisconnect: (repoId) => trackEvent('repo_disconnect', { repoId }),
  reindex: (repoId) => trackEvent('repo_reindex', { repoId }),
  aiQuery: (repoId, feature) => trackEvent('ai_query', { repoId, feature }),
  contactSubmit: () => trackEvent('contact_submit'),
  pageView: (path) => trackEvent('page_view', { path }),
}