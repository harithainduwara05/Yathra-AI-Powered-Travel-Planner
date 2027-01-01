import { useCallback, useEffect, useState } from 'react'
import { CalendarCheck, CalendarDays, ChevronRight, Hourglass, MessageSquareQuote, Search, Star, Users, Wallet } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { Alert } from '../../components/AuthLayout'
import PlaceDrawer from '../../components/places/PlaceDrawer'
import ReviewForm from '../../components/places/ReviewForm'
import { Stars } from '../../components/places/Stars'
import Button from '../../components/ui/Button'
import { Textarea } from '../../components/ui/Field'
import GlassCard from '../../components/ui/GlassCard'
import { ErrorState, PageHeader, Spinner } from '../../components/ui/States'
import { api } from '../../lib/api'
import { MY_BOOKING_STATUS } from '../../lib/places'
import { formatLKR, formatRange, formatTime, todayISO } from '../../lib/travel'

const REFRESH_MS = 30_000 // how often answers are looked for while the page is open

function BookingItem({ booking: b, marked, onChange, onOpen }) {
  const [rating, setRating] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reason, setReason] = useState('')
  const st = MY_BOOKING_STATUS[b.status]
  const asked = b.cancellation
  const canCancel = asked?.status !== 'open' && ['pending', 'accepted'].includes(b.status) && b.start_date > todayISO()

  async function cancel() {
    setBusy(true)
    setError('')
    try {
      onChange(await api.cancelBooking(b.id, reason))
      setConfirm(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassCard as="li" strong id={`booking-${b.id}`} className={`scroll-mt-28 p-5 ${marked ? 'ring-2 ring-brand-500' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <button type="button" onClick={() => onOpen(b)} className="group inline-flex items-center gap-1 text-left font-extrabold text-ink hover:text-brand-700">
            {b.business_name}<ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
          </button>
          <p className="text-sm text-ink-soft">{b.service_name}</p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${st.cls}`}>{st.label}</span>
      </div>
      <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-ink-soft">
        <div className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-ink-muted" /><dt className="sr-only">Dates</dt><dd>{formatRange(b.start_date, b.end_date)}</dd></div>
        <div className="flex items-center gap-1.5"><Users className="h-4 w-4 text-ink-muted" /><dt className="sr-only">Guests</dt><dd>{b.guests} guest{b.guests > 1 ? 's' : ''}</dd></div>
        <div className="flex items-center gap-1.5"><Wallet className="h-4 w-4 text-ink-muted" /><dt className="sr-only">Total</dt><dd className="font-bold text-ink">{formatLKR(b.total_lkr)}</dd></div>
      </dl>
      {b.reply && (
        <p className="mt-3 flex gap-2 rounded-2xl bg-white/70 px-3.5 py-2.5 text-sm text-ink-soft">
          <MessageSquareQuote className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /><span className="min-w-0 whitespace-pre-line break-words"><b className="text-ink">{b.status === 'declined' ? 'Reason' : b.business_name}:</b> {b.reply}</span>
        </p>
      )}
      {b.reply_by && <p className="mt-3 flex items-center gap-1.5 text-sm text-ink-soft"><Hourglass className="h-4 w-4 shrink-0 text-amber-600" />{b.business_name} has until {formatTime(b.reply_by)} to answer. After that the request is cancelled by itself.</p>}
      {b.status === 'expired' && <p className="mt-3 text-sm text-ink-soft">{b.business_name} did not answer in time, so this request was cancelled.</p>}
      {asked?.status === 'open' && b.end_date >= todayISO() && <p role="status" className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-sm text-amber-900">You asked to cancel. Your booking stays in place until {b.business_name} agrees.</p>}
      {asked?.status === 'refused' && b.status === 'accepted' && <p className="mt-3 break-words rounded-2xl border border-rose-200 bg-rose-50/90 px-3.5 py-2.5 text-sm text-rose-800">{b.business_name} did not agree to cancel. <b>Reason:</b> {asked.reply}</p>}
      {asked?.status === 'approved' && asked.reply && <p className="mt-3 break-words text-sm text-ink-soft"><b className="text-ink">{b.business_name}:</b> {asked.reply}</p>}
      {['declined', 'expired'].includes(b.status) && (
        <div className="mt-4"><Button size="sm" variant="outline" to={b.trip_id ? `/dashboard/trips/${b.trip_id}` : '/dashboard/trips'}><Search className="h-4 w-4" />Find another place</Button></div>
      )}
      {error && <div className="mt-3"><Alert>{error}</Alert></div>}

      {b.reviewable && (
        <div className="mt-4 border-t border-ink/5 pt-4">
          {b.review_rating && !rating ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-sm text-ink-soft">Your review <Stars value={b.review_rating} /></p>
              <button type="button" onClick={() => setRating(true)} className="text-sm font-bold text-brand-700 hover:underline">Edit</button>
            </div>
          ) : rating ? (
            <ReviewForm
              bookingId={b.id} review={b.review_rating ? { rating: b.review_rating, comment: b.review_comment } : null}
              onSaved={(out) => { onChange(out); setRating(false) }}
            />
          ) : (
            <Button size="sm" onClick={() => setRating(true)}><Star className="h-4 w-4" />Rate your stay</Button>
          )}
        </div>
      )}

      {canCancel && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-ink/5 pt-4">
          {confirm ? (
            <>
              <span className="w-full text-sm font-semibold text-ink">
                {b.status === 'accepted' ? `${b.business_name} accepted this booking, so they must agree before it is cancelled.` : 'Cancel this request?'}
              </span>
              {b.status === 'accepted' && (
                <div className="w-full"><Textarea label="Why do you want to cancel? (optional)" maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
              )}
              <Button size="sm" variant="glass" onClick={() => setConfirm(false)} disabled={busy}>Keep it</Button>
              <Button size="sm" onClick={cancel} disabled={busy} className="!from-rose-600 !to-rose-500 !shadow-none">{busy ? 'Please wait…' : b.status === 'accepted' ? 'Ask to cancel' : 'Yes, cancel it'}</Button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirm(true)} className="text-sm font-bold text-ink-muted hover:text-rose-600">{b.status === 'accepted' ? 'Ask to cancel' : 'Cancel request'}</button>
          )}
        </div>
      )}
    </GlassCard>
  )
}

/** The traveller's booking requests to partners: their answers, cancelling, and rating a stay afterwards. */
export default function Bookings() {
  const [bookings, setBookings] = useState()
  const [error, setError] = useState('')
  const [open, setOpen] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const { hash, key } = useLocation() // #booking-12 comes from a notification
  const loaded = Boolean(bookings)
  const close = useCallback(() => setOpen(null), [])

  useEffect(() => {
    let live = true
    const load = (quiet) => api.myBookings().then((b) => live && setBookings(b)).catch((err) => live && !quiet && setError(err.message))
    load()
    const timer = setInterval(() => { if (!document.hidden) load(true) }, REFRESH_MS)
    return () => { live = false; clearInterval(timer) }
  }, [attempt, key])

  useEffect(() => {
    if (loaded && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' })
  }, [loaded, hash, key])

  if (error) return <ErrorState message={error} onRetry={() => { setError(''); setAttempt((n) => n + 1) }} />
  if (!bookings) return <Spinner full />

  const today = todayISO()
  const replace = (next) => setBookings((list) => list.map((b) => (b.id === next.id ? next : b)))
  const openPlace = (b) => setOpen({ verified: true, id: `y-${b.business_id}`, business_id: b.business_id, name: b.business_name })
  const toRate = bookings.filter((b) => b.reviewable && !b.review_rating)
  const upcoming = bookings.filter((b) => ['pending', 'accepted'].includes(b.status) && b.end_date >= today)
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
  const past = bookings.filter((b) => !upcoming.includes(b))

  const list = (items) => (
    <ul className="flex flex-col gap-4">
      {items.map((b) => <BookingItem key={b.id} booking={b} marked={hash === `#booking-${b.id}`} onChange={replace} onOpen={openPlace} />)}
    </ul>
  )

  return (
    <>
      <PageHeader
        eyebrow="Bookings"
        title="Your bookings"
        subtitle="Requests you sent to verified YATHRA partners, their answers, and your reviews."
      />
      {bookings.length === 0 ? (
        <GlassCard strong className="flex flex-col items-center gap-3 p-10 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-600"><CalendarCheck className="h-7 w-7" /></span>
          <p className="font-bold text-ink">No bookings yet</p>
          <p className="max-w-sm text-sm text-ink-soft">Open a trip and look at “Places near your stops”. Verified partners can be booked from their page.</p>
          <Button to="/dashboard/trips" size="sm">Go to my trips</Button>
        </GlassCard>
      ) : (
        <div className="flex flex-col gap-8">
          {toRate.length > 0 && (
            <p className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-900">
              <Star className="h-4 w-4 shrink-0 text-amber-500" fill="currentColor" />
              {toRate.length === 1 ? 'One stay is' : `${toRate.length} stays are`} waiting for your review. It helps other travellers choose.
            </p>
          )}
          {upcoming.length > 0 && <section><h2 className="mb-3 text-lg font-extrabold text-ink">Coming up</h2>{list(upcoming)}</section>}
          {past.length > 0 && <section><h2 className="mb-3 text-lg font-extrabold text-ink">Past and closed</h2>{list(past)}</section>}
        </div>
      )}
      <PlaceDrawer place={open} onClose={close} />
    </>
  )
}
