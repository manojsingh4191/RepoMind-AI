/** @jsxImportSource react */
import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { api } from '../services/api'

const AuthContext = createContext(null)

const STORAGE_KEYS = {
  TOKEN: 'repomind_access_token',
  USER: 'repomind_user',
  REFRESH_TOKEN: 'repomind_refresh_token',
}

// A stored token is only valid if it is a non-empty string and not one of the
// corrupted literal values ("undefined" / "null") that end up in localStorage
// when setItem(key, undefined) is called.
function isValidToken(token) {
  return (
    typeof token === 'string' &&
    token.trim().length > 0 &&
    token !== 'undefined' &&
    token !== 'null'
  )
}

function isValidUser(userData) {
  return !!userData && typeof userData === 'object' && !Array.isArray(userData)
}

// Safely parse the stored user JSON. Returns null for missing / "undefined" /
// "null" / invalid JSON so the caller can remove the corrupted key instead of
// letting JSON.parse throw SyntaxError: "undefined" is not valid JSON.
function parseStoredUser(raw) {
  if (!raw || raw === 'undefined' || raw === 'null') return null
  try {
    const parsed = JSON.parse(raw)
    return isValidUser(parsed) ? parsed : null
  } catch {
    return null
  }
}

// Normalize the possible auth response shapes into { token, user }.
// Supports { token, user }, { data: { token, user } } and the legacy
// { data: { accessToken, user } } envelope.
function extractAuthPayload(response) {
  const body = response && typeof response === 'object' ? response : {}
  const payload = body.data && typeof body.data === 'object' ? body.data : body
  return {
    token: payload.token ?? payload.accessToken ?? null,
    user: isValidUser(payload.user) ? payload.user : null,
  }
}

// Extract the user object from GET /auth/me style responses: { data: { user } } or { user }
function extractUser(response) {
  const body = response && typeof response === 'object' ? response : {}
  if (body.data && typeof body.data === 'object' && isValidUser(body.data.user)) {
    return body.data.user
  }
  return isValidUser(body.user) ? body.user : null
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const loadStoredAuth = useCallback(() => {
    try {
      const rawToken = localStorage.getItem(STORAGE_KEYS.TOKEN)
      const rawUser = localStorage.getItem(STORAGE_KEYS.USER)

      const token = isValidToken(rawToken) ? rawToken : null
      const storedUser = parseStoredUser(rawUser)

      // Remove corrupted keys (missing / "undefined" / "null" / invalid JSON)
      // instead of crashing on JSON.parse
      if (!token) localStorage.removeItem(STORAGE_KEYS.TOKEN)
      if (!storedUser) localStorage.removeItem(STORAGE_KEYS.USER)

      if (token && storedUser) {
        api.setToken(token)
        setUser(storedUser)
      } else {
        api.setToken(null)
        setUser(null)
      }
    } catch (err) {
      console.error('Failed to load stored auth:', err)
      try {
        localStorage.removeItem(STORAGE_KEYS.TOKEN)
        localStorage.removeItem(STORAGE_KEYS.USER)
        localStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN)
      } catch {
        /* ignore storage errors */
      }
      api.setToken(null)
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  const clearAuth = useCallback(() => {
    localStorage.removeItem(STORAGE_KEYS.TOKEN)
    localStorage.removeItem(STORAGE_KEYS.USER)
    localStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN)
    api.setToken(null)
    setUser(null)
  }, [])

  const setAuth = useCallback(
    (accessToken, userData) => {
      const token = isValidToken(accessToken) ? accessToken : null

      // Never write JSON.stringify(undefined) (=> "undefined") into
      // localStorage — only persist when both values are valid.
      if (!token || !isValidUser(userData)) {
        clearAuth()
        return false
      }

      localStorage.setItem(STORAGE_KEYS.TOKEN, token)
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(userData))
      api.setToken(token)
      setUser(userData)
      return true
    },
    [clearAuth],
  )

  useEffect(() => {
    loadStoredAuth()
  }, [loadStoredAuth])

  const login = useCallback(async (email, password) => {
    setError(null)
    try {
      const response = await api.post('/auth/login', { email, password })
      // Check if email verification is required
      if (response.requiresOtpVerification) {
        return { success: false, requiresOtpVerification: true, email, error: response.message }
      }
      const { token, user: userData } = extractAuthPayload(response)
      if (!isValidToken(token) || !userData) {
        const message = 'Login failed: invalid server response'
        setError(message)
        return { success: false, error: message }
      }
      setAuth(token, userData)
      return { success: true }
    } catch (err) {
      const message = err.response?.data?.message || err.message || 'Login failed'
      setError(message)
      return { success: false, error: message }
    }
  }, [setAuth])

  const register = useCallback(async (email, name, password) => {
    setError(null)
    try {
      const response = await api.post('/auth/register', { email, name, password })
      // Check if OTP verification is required
      if (response.requiresOtpVerification) {
        return { success: true, requiresOtpVerification: true, email, user: response.user }
      }
      const { token, user: userData } = extractAuthPayload(response)
      if (!isValidToken(token) || !userData) {
        const message = 'Registration failed: invalid server response'
        setError(message)
        return { success: false, error: message }
      }
      setAuth(token, userData)
      return { success: true }
    } catch (err) {
      const message = err.response?.data?.message || err.message || 'Registration failed'
      setError(message)
      return { success: false, error: message }
    }
  }, [setAuth])

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout')
    } catch (err) {
      console.error('Logout error:', err)
    } finally {
      localStorage.removeItem(STORAGE_KEYS.TOKEN)
      localStorage.removeItem(STORAGE_KEYS.USER)
      localStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN)
      api.setToken(null)
      setUser(null)
    }
  }, [setUser])

  const refreshUser = useCallback(async () => {
    try {
      const response = await api.get('/auth/me')
      const userData = extractUser(response)
      if (!userData) throw new Error('Invalid user response')
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(userData))
      setUser(userData)
      return userData
    } catch (err) {
      if (err.response?.status === 401) {
        localStorage.removeItem(STORAGE_KEYS.TOKEN)
        localStorage.removeItem(STORAGE_KEYS.USER)
        localStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN)
        api.setToken(null)
        setUser(null)
      }
      throw err
    }
  }, [setUser])

  const loginWithGitHub = useCallback(() => {
    const apiUrl = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')
    window.location.href = `${apiUrl}/api/auth/github`
  }, [])

  const verifyOtp = useCallback(async (email, otp) => {
    setError(null)
    try {
      const response = await api.post('/auth/verify-otp', { email, otp })
      const { token, user: userData } = extractAuthPayload(response)
      if (!isValidToken(token) || !userData) {
        const message = 'OTP verification failed: invalid server response'
        setError(message)
        return { success: false, error: message }
      }
      setAuth(token, userData)
      return { success: true }
    } catch (err) {
      const message = err.response?.data?.message || err.message || 'OTP verification failed'
      setError(message)
      return { success: false, error: message }
    }
  }, [setAuth])

  const resendOtp = useCallback(async (email) => {
    setError(null)
    try {
      await api.post('/auth/resend-otp', { email })
      return { success: true }
    } catch (err) {
      const message = err.response?.data?.message || err.message || 'Failed to resend OTP'
      setError(message)
      return { success: false, error: message }
    }
  }, [])

  const handleGitHubCallback = useCallback(async (token, from = '/dashboard') => {
    setError(null)
    if (!isValidToken(token)) {
      window.location.href = '/login?error=oauth_failed'
      return
    }
    setLoading(true)
    try {
      api.setToken(token)
      const response = await api.get('/auth/me')
      const userData = extractUser(response)
      if (!userData) throw new Error('GitHub authentication failed')
      localStorage.setItem(STORAGE_KEYS.TOKEN, token)
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(userData))
      api.setToken(token)
      setUser(userData)
      window.location.href = from
    } catch (err) {
      const message = err.response?.data?.message || 'GitHub authentication failed'
      setError(message)
      localStorage.removeItem(STORAGE_KEYS.TOKEN)
      localStorage.removeItem(STORAGE_KEYS.USER)
      localStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN)
      api.setToken(null)
      setUser(null)
      window.location.href = '/login?error=oauth_failed'
    } finally {
      setLoading(false)
    }
  }, [])

  const value = {
    user,
    loading,
    error,
    login,
    register,
    logout,
    refreshUser,
    loginWithGitHub,
    handleGitHubCallback,
    verifyOtp,
    resendOtp,
    isAuthenticated: !!user,
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}