const API_BASE = `${(import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')}/api`

let authToken = null
let onUnauthorized = null // Callback for 401 handling

function getHeaders() {
  const headers = {
    'Content-Type': 'application/json',
  }

  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`
  }

  return headers
}

// Set the unauthorized callback (called from AuthProvider)
export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler
}

async function handleResponse(response) {
  const contentType = response.headers.get('content-type')
  const isJson = contentType?.includes('application/json')
  const data = isJson ? await response.json() : await response.text()

  if (!response.ok) {
    const error = new Error(data?.message || `HTTP ${response.status}`)
    error.status = response.status
    error.response = { data, status: response.status }

    // Only trigger automatic app logout on 401 if the failing endpoint is
    // /auth/me (RepoMind JWT session invalid) or the error explicitly states
    // the session is invalid. Do NOT log out for /repos/ endpoints — those
    // 401s/403s are GitHub token expiry or rate limits, not our session.
    if (response.status === 401 && onUnauthorized) {
      const endpointIsAuthMe = response.url && response.url.includes('/auth/me')
      const errorMsg = (data?.message || '').toLowerCase()
      const sessionInvalid =
        errorMsg.includes('session') ||
        errorMsg.includes('jwt') ||
        errorMsg.includes('token expired') ||
        errorMsg.includes('unauthorized')
      if (endpointIsAuthMe || sessionInvalid) {
        onUnauthorized()
      }
    }

    throw error
  }

  return data
}

export const api = {
  setToken(token) {
    authToken = token
  },

  getToken() {
    return authToken
  },

  async request(endpoint, options = {}) {
    const url = `${API_BASE}${endpoint}`
    const config = {
      headers: getHeaders(),
      credentials: 'include',
      ...options,
    }

    if (options.body && typeof options.body === 'object') {
      config.body = JSON.stringify(options.body)
    }

    const response = await fetch(url, config)
    return handleResponse(response)
  },

  get(endpoint) {
    return this.request(endpoint, { method: 'GET' })
  },

  post(endpoint, body) {
    return this.request(endpoint, { method: 'POST', body })
  },

  patch(endpoint, body) {
    return this.request(endpoint, { method: 'PATCH', body })
  },

  put(endpoint, body) {
    return this.request(endpoint, { method: 'PUT', body })
  },

  delete(endpoint) {
    return this.request(endpoint, { method: 'DELETE' })
  },
}

export default api