import { useState, useEffect, useCallback } from 'react'
import { useNavigate, Link, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Mail, Lock, AlertCircle, CheckCircle, Loader2, Eye, EyeOff, Clock, RotateCcw, Shield } from 'lucide-react'
import './Login.css'

export default function Login() {
  const [isRegister, setIsRegister] = useState(false)
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  })
  const [otp, setOtp] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  // OTP verification state
  const [showOtpStep, setShowOtpStep] = useState(false)
  const [otpEmail, setOtpEmail] = useState('')
  const [resendCooldown, setResendCooldown] = useState(0)

  const { login, register, loginWithGitHub, handleGitHubCallback, verifyOtp, resendOtp } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const from = location.state?.from?.pathname || '/dashboard'

  // Handle GitHub OAuth callback with token in URL
  useEffect(() => {
    const searchParams = new URLSearchParams(location.search)
    const token = searchParams.get('token')
    const errorParam = searchParams.get('error')

    if (token) {
      window.history.replaceState({}, document.title, window.location.pathname)
      handleGitHubCallback(token, from)
    } else if (errorParam) {
      window.history.replaceState({}, document.title, window.location.pathname)
      if (errorParam === 'oauth_failed') {
        setError('GitHub authentication failed. Please try again.')
      } else if (errorParam === 'oauth_not_configured') {
        setError('GitHub sign-in is not configured on the server yet. Please sign in with email and password.')
      } else {
        setError('Authentication error occurred.')
      }
    }
  }, [location, handleGitHubCallback, from])

  // Resend cooldown timer
  useEffect(() => {
    if (resendCooldown > 0) {
      const timer = setInterval(() => {
        setResendCooldown(prev => {
          if (prev <= 1) {
            clearInterval(timer)
            return 0
          }
          return prev - 1
        })
      }, 1000)
      return () => clearInterval(timer)
    }
  }, [resendCooldown])

  const validateForm = () => {
    if (!formData.email || !formData.password) {
      return 'Please fill in all required fields'
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      return 'Please enter a valid email address'
    }
    if (formData.password.length < 8) {
      return 'Password must be at least 8 characters'
    }
    if (isRegister) {
      if (!formData.name || formData.name.length < 2) {
        return 'Name must be at least 2 characters'
      }
      if (formData.password !== formData.confirmPassword) {
        return 'Passwords do not match'
      }
    }
    return null
  }

  const validateOtp = () => {
    if (!otp) {
      return 'Please enter the OTP'
    }
    if (!/^\d{6}$/.test(otp)) {
      return 'OTP must be 6 digits'
    }
    return null
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')

    if (showOtpStep) {
      const otpError = validateOtp()
      if (otpError) {
        setError(otpError)
        return
      }
    } else {
      const validationError = validateForm()
      if (validationError) {
        setError(validationError)
        return
      }
    }

    setLoading(true)

    try {
      let result
      if (showOtpStep) {
        result = await verifyOtp(otpEmail, otp)
      } else if (isRegister) {
        result = await register(formData.email, formData.name, formData.password)
      } else {
        result = await login(formData.email, formData.password)
      }

      if (result.success) {
        if (result.requiresOtpVerification) {
          setShowOtpStep(true)
          setOtpEmail(result.email)
          setOtp('')
          setSuccess('We\'ve sent a 6-digit OTP to your email. Please enter it below.')
        } else {
          setSuccess(isRegister ? 'Account created successfully! Redirecting...' : 'Welcome back! Redirecting...')
          setTimeout(() => navigate(from, { replace: true }), 1000)
        }
      } else {
        if (result.requiresOtpVerification) {
          setShowOtpStep(true)
          setOtpEmail(result.email)
          setOtp('')
          setError(result.error)
        } else {
          setError(result.error)
        }
      }
    } catch (err) {
      setError(err.message || 'An unexpected error occurred')
    } finally {
      setLoading(false)
    }
  }

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || loading) return
    setLoading(true)
    setError('')
    try {
      const result = await resendOtp(otpEmail)
      if (result.success) {
        setResendCooldown(60)
        setSuccess('A new OTP has been sent to your email.')
      } else {
        setError(result.error)
      }
    } catch (err) {
      setError(err.message || 'Failed to resend OTP')
    } finally {
      setLoading(false)
    }
  }

  const handleBackToLogin = () => {
    setShowOtpStep(false)
    setOtp('')
    setOtpEmail('')
    setError('')
    setSuccess('')
    setResendCooldown(0)
  }

  const handleGitHubLogin = () => {
    loginWithGitHub()
  }

  const handleChange = (e) => {
    const { name, value } = e.target
    setFormData(prev => ({ ...prev, [name]: value }))
  }

  const handleOtpChange = (e) => {
    const value = e.target.value.replace(/\D/g, '').slice(0, 6)
    setOtp(value)
  }

  const toggleMode = () => {
    setIsRegister(!isRegister)
    setError('')
    setSuccess('')
    setShowPassword(false)
    setShowConfirmPassword(false)
    setShowOtpStep(false)
    setOtp('')
    setOtpEmail('')
  }

  const togglePasswordVisibility = (field) => {
    if (field === 'password') setShowPassword(!showPassword)
    else if (field === 'confirmPassword') setShowConfirmPassword(!showConfirmPassword)
  }

  return (
    <div className="login-page">
      <div className="login-background">
        <div className="login-gradient" />
        <div className="login-grid" />
      </div>

      <div className="login-container">
        <div className="login-card">
          <div className="login-header">
            <Link to="/" className="login-brand" aria-label="RepoMind AI Home">
              <svg className="brand-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                <circle cx="16" cy="16" r="14" stroke="currentColor" strokeWidth="2" />
                <path d="M10 16c0-3.3 2.7-6 6-6s6 2.7 6 6-2.7 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M16 10v12M10 16h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.6" />
              </svg>
              <span>RepoMind AI</span>
            </Link>
            <h1>{showOtpStep ? 'Verify Your Email' : (isRegister ? 'Create your account' : 'Welcome back')}</h1>
            <p className="subtitle">
              {showOtpStep
                ? `Enter the 6-digit code sent to ${otpEmail}`
                : (isRegister
                    ? 'Start understanding your codebase with AI-powered intelligence'
                    : 'Sign in to continue to your dashboard')}
            </p>
          </div>

          {error && (
            <div className="alert alert-error" role="alert">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="alert alert-success" role="status">
              <CheckCircle size={16} />
              <span>{success}</span>
            </div>
          )}

          {showOtpStep ? (
            <form onSubmit={handleSubmit} className="login-form" noValidate>
              <div className="otp-info">
                <Shield size={20} />
                <div>
                  <strong>Verify your email</strong>
                  <p>We sent a 6-digit code to <strong>{otpEmail}</strong></p>
                </div>
              </div>

              <div className="form-group otp-group">
                <label htmlFor="otp">Enter OTP</label>
                <div className="input-wrapper otp-wrapper">
                  <Shield size={18} className="input-icon" />
                  <input
                    type="text"
                    id="otp"
                    name="otp"
                    value={otp}
                    onChange={handleOtpChange}
                    placeholder="000000"
                    autoComplete="one-time-code"
                    required
                    disabled={loading}
                    maxLength={6}
                    inputMode="numeric"
                  />
                </div>
                <p className="field-hint">Enter the 6-digit code from your email</p>
              </div>

              <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 size={18} className="spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  'Verify OTP'
                )}
              </button>

              <div className="resend-otp">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={handleResendOtp}
                  disabled={resendCooldown > 0 || loading}
                >
                  {resendCooldown > 0 ? (
                    <>
                      <Clock size={14} />
                      Resend OTP in {resendCooldown}s
                    </>
                  ) : (
                    <>
                      <RotateCcw size={14} />
                      Resend OTP
                    </>
                  )}
                </button>
              </div>

              <button
                type="button"
                className="btn btn-ghost btn-full back-button"
                onClick={handleBackToLogin}
                disabled={loading}
              >
                <span>← Back to Sign In</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="login-form" noValidate>
              {isRegister && (
                <div className="form-group">
                  <label htmlFor="name">Full Name</label>
                  <div className="input-wrapper">
                    <Mail size={18} className="input-icon" />
                    <input
                      type="text"
                      id="name"
                      name="name"
                      value={formData.name}
                      onChange={handleChange}
                      placeholder="John Doe"
                      autoComplete="name"
                      disabled={loading}
                    />
                  </div>
                </div>
              )}

              <div className="form-group">
                <label htmlFor="email">Email</label>
                <div className="input-wrapper">
                  <Mail size={18} className="input-icon" />
                  <input
                    type="email"
                    id="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                    disabled={loading}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="password">Password</label>
                <div className="input-wrapper">
                  <Lock size={18} className="input-icon" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="password"
                    name="password"
                    value={formData.password}
                    onChange={handleChange}
                    placeholder="••••••••"
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                    required
                    disabled={loading}
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => togglePasswordVisibility('password')}
                    disabled={loading}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {isRegister && (
                <div className="form-group">
                  <label htmlFor="confirmPassword">Confirm Password</label>
                  <div className="input-wrapper">
                    <Lock size={18} className="input-icon" />
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      id="confirmPassword"
                      name="confirmPassword"
                      value={formData.confirmPassword}
                      onChange={handleChange}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      required
                      disabled={loading}
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => togglePasswordVisibility('confirmPassword')}
                      disabled={loading}
                      aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                    >
                      {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
              )}

              <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 size={18} className="spin" />
                    <span>{isRegister ? 'Creating account...' : 'Signing in...'}</span>
                  </>
                ) : (
                  isRegister ? 'Create Account' : 'Sign In'
                )}
              </button>
            </form>
          )}

          <div className="divider">
            <span>or continue with</span>
          </div>

          <button
            type="button"
            className="btn btn-github btn-full"
            onClick={handleGitHubLogin}
            disabled={loading}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 0C5.374 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0112 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z"/>
            </svg>
            <span>Continue with GitHub</span>
          </button>

          <p className="switch-mode">
            {isRegister ? 'Already have an account?' : "Don't have an account?"}{' '}
            <button type="button" onClick={toggleMode} className="link-button">
              {isRegister ? 'Sign In' : 'Create Account'}
            </button>
          </p>
        </div>

        <div className="login-footer">
          <p>AI-Powered Codebase Intelligence &amp; Automated PR Reviewer</p>
        </div>
      </div>
    </div>
  )
}