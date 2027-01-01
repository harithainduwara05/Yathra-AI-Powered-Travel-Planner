const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'
const TOKEN_KEY = 'jp_token'

// The login lives in a cookie without an end date: every tab shares it and the browser drops it when it closes.
// The backend never reads the cookie (it wants the Authorization header), so other sites cannot misuse it.
const cookie = (value, rest = '') => {
  document.cookie = `${TOKEN_KEY}=${value}; path=/; SameSite=Strict${window.location.protocol === 'https:' ? '; Secure' : ''}${rest}`
}
export const tokenStore = {
  get: () => document.cookie.split('; ').find((c) => c.startsWith(`${TOKEN_KEY}=`))?.slice(TOKEN_KEY.length + 1) || null,
  set: (t) => cookie(t),
  clear: () => cookie('', '; max-age=0'),
}
/** Left by a Google login when the account waits to be deleted (backend/app/routers/google_auth.py). */
export const keepCookie = {
  get: () => document.cookie.split('; ').find((c) => c.startsWith('jp_keep='))?.slice(8) || null,
  clear: () => { document.cookie = 'jp_keep=; path=/; SameSite=Strict; max-age=0' },
}
localStorage.removeItem(TOKEN_KEY) // logins saved by earlier versions outlived the browser

// Called when the server no longer accepts the saved login (see AuthContext)
let sessionExpired = () => {}
export const onSessionExpired = (fn) => { sessionExpired = fn }

/** Full address of a photo served by the backend: a partner upload ('/uploads/…') or a Google photo ('/api/places/photo…'). */
export const mediaUrl = (path) => (path?.startsWith('/uploads/') || path?.startsWith('/api/') ? `${API_URL}${path}` : path)

/** Opens Google's login; it comes back logged in, on `page` or the dashboard of the role. */
export function continueWithGoogle(role, page = '') {
  window.location.assign(`${API_URL}/api/auth/google/start?${new URLSearchParams({ role, page, site: window.location.origin })}`)
}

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
      sessionExpired(data?.detail)
    }
    let msg = data?.detail ?? `Request failed (${res.status})`
    // FastAPI validation errors come back as a list
    if (Array.isArray(msg)) msg = msg.map((e) => e.msg).join(', ')
    else if (typeof msg === 'object') msg = msg.message // more than a message, see err.data
    const err = new Error(msg)
    err.status = res.status
    err.data = data?.detail
    throw err
  }
  return data
}

export const api = {
  /** Emails a sign-up code. `required: false` = the server needs none. */
  sendEmailCode: (email) => request('/api/auth/email-code', { method: 'POST', body: { email } }),
  forgotPassword: (email) => request('/api/auth/forgot-password', { method: 'POST', body: { email } }),
  verifyResetCode: (email, code) => request('/api/auth/forgot-password/verify', { method: 'POST', body: { email, code } }),
  resetPassword: (payload) => request('/api/auth/forgot-password/reset', { method: 'POST', body: payload }),
  register: (payload) => request('/api/auth/register', { method: 'POST', body: payload }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: payload }),
  me: () => request('/api/auth/me', { auth: true }),

  profile: () => request('/api/profile', { auth: true }),
  updateProfile: (payload) => request('/api/profile', { method: 'PATCH', body: payload, auth: true }),
  uploadProfilePhoto: (photo) => {
    const body = new FormData()
    body.append('file', photo, 'photo.jpg')
    return request('/api/profile/photo', { method: 'POST', body, auth: true })
  },
  removeProfilePhoto: () => request('/api/profile/photo', { method: 'DELETE', auth: true }),
  savePreferences: (payload) => request('/api/profile/preferences', { method: 'PUT', body: payload, auth: true }),
  /** Ends every login of the account; the new token keeps this browser logged in. */
  changePassword: async (payload) => {
    const { access_token } = await request('/api/profile/password', { method: 'POST', body: payload, auth: true })
    tokenStore.set(access_token)
  },

  trips: () => request('/api/trips', { auth: true }),
  trip: (id) => request(`/api/trips/${id}`, { auth: true }),
  createTrip: (payload) => request('/api/trips', { method: 'POST', body: payload, auth: true }),
  updateTrip: (id, payload) => request(`/api/trips/${id}`, { method: 'PUT', body: payload, auth: true }),
  deleteTrip: (id) => request(`/api/trips/${id}`, { method: 'DELETE', auth: true }),
  planTrip: (id, options = {}) => request(`/api/trips/${id}/plan`, { method: 'POST', body: options, auth: true }),
  planChanges: (id) => request(`/api/trips/${id}/plan/changes`, { auth: true }),
  keepPlan: (id) => request(`/api/trips/${id}/plan/keep`, { method: 'POST', auth: true }),
  planUsage: () => request('/api/trips/plan-usage', { auth: true }),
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
  /** Cancels a request at once; asks the partner when they had accepted it. */
  cancelBooking: (id, reason = '') => request(`/api/bookings/${id}/cancel`, { method: 'POST', body: { reason }, auth: true }),
  reviewBooking: (id, payload) => request(`/api/bookings/${id}/review`, { method: 'PUT', body: payload, auth: true }),

  notifications: () => request('/api/notifications', { auth: true }),
  /** Marks this notification and all older ones as seen. */
  readNotifications: (id) => request(`/api/notifications/read?up_to=${id}`, { method: 'POST', auth: true }),

  sendDeleteCode: () => request('/api/profile/delete/code', { method: 'POST', auth: true }),
  /** The right code gives a `delete_token`. Nothing is deleted yet. */
  verifyDeleteCode: (code) => request('/api/profile/delete/verify', { method: 'POST', body: { code }, auth: true }),
  /** Ends every login, also this one. Gives `closes_at`. */
  deleteAccount: (delete_token) => request('/api/profile/delete', { method: 'POST', body: { delete_token }, auth: true }),
  /** For an account that waits to be deleted; the token comes from logging in. */
  keepOffer: (keep_token) => request('/api/auth/keep/offer', { method: 'POST', body: { keep_token } }),
  sendKeepCode: (keep_token) => request('/api/auth/keep/code', { method: 'POST', body: { keep_token } }),
  keepAccount: (keep_token, code) => request('/api/auth/keep', { method: 'POST', body: { keep_token, code } }),

  chatUsage: () => request('/api/chat/usage', { auth: true }),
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
  answerCancellation: (id, payload) => request(`/api/partners/bookings/${id}/cancellation`, { method: 'POST', body: payload, auth: true }),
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
