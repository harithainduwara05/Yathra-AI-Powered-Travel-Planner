import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api, onSessionExpired, tokenStore } from '../lib/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(() => Boolean(tokenStore.get()))

  const [expired, setExpired] = useState(false) // logged out by the server, not by the user

  useEffect(() => {
    onSessionExpired(() => {
      setExpired(true)
      setUser(null) // ProtectedRoute then sends them to the login page
    })
    return () => onSessionExpired(() => {})
  }, [])

  // Restore the session on page load if a token is saved.
  useEffect(() => {
    if (!tokenStore.get()) return
    api
      .me()
      .then(setUser)
      .catch(() => {}) // an expired login is cleared in lib/api.js; if the server is down, keep it for the next try
      .finally(() => setLoading(false))
  }, [])

  const login = useCallback(async (email, password, remember = true, role = 'traveller') => {
    const { access_token, user } = await api.login({ email, password, role })
    tokenStore.set(access_token, remember)
    setExpired(false)
    setUser(user)
    return user
  }, [])

  const register = useCallback(async (full_name, email, password, role = 'traveller') => {
    const { access_token, user } = await api.register({ full_name, email, password, role })
    tokenStore.set(access_token)
    setExpired(false)
    setUser(user)
    return user
  }, [])

  const logout = useCallback(() => {
    tokenStore.clear()
    setExpired(false)
    setUser(null)
  }, [])

  const isTraveller = user?.role === 'traveller'
  const isPartner = user?.role === 'partner'

  return (
    <AuthContext.Provider value={{ user, setUser, loading, expired, isTraveller, isPartner, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext)
