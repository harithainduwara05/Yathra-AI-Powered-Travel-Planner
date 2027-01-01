import { useEffect, useState } from 'react'
import {
  CalendarDays, CircleCheck, CircleX, Clock, ExternalLink, Globe, Languages, MapPin, MessageCircle, Phone, Send, Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { api, mediaUrl } from '../../lib/api'
import { MY_BOOKING_STATUS, whatsappUrl } from '../../lib/places'
import { categoryOf, featureLabel, PARTNER_LANGUAGES, unitShort, WEEKDAYS } from '../../lib/partners'
import { addDays, formatDate, formatLKR, formatRange, todayISO } from '../../lib/travel'
import { Alert } from '../AuthLayout'
import Button from '../ui/Button'
import { Textarea } from '../ui/Field'
import Input from '../ui/Input'
import { Spinner } from '../ui/States'
import { PlaceThumb, SourceBadge } from './PlaceBits'
import ReviewForm from './ReviewForm'
import { Rating, Stars } from './Stars'
import Avatar from '../ui/Avatar'

const dateCls = 'h-11 w-full rounded-2xl border border-white/80 bg-white/80 px-3 text-sm text-ink outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-500/15'

function Heading({ children, aside }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h3 className="text-sm font-bold text-ink">{children}</h3>
      {aside}
    </div>
  )
}

function Fact({ icon: Icon, children }) {
  return <li className="flex gap-2.5 text-sm text-ink-soft"><Icon className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /><span className="min-w-0">{children}</span></li>
}

function Gallery({ place, images }) {
  const [i, setI] = useState(0)
  return (
    <div>
      <div className="relative h-56 overflow-hidden sm:h-64">
        <PlaceThumb place={place} src={images[i] ?? null} className="h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/50 via-transparent to-transparent" />
        <SourceBadge verified className="absolute bottom-3 left-4" />
      </div>
      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto px-4 pt-3">
          {images.map((src, n) => (
            <button key={src} type="button" onClick={() => setI(n)} aria-label={`Photo ${n + 1}`} aria-pressed={n === i}
              className={`h-12 w-16 shrink-0 overflow-hidden rounded-xl ring-2 transition ${n === i ? 'ring-brand-500' : 'ring-transparent opacity-70 hover:opacity-100'}`}>
              <img src={mediaUrl(src)} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function hoursText(p) {
  if (p.category === 'accommodation') {
    return [p.open_time && `Check-in from ${p.open_time}`, p.close_time && `check-out by ${p.close_time}`].filter(Boolean).join(' · ')
  }
  const open = p.open_time && p.close_time ? `Open ${p.open_time} – ${p.close_time}` : ''
  const closed = p.closed_days?.length ? `closed ${p.closed_days.map((d) => WEEKDAYS[d].label).join(', ')}` : ''
  return [open, closed].filter(Boolean).join(' · ')
}

function capacityText(s) {
  if (s.unit === 'night') return `Sleeps ${s.capacity}`
  if (s.unit === 'day') return `Up to ${s.capacity} passengers`
  if (s.unit === 'person') return 'Priced per person'
  return `Up to ${s.capacity} people`
}

function quoteText(q, unit) {
  const n = unit === 'night' ? Math.round((new Date(q.end_date) - new Date(q.start_date)) / 86_400_000) : 0
  const what = unit === 'night' ? `${n} night${n > 1 ? 's' : ''} · ${q.units} room${q.units > 1 ? 's' : ''}`
    : unit === 'day' ? `${q.units} vehicle${q.units > 1 ? 's' : ''}`
      : unit === 'person' ? `${q.guests} ${q.guests > 1 ? 'people' : 'person'}` : `${q.units} group${q.units > 1 ? 's' : ''}`
  return `${formatLKR(q.total_lkr)} for ${what}`
}

function BookingForm({ service, quote, tripId, placeName, onDone, onCancel }) {
  const [phone, setPhone] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function send(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.requestBooking({
        service_id: service.id, trip_id: tripId ?? null, start_date: quote.start_date, end_date: quote.end_date,
        guests: quote.guests, phone: phone.trim(), message: message.trim(),
      })
      onDone()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={send} className="mt-3 flex flex-col gap-3 rounded-2xl bg-brand-50/70 p-3.5 ring-1 ring-brand-100">
      <p className="text-xs text-ink-soft">
        <b className="text-ink">{formatRange(quote.start_date, quote.end_date)}</b> · {quote.guests} guest{quote.guests > 1 ? 's' : ''} · <b className="text-ink">{formatLKR(quote.total_lkr)}</b>
      </p>
      <Input label="Your phone number" icon={Phone} type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+94 77 123 4567" />
      <Textarea label="Message (optional)" maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Arrival time, dietary needs, questions…" />
      <p className="text-[11px] text-ink-muted">This is a request, not a payment. {placeName} replies on YATHRA, and you pay them directly.</p>
      {error && <Alert>{error}</Alert>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy || !phone.trim()}><Send className="h-4 w-4" />{busy ? 'Sending…' : 'Send request'}</Button>
        <Button type="button" size="sm" variant="glass" onClick={onCancel} disabled={busy}>Cancel</Button>
      </div>
    </form>
  )
}

function ServiceItem({ service: s, place, tripId, canBook, onBooked }) {
  const [booking, setBooking] = useState(false)
  const [sent, setSent] = useState(false)
  const q = s.quote
  return (
    <li className="rounded-2xl bg-white/75 p-3.5 ring-1 ring-ink/5">
      <div className="flex gap-3">
        {s.images[0] && <img src={mediaUrl(s.images[0])} alt="" loading="lazy" className="h-16 w-20 shrink-0 rounded-xl object-cover" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="font-bold text-ink">{s.name}</p>
            <p className="text-sm font-extrabold text-ink">{formatLKR(s.price_lkr)} <span className="text-xs font-semibold text-ink-muted">{unitShort(s.unit)}</span></p>
          </div>
          <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" />{capacityText(s)}</span>
            {s.duration_hours && <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{s.duration_hours} h</span>}
            {s.km_per_day && <span>{s.km_per_day} km a day free{s.extra_km_lkr ? `, then ${formatLKR(s.extra_km_lkr)}/km` : ''}</span>}
          </p>
        </div>
      </div>
      {s.description && <p className="mt-2 text-sm text-ink-soft">{s.description}</p>}
      {s.features.length > 0 && (
        <ul className="mt-2.5 flex flex-wrap gap-1.5">
          {s.features.map((f) => <li key={f} className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-700">{featureLabel(f)}</li>)}
        </ul>
      )}
      {q && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink/5 pt-3">
          {q.available ? (
            <p className="flex items-center gap-1.5 text-sm font-bold text-brand-700"><CircleCheck className="h-4 w-4" />{quoteText(q, s.unit)}</p>
          ) : (
            <p className="flex items-center gap-1.5 text-sm font-semibold text-rose-600"><CircleX className="h-4 w-4 shrink-0" />{q.closed ? `Closed on ${formatDate(q.start_date, { weekday: 'long' })}s. Try another day.` : 'Not free on these dates'}</p>
          )}
          {canBook && q.available && !booking && !sent && (
            <Button size="sm" onClick={() => setBooking(true)}>Request booking</Button>
          )}
        </div>
      )}
      {sent && (
        <p role="status" className="mt-3 rounded-2xl bg-brand-50 px-3.5 py-2.5 text-sm text-brand-800">
          Request sent to {place.name}. Their answer will show on your <Link to="/dashboard/bookings" className="font-bold underline">Bookings</Link> page.
        </p>
      )}
      {booking && (
        <BookingForm
          service={s} quote={q} tripId={tripId} placeName={place.name}
          onCancel={() => setBooking(false)} onDone={() => { setBooking(false); setSent(true); onBooked() }}
        />
      )}
    </li>
  )
}

function Reviews({ place }) {
  if (!place.reviews.length) {
    return <p className="rounded-2xl border border-dashed border-ink/15 px-4 py-3 text-sm text-ink-soft">No reviews yet. Travellers can rate {place.name} after a stay or visit booked through YATHRA.</p>
  }
  return (
    <>
      <div className="mb-3 flex items-center gap-4 rounded-2xl bg-white/70 p-4">
        <p className="text-4xl font-extrabold tracking-tight text-ink">{place.rating.average.toFixed(1)}</p>
        <div>
          <Stars value={place.rating.average} className="h-4 w-4" />
          <p className="mt-1 text-xs text-ink-muted">From {place.rating.count} YATHRA traveller{place.rating.count > 1 ? 's' : ''} who booked here</p>
        </div>
      </div>
      <ul className="flex flex-col gap-3">
        {place.reviews.map((r) => (
          <li key={r.id} className="rounded-2xl bg-white/60 p-3.5">
            <div className="flex items-center justify-between gap-3">
              <p className="flex min-w-0 items-center gap-2 text-sm font-bold text-ink"><Avatar name={r.author} photo={r.author_photo} className="h-8 w-8 text-[11px]" />{r.author}</p>
              <Stars value={r.rating} />
            </div>
            {r.comment && <p className="mt-1.5 text-sm text-ink-soft">{r.comment}</p>}
            {r.created_at && <p className="mt-1.5 text-[11px] text-ink-muted">{formatDate(r.created_at.slice(0, 10), { month: 'long', year: 'numeric' })}</p>}
          </li>
        ))}
      </ul>
    </>
  )
}

/** A verified partner: photos, contact, rooms or services with prices for the trip's dates, booking and reviews. */
export default function PartnerPlace({ summary, context }) {
  const { user } = useAuth()
  const today = todayISO()
  // Start from the days the trip is at this place; past dates move to today
  const [dates, setDates] = useState(() => {
    const start = context?.start >= today ? context.start : today
    const end = context?.end > start ? context.end : addDays(start, 1)
    return { start, end, guests: context?.guests ?? 1 }
  })
  const [place, setPlace] = useState()
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let live = true
    api.partnerPlace(summary.business_id, dates)
      .then((d) => { if (live) { setPlace(d); setError('') } })
      .catch((err) => live && setError(err.message))
    return () => { live = false }
  }, [summary.business_id, dates, version])

  if (error && !place) return <div className="p-5"><Alert>{error}</Alert></div>
  if (!place) return <div className="grid h-64 place-items-center"><Spinner /></div>

  const category = categoryOf(place.category)
  const images = [...new Set([...place.images, ...place.services.flatMap((s) => s.images)])]
  const multiDay = place.services.some((s) => s.unit === 'night' || s.unit === 'day')
  const canBook = user?.role === 'traveller' && !place.is_owner
  const hours = hoursText(place)
  const languages = place.languages.map((l) => PARTNER_LANGUAGES.find((x) => x.value === l)?.label ?? l).join(', ')
  const reviewable = place.my_bookings.filter((b) => b.reviewable)
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lon}`

  const setDate = (key) => (e) => {
    const v = e.target.value
    if (!v) return
    setDates((d) => {
      const next = { ...d, [key]: v }
      if (key === 'start' && next.end <= v) next.end = addDays(v, 1)
      return next
    })
  }

  return (
    <div className="pb-6">
      <Gallery place={place} images={images} />
      <div className="flex flex-col gap-6 px-5 pt-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-brand-700">{category?.label} · near {place.nearest.name}</p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">{place.name}</h2>
          <div className="mt-2"><Rating rating={place.rating} size="lg" /></div>
          {place.is_owner && <p className="mt-3 rounded-2xl bg-sky-50 px-3.5 py-2.5 text-sm text-sky-800">This is your business. Travellers see this page.</p>}
        </div>

        <ul className="flex flex-col gap-2.5">
          <Fact icon={MapPin}>{place.address} · <a href={directions} target="_blank" rel="noreferrer" className="font-semibold text-brand-700 hover:underline">Directions</a></Fact>
          <Fact icon={Phone}><a href={`tel:${place.phone}`} className="font-semibold text-ink hover:text-brand-700">{place.phone}</a></Fact>
          {place.whatsapp && <Fact icon={MessageCircle}><a href={whatsappUrl(place.whatsapp)} target="_blank" rel="noreferrer" className="font-semibold text-ink hover:text-brand-700">WhatsApp {place.whatsapp}</a></Fact>}
          {place.website && <Fact icon={Globe}><a href={place.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all font-semibold text-ink hover:text-brand-700">{place.website.replace(/^https?:\/\//, '')}<ExternalLink className="h-3 w-3" /></a></Fact>}
          {hours && <Fact icon={Clock}>{hours}</Fact>}
          {languages && <Fact icon={Languages}>Speaks {languages}</Fact>}
        </ul>

        {place.description && <p className="whitespace-pre-line text-sm text-ink-soft">{place.description}</p>}

        <section>
          <Heading>{category?.services ?? 'Services'} & prices</Heading>
          <div className={`mb-3 grid gap-2 rounded-2xl bg-white/50 p-3 ${multiDay ? 'grid-cols-[1fr_1fr_5.5rem]' : 'grid-cols-[1fr_5.5rem]'}`}>
            <label className="text-[11px] font-bold text-ink-muted">{multiDay ? 'From' : 'Date'}
              <input type="date" min={today} value={dates.start} onChange={setDate('start')} className={`${dateCls} mt-1`} />
            </label>
            {multiDay && (
              <label className="text-[11px] font-bold text-ink-muted">To
                <input type="date" min={addDays(dates.start, 1)} value={dates.end} onChange={setDate('end')} className={`${dateCls} mt-1`} />
              </label>
            )}
            <label className="text-[11px] font-bold text-ink-muted">Guests
              <input type="number" min={1} max={500} value={dates.guests}
                onChange={(e) => setDates((d) => ({ ...d, guests: Math.max(1, Math.min(500, Number(e.target.value) || 1)) }))}
                className={`${dateCls} mt-1`} />
            </label>
          </div>
          {context?.stopName && (
            <p className="-mt-1 mb-3 flex items-center gap-1.5 text-xs text-ink-muted"><CalendarDays className="h-3.5 w-3.5" />Dates set from your plan for {context.stopName}. Change them to check other days.</p>
          )}
          {error && <div className="mb-3"><Alert>{error}</Alert></div>}
          {place.services.length ? (
            <ul className="flex flex-col gap-3">
              {place.services.map((s) => (
                <ServiceItem key={s.id} service={s} place={place} tripId={context?.tripId} canBook={canBook} onBooked={() => setVersion((v) => v + 1)} />
              ))}
            </ul>
          ) : <p className="text-sm text-ink-muted">Nothing on sale right now.</p>}
        </section>

        {place.my_bookings.length > 0 && (
          <section>
            <Heading aside={<Link to="/dashboard/bookings" className="text-xs font-bold text-brand-700 hover:underline">All bookings</Link>}>Your bookings here</Heading>
            <ul className="flex flex-col gap-3">
              {place.my_bookings.map((b) => {
                const st = MY_BOOKING_STATUS[b.status]
                return (
                  <li key={b.booking_id} className="rounded-2xl bg-white/60 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm"><b className="text-ink">{b.service_name}</b> <span className="text-ink-muted">· {formatRange(b.start_date, b.end_date)}</span></p>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ${st.cls}`}>{st.label}</span>
                    </div>
                    {b.reviewable && <div className="mt-3"><ReviewForm bookingId={b.booking_id} review={b.review} onSaved={() => setVersion((v) => v + 1)} /></div>}
                  </li>
                )
              })}
            </ul>
            {reviewable.length === 0 && <p className="mt-2 text-xs text-ink-muted">You can rate {place.name} once an accepted booking has started.</p>}
          </section>
        )}

        <section>
          <Heading>Reviews from YATHRA travellers</Heading>
          <Reviews place={place} />
        </section>
      </div>
    </div>
  )
}
