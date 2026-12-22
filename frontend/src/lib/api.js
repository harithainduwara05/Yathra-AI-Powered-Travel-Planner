const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'
const TOKEN_KEY = 'jp_token'

// "Remember me" keeps the token in localStorage; otherwise it lives only for this browser session.
export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(TOKEN_KEY),
  set: (t, remember = true) => {
    tokenStore.clear()
    ;(remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, t)
  },
  clear: () => {
    localStorage.removeItem(TOKEN_KEY)
    sessionStorage.removeItem(TOKEN_KEY)
  },
}

async function request(path, { method = 'GET', body, auth = false } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (auth) {
    const token = tokenStore.get()
    if (token) headers.Authorization = `Bearer ${token}`
  }

  let res
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new Error('Cannot reach the server. Is the backend running?')
  }

  const data = await res.json().catch(() => null)
  if (!res.ok) {
    let msg = data?.detail ?? `Request failed (${res.status})`
    // FastAPI validation errors come back as a list
    if (Array.isArray(msg)) msg = msg.map((e) => e.msg).join(', ')
    const err = new Error(msg)
    err.status = res.status
    throw err
  }
  return data
}

export const api = {
  register: (payload) => request('/api/auth/register', { method: 'POST', body: payload }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: payload }),
  me: () => request('/api/auth/me', { auth: true }),

  profile: () => request('/api/profile', { auth: true }),
  updateProfile: (payload) => request('/api/profile', { method: 'PATCH', body: payload, auth: true }),
  savePreferences: (payload) => request('/api/profile/preferences', { method: 'PUT', body: payload, auth: true }),
  changePassword: (payload) => request('/api/profile/password', { method: 'POST', body: payload, auth: true }),

  trips: () => request('/api/trips', { auth: true }),
  trip: (id) => request(`/api/trips/${id}`, { auth: true }),
  createTrip: (payload) => request('/api/trips', { method: 'POST', body: payload, auth: true }),
  updateTrip: (id, payload) => request(`/api/trips/${id}`, { method: 'PUT', body: payload, auth: true }),
  deleteTrip: (id) => request(`/api/trips/${id}`, { method: 'DELETE', auth: true }),
  planTrip: (id, options = {}) => request(`/api/trips/${id}/plan`, { method: 'POST', body: options, auth: true }),
  savedPlan: (id) => request(`/api/trips/${id}/plan`, { auth: true }),

  chat: (payload) => request('/api/chat', { method: 'POST', body: payload, auth: true }),

  destinations: () => request('/api/destinations'),
  weather: (slug) => request(`/api/weather/${slug}`),
}
