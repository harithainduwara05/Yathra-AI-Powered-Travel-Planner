import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api } from '../lib/api'

const ProfileContext = createContext(null)

/**
 * Loads what every signed-in page needs once: the user's preferences
 * (null until onboarding is done) and the destination catalogue.
 */
export function ProfileProvider({ children }) {
  const [preferences, setPreferences] = useState(undefined) // undefined = still loading
  const [closesAt, setClosesAt] = useState(null) // the account is being closed
  const [destinations, setDestinations] = useState([])
  const [error, setError] = useState('')
  const [errorStatus, setErrorStatus] = useState()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    Promise.all([api.profile(), api.destinations()])
      .then(([profile, dests]) => {
        setPreferences(profile.preferences)
        setClosesAt(profile.closes_at)
        setDestinations(dests)
      })
      .catch((err) => { setError(err.message); setErrorStatus(err.status) })
  }, [attempt])

  const retry = useCallback(() => {
    setError('')
    setAttempt((n) => n + 1)
  }, [])

  const savePreferences = useCallback(async (prefs) => {
    const saved = await api.savePreferences(prefs)
    setPreferences(saved)
    return saved
  }, [])

  const placeBySlug = useCallback((slug) => destinations.find((d) => d.slug === slug), [destinations])

  return (
    <ProfileContext.Provider value={{ preferences, destinations, placeBySlug, savePreferences, closesAt, setClosesAt, error, errorStatus, retry }}>
      {children}
    </ProfileContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useProfile = () => useContext(ProfileContext)
