import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import { needsAnswer } from '../lib/partners'

const PartnerContext = createContext(null)
const REFRESH_MS = 60_000 // how often new booking requests are looked for while the page is open

/** The signed-in partner's businesses, the one being managed, and its booking requests. */
export function PartnerProvider({ children }) {
  const [businesses, setBusinesses] = useState()
  const [destinations, setDestinations] = useState([])
  const [selectedId, setSelectedId] = useState(() => Number(sessionStorage.getItem('partner_business')) || null)
  const [inbox, setInbox] = useState({ id: null, bookings: undefined })
  const [error, setError] = useState('')
  const [errorStatus, setErrorStatus] = useState()

  const reload = useCallback(async () => {
    setError('')
    try {
      const [list, places] = await Promise.all([api.partnerBusinesses(), api.destinations()])
      setBusinesses(list)
      setDestinations(places)
    } catch (err) {
      setError(err.message)
      setErrorStatus(err.status)
    }
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { reload() }, [reload])

  const business = businesses?.find((b) => b.id === selectedId) ?? businesses?.[0]
  const id = business?.id

  const select = useCallback((next) => {
    sessionStorage.setItem('partner_business', next)
    setSelectedId(next)
  }, [])

  useEffect(() => {
    if (!id) return
    let live = true
    const load = () => api.partnerBookings(id)
      .then((bookings) => live && setInbox({ id, bookings }))
      // A failed refresh keeps the list that is already there
      .catch((err) => live && setInbox((x) => (x.id === id && x.bookings ? x : { id, error: err.message })))
    load()
    const timer = setInterval(() => { if (!document.hidden) load() }, REFRESH_MS)
    return () => { live = false; clearInterval(timer) }
  }, [id])

  const keep = useCallback((saved) => setInbox((x) => ({ ...x, bookings: x.bookings?.map((b) => (b.id === saved.id ? saved : b)) })), [])
  const reply = useCallback(async (id, payload) => keep(await api.replyBooking(id, payload)), [keep])
  const answerCancellation = useCallback(async (id, payload) => keep(await api.answerCancellation(id, payload)), [keep])

  const value = useMemo(() => {
    const current = inbox.id === id ? inbox : {} // never show another business's bookings while switching
    return {
      businesses, business, destinations, error, errorStatus, reload, select, reply, answerCancellation,
      bookings: current.bookings, bookingsError: current.error ?? '',
      waiting: (current.bookings ?? []).filter(needsAnswer).length,
    }
  }, [businesses, business, destinations, error, errorStatus, reload, select, reply, answerCancellation, inbox, id])
  return <PartnerContext.Provider value={value}>{children}</PartnerContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const usePartner = () => useContext(PartnerContext)
