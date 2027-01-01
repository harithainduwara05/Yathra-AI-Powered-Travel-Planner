import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { isOutage } from '../components/errors/codes'
import { api, onSessionExpired, tokenStore } from '../lib/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(() => Boolean(tokenStore.get()))

  const [expired, setExpired] = useState(false) // logged out by the server, not by the user: true, or the reason to show
  const [outage, setOutage] = useState(null) // status when the saved login could not be checked

  useEffect(() => {
    onSessionExpired((reason = '') => {
      setExpired(reason && !reason.startsWith('Invalid') ? reason : true)
      setUser(null) // ProtectedRoute then sends them to the login page
    })
    return () => onSessionExpired(() => {})
  }, [])

  // Restore the session on page load if a token is saved. An expired login is cleared in lib/api.js;
  // when the server is down it is kept, and ProtectedRoute shows the error page with "Try again".
  const restore = useCallback(() => {
    if (!tokenStore.get()) return
    api
      .me()
      .then((me) => { setUser(me); setOutage(null) })
      .catch((err) => setOutage(isOutage(err.status) ? err.status : null))
      .finally(() => setLoading(false))
  }, [])
  useEffect(restore, [restore])

  const login = useCallback(async (email, password, role = 'traveller') => {
    const { access_token, user } = await api.login({ email, password, role })
    tokenStore.set(access_token)
    setExpired(false)
    setUser(user)
    return user
  }, [])

  const register = useCallback(async (full_name, email, password, role = 'traveller', code = undefined) => {
    const { access_token, user } = await api.register({ full_name, email, password, role, code })
    tokenStore.set(access_token)
    setExpired(false)
    setUser(user)
    return user
  }, [])

  /** Logs in to an account that was waiting to be deleted. */
  const keepAccount = useCallback(async (keepToken, code) => {
    const { access_token, user } = await api.keepAccount(keepToken, code)
    tokenStore.set(access_token)
    setExpired(false)
    setUser(user)
  }, [])

  /** `reason` is shown on the login page. Buttons pass their click event, which is no reason. */
  const logout = useCallback((reason) => {
    tokenStore.clear()
    setExpired(typeof reason === 'string' ? reason : false)
    setUser(null)
  }, [])

  const isTraveller = user?.role === 'traveller'
  const isPartner = user?.role === 'partner'

  return (
    <AuthContext.Provider value={{ user, setUser, loading, expired, outage, restore, isTraveller, isPartner, login, register, keepAccount, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext)
