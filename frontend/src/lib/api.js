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

// Called when the server no longer accepts the saved login (see AuthContext)
let sessionExpired = () => {}
export const onSessionExpired = (fn) => { sessionExpired = fn }

/** Full address of a photo served by the backend: a partner upload ('/uploads/…') or a Google photo ('/api/places/photo…'). */
export const mediaUrl = (path) => (path?.startsWith('/uploads/') || path?.startsWith('/api/') ? `${API_URL}${path}` : path)

async function request(path, { method = 'GET', body, auth = false } = {}) {
  const isForm = body instanceof FormData // the browser sets the content type of file uploads itself
  const headers = isForm ? {} : { 'Content-Type': 'application/json' }
  const token = auth ? tokenStore.get() : null
  if (auth) {
    if (token) headers.Authorization = `Bearer ${token}`
  }

  let res
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: isForm ? body : body ? JSON.stringify(body) : undefined,
    })
  } catch {
    const err = new Error('Cannot reach the server. Check your connection and try again.')
    err.status = 0 // no answer at all
    throw err
  }

  const data = await res.json().catch(() => null)
  if (!res.ok) {
    // Only for the login still in use: a late answer to an old one must not end a new session
    if (res.status === 401 && token && token === tokenStore.get()) {
      tokenStore.clear()
      sessionExpired()
    }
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
  nearbyPlaces: (id) => request(`/api/trips/${id}/nearby`, { auth: true }),

  partnerPlace: (businessId, { start, end, guests } = {}) => {
    const q = new URLSearchParams()
    if (start) q.set('start', start)
    if (end) q.set('end', end)
    if (guests) q.set('guests', guests)
    return request(`/api/places/partners/${businessId}${q.size ? `?${q}` : ''}`, { auth: true })
  },
  googlePlace: (placeId) => request(`/api/places/google/${encodeURIComponent(placeId)}`, { auth: true }),

  myBookings: () => request('/api/bookings', { auth: true }),
  requestBooking: (payload) => request('/api/bookings', { method: 'POST', body: payload, auth: true }),
  cancelBooking: (id) => request(`/api/bookings/${id}/cancel`, { method: 'POST', auth: true }),
  reviewBooking: (id, payload) => request(`/api/bookings/${id}/review`, { method: 'PUT', body: payload, auth: true }),

  chat: (payload) => request('/api/chat', { method: 'POST', body: payload, auth: true }),

  partnerBusinesses: () => request('/api/partners/businesses', { auth: true }),
  createBusiness: (payload) => request('/api/partners/businesses', { method: 'POST', body: payload, auth: true }),
  updateBusiness: (id, payload) => request(`/api/partners/businesses/${id}`, { method: 'PUT', body: payload, auth: true }),
  createService: (businessId, payload) => request(`/api/partners/businesses/${businessId}/services`, { method: 'POST', body: payload, auth: true }),
  updateService: (id, payload) => request(`/api/partners/services/${id}`, { method: 'PUT', body: payload, auth: true }),
  deleteService: (id) => request(`/api/partners/services/${id}`, { method: 'DELETE', auth: true }),
  blockDates: (serviceId, payload) => request(`/api/partners/services/${serviceId}/blocks`, { method: 'POST', body: payload, auth: true }),
  unblockDates: (id) => request(`/api/partners/blocks/${id}`, { method: 'DELETE', auth: true }),
  partnerBookings: (businessId) => request(`/api/partners/businesses/${businessId}/bookings`, { auth: true }),
  replyBooking: (id, payload) => request(`/api/partners/bookings/${id}/reply`, { method: 'POST', body: payload, auth: true }),
  partnerReviews: (businessId) => request(`/api/partners/businesses/${businessId}/reviews`, { auth: true }),
  uploadPartnerImage: (file) => {
    const body = new FormData()
    body.append('file', file)
    return request('/api/partners/images', { method: 'POST', body, auth: true })
  },

  destinations: () => request('/api/destinations'),
  weather: (slug) => request(`/api/weather/${slug}`),
  /** slugs: comma-separated destination slugs; empty = all of Sri Lanka */
  travelAlerts: (slugs = '') => request(`/api/news/alerts?destinations=${encodeURIComponent(slugs)}`, { auth: true }),
}
