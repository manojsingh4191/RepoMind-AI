import React, { Component } from 'react'
import { AlertTriangle, RefreshCw, Bug, X } from 'lucide-react'

class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null, errorInfo: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ errorInfo })
    // Log to console in development
    if (process.env.NODE_ENV !== 'production') {
      console.error('💥 ErrorBoundary caught an error:', error, errorInfo)
    }
    // In production, you could send to an error reporting service here
    // e.g., Sentry, LogRocket, etc.
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null, errorInfo: null })
  }

  handleCopyError = () => {
    const { error, errorInfo } = this.state
    const errorText = `Error: ${error?.message || 'Unknown error'}\n\nStack:\n${error?.stack || 'No stack trace'}\n\nComponent Stack:\n${errorInfo?.componentStack || 'No component stack'}`
    navigator.clipboard.writeText(errorText).then(() => {
      // Could show a toast here if needed
      console.log('Error details copied to clipboard')
    })
  }

  render() {
    if (this.state.hasError) {
      // If a custom fallback UI is provided, render it
      if (this.props.fallback) {
        return this.props.fallback(this.state.error, this.handleRetry)
      }

      // Default fallback UI
      return (
        <div className="error-boundary" role="alert">
          <div className="error-boundary__content">
            <div className="error-boundary__icon">
              <AlertTriangle size={48} />
            </div>
            <h2>Something went wrong</h2>
            <p className="error-boundary__message">
              We&apos;re sorry, but an unexpected error occurred. Our team has been notified.
            </p>

            {process.env.NODE_ENV !== 'production' && this.state.error && (
              <details className="error-boundary__details">
                <summary>Error Details (Development)</summary>
                <pre className="error-boundary__stack">
                  {this.state.error.message}
                  {this.state.error.stack && `\n\n${this.state.error.stack}`}
                  {this.state.errorInfo?.componentStack && `\n\nComponent Stack:\n${this.state.errorInfo.componentStack}`}
                </pre>
              </details>
            )}

            <div className="error-boundary__actions">
              <button
                className="btn btn-primary"
                onClick={this.handleRetry}
              >
                <RefreshCw size={18} />
                <span>Try Again</span>
              </button>
              {process.env.NODE_ENV !== 'production' && (
                <button
                  className="btn btn-outline"
                  onClick={this.handleCopyError}
                >
                  <Bug size={18} />
                  <span>Copy Error</span>
                </button>
              )}
            </div>

            <p className="error-boundary__note">
              If the problem persists, please{' '}
              <a href="/contact" target="_blank" rel="noopener noreferrer">
                contact support
              </a>
              .
            </p>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

// Helper function to wrap any component with ErrorBoundary
export function withErrorBoundary(WrappedComponent, fallback) {
  return function WithErrorBoundary(props) {
    return (
      <ErrorBoundary fallback={fallback}>
        <WrappedComponent {...props} />
      </ErrorBoundary>
    )
  }
}

export default ErrorBoundary