import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api, tokenStore } from '../lib/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(() => Boolean(tokenStore.get()))

  // Restore the session on page load if a token is saved
  useEffect(() => {
    if (!tokenStore.get()) return
    api
      .me()
      .then(setUser)
      .catch(() => tokenStore.clear())
      .finally(() => setLoading(false))
  }, [])

  const login = useCallback(async (email, password, remember = true, role = 'traveller') => {
    const { access_token, user } = await api.login({ email, password, role })
    tokenStore.set(access_token, remember)
    setUser(user)
    return user
  }, [])

  const register = useCallback(async (full_name, email, password, role = 'traveller') => {
    const { access_token, user } = await api.register({ full_name, email, password, role })
    tokenStore.set(access_token)
    setUser(user)
    return user
  }, [])

  const logout = useCallback(() => {
    tokenStore.clear()
    setUser(null)
  }, [])

  const isTraveller = user?.role === 'traveller'
  const isPartner = user?.role === 'partner'

  return (
    <AuthContext.Provider value={{ user, setUser, loading, isTraveller, isPartner, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext)
