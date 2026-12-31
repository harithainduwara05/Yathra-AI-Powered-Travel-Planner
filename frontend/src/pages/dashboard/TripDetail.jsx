import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft, CalendarDays, CheckCircle2, CloudRain, Flag, Heart, MapPin, Pencil, StickyNote, Trash2, Users, Wallet,
} from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { Alert } from '../../components/AuthLayout'
import PlaceImage from '../../components/dashboard/PlaceImage'
import TripPlan from '../../components/dashboard/TripPlan'
import { PhaseBadge } from '../../components/dashboard/TripCard'
import { useWeather } from '../../components/dashboard/WeatherCard'
import ErrorPage from '../../components/errors/ErrorPage'
import TravelAlerts from '../../components/news/TravelAlerts'
import NearbyPlaces from '../../components/places/NearbyPlaces'
import PlaceDrawer from '../../components/places/PlaceDrawer'
import Button from '../../components/ui/Button'
import GlassCard from '../../components/ui/GlassCard'
import { ErrorState, Spinner } from '../../components/ui/States'
import { useProfile } from '../../context/ProfileContext'
import { api } from '../../lib/api'
import {
  addDays, daysBetween, describeWeather, formatDate, formatLKR, formatRange, INTERESTS, labelOf, todayISO, TRANSPORT,
  TRAVEL_STYLES, tripLength, tripPhase,
} from '../../lib/travel'

function Section({ title, icon: Icon, children, className = '' }) {
  return (
    <GlassCard strong className={`p-5 sm:p-6 ${className}`}>
      <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><Icon className="h-4 w-4 text-brand-600" />{title}</h2>
      <div className="mt-4">{children}</div>
    </GlassCard>
  )
}

/** Forecast for one stop, limited to the trip's dates. */
function StopForecast({ slug, trip, today }) {
  const { weather, error } = useWeather(slug)
  if (error) return <p className="text-xs text-ink-muted">{error}</p>
  if (!weather) return <p className="text-xs text-ink-muted">Loading forecast…</p>
  const from = trip.start_date > today ? trip.start_date : today
  const days = weather.daily.filter((d) => d.date >= from && d.date <= trip.end_date)
  if (!days.length) return <p className="text-xs text-ink-muted">No forecast for your dates yet.</p>
  return (
    <ul className="flex gap-1.5 overflow-x-auto pb-1">
      {days.map((d) => {
        const w = describeWeather(d.weather_code)
        const wet = d.weather_code >= 95 || (d.rain_chance ?? 0) >= 70
        return (
          <li key={d.date} title={w.label} className={`flex min-w-16 flex-col items-center gap-0.5 rounded-2xl px-2 py-2 text-center ${wet ? 'bg-amber-50 ring-1 ring-amber-200' : 'bg-white/60'}`}>
            <span className="text-[11px] font-bold text-ink-muted">{formatDate(d.date, { weekday: 'short', day: 'numeric' })}</span>
            <w.icon className={`h-5 w-5 ${wet ? 'text-amber-600' : 'text-brand-600'}`} />
            <span className="text-xs font-bold text-ink">{Math.round(d.temp_max)}° / {Math.round(d.temp_min)}°</span>
            <span className="text-[10px] font-semibold text-sky-600">{d.rain_chance ?? 0}%</span>
          </li>
        )
      })}
    </ul>
  )
}

export default function TripDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { preferences, placeBySlug } = useProfile()
  const [trip, setTrip] = useState()
  const [error, setError] = useState('')
  const [missing, setMissing] = useState(false)
  const [actionError, setActionError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(null) // { place, context } shown in the details panel
  const [planKey, setPlanKey] = useState('') // a new plan changes the days at each stop
  const openPlace = useCallback((place, context) => setOpen({ place, context }), [])
  const closePlace = useCallback(() => setOpen(null), [])
  const planned = useCallback((plan) => setPlanKey(plan.generated_at), [])

  useEffect(() => {
    api.trip(id).then(setTrip).catch((err) => { setError(err.message); setMissing(err.status === 404) })
  }, [id])

  if (missing) return <ErrorPage code={404} home="/dashboard" />
  if (error) return <ErrorState message={error} onRetry={() => navigate('/dashboard/trips')} />
  if (!trip) return <Spinner full />

  const today = todayISO()
  const phase = tripPhase(trip, today)
  const days = tripLength(trip)
  const stops = trip.destinations.map(placeBySlug).filter(Boolean)
  const start = placeBySlug(trip.start_city)
  const perPersonDay = trip.budget_lkr / (trip.travelers * days)
  const style = TRAVEL_STYLES.find((s) => s.value === preferences.travel_style)
  const styleTotal = style.perDay * trip.travelers * days
  const startsIn = daysBetween(today, trip.start_date)

  async function run(action) {
    setBusy(true)
    setActionError('')
    try {
      await action()
    } catch (err) {
      setActionError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const markPlanned = () => run(async () => setTrip(await api.updateTrip(trip.id, { ...trip, status: 'planned' })))
  const remove = () => run(async () => {
    await api.deleteTrip(trip.id)
    navigate('/dashboard/trips', { replace: true })
  })

  return (
    <>
      <button onClick={() => navigate('/dashboard/trips')} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-brand-700">
        <ArrowLeft className="h-4 w-4" />My trips
      </button>

      {/* Banner */}
      <div className="relative isolate overflow-hidden rounded-3xl shadow-glass-lg">
        <PlaceImage place={stops[0]} className="absolute inset-0 -z-10 h-full w-full" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink/85 via-ink/40 to-ink/5" />
        <div className="flex min-h-64 flex-col justify-end gap-4 p-6 text-white sm:p-8 md:flex-row md:items-end md:justify-between">
          <div>
            <PhaseBadge phase={phase} />
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-4xl">{trip.title}</h1>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-white/90">
              <span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4" />{formatRange(trip.start_date, trip.end_date)} · {days} day{days > 1 ? 's' : ''}</span>
              <span className="flex items-center gap-1.5"><Users className="h-4 w-4" />{trip.travelers} traveller{trip.travelers > 1 ? 's' : ''}</span>
              <span className="flex items-center gap-1.5"><Wallet className="h-4 w-4" />{formatLKR(trip.budget_lkr)}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {trip.status === 'draft' && (
              <Button size="sm" onClick={markPlanned} disabled={busy}><CheckCircle2 className="h-4 w-4" />Mark as planned</Button>
            )}
            <Button size="sm" variant="light" to={`/dashboard/trips/${trip.id}/edit`}><Pencil className="h-4 w-4" />Edit</Button>
            <Button size="sm" variant="light" onClick={() => setConfirmDelete(true)} disabled={busy} className="hover:!text-rose-600"><Trash2 className="h-4 w-4" />Delete</Button>
          </div>
        </div>
      </div>

      {confirmDelete && (
        <GlassCard strong className="mt-4 flex flex-wrap items-center justify-between gap-3 border-rose-200 p-4">
          <p className="text-sm font-semibold text-ink">Delete “{trip.title}”? This cannot be undone.</p>
          <div className="flex gap-2">
            <Button size="sm" variant="glass" onClick={() => setConfirmDelete(false)} disabled={busy}>Keep it</Button>
            <Button size="sm" onClick={remove} disabled={busy} className="!from-rose-600 !to-rose-500 !shadow-none">{busy ? 'Deleting…' : 'Delete trip'}</Button>
          </div>
        </GlassCard>
      )}
      {actionError && <div className="mt-4"><Alert>{actionError}</Alert></div>}

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5 xl:col-span-2">
          <TripPlan trip={trip} onPlanned={planned} onOpenPlace={openPlace} onTripChange={setTrip} />

          <Section title="Weather on your trip" icon={CloudRain}>
            {phase === 'past' ? (
              <p className="text-sm text-ink-soft">This trip is over.</p>
            ) : startsIn > 6 ? (
              <p className="text-sm text-ink-soft">
                Forecasts cover the next 7 days, so they will show here from {formatDate(addDays(trip.start_date, -6), { day: 'numeric', month: 'long' })}.
              </p>
            ) : (
              <ul className="flex flex-col gap-4">
                {stops.map((p) => (
                  <li key={p.slug}>
                    <p className="mb-2 text-sm font-bold text-ink">{p.name}</p>
                    <StopForecast slug={p.slug} trip={trip} today={today} />
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {phase !== 'past' && <NearbyPlaces trip={trip} planKey={planKey} onOpen={openPlace} />}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          {phase !== 'past' && <TravelAlerts slugs={[trip.start_city, ...trip.destinations]} startsIn={startsIn} />}
          <Section title="Your stops" icon={MapPin}>
            <ol className="relative ml-3 border-l-2 border-dashed border-brand-200">
              {[{ place: start, label: 'Start' }, ...stops.map((p, i) => ({ place: p, label: `Stop ${i + 1}` }))].map(({ place, label }, i) => (
                <li key={`${place?.slug}-${i}`} className="relative pb-5 pl-6 last:pb-0">
                  <span className={`absolute -left-[9px] top-0.5 grid h-4 w-4 place-items-center rounded-full ring-4 ring-white ${i === 0 ? 'bg-ink-muted' : 'bg-brand-600'}`}>
                    {i === stops.length && <Flag className="h-2.5 w-2.5 text-white" />}
                  </span>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">{label}</p>
                  <p className="font-bold text-ink">{place?.name}</p>
                  <p className="text-xs text-ink-muted">{place?.province} Province</p>
                </li>
              ))}
            </ol>
            <p className="mt-4 text-xs text-ink-muted">
              Travelling by {labelOf(TRANSPORT, trip.transport).toLowerCase()}. Distances, drive times and the best stop order are in the AI trip plan.
            </p>
          </Section>

          <Section title="Budget" icon={Wallet}>
            <p className="text-3xl font-extrabold tracking-tight text-ink">{formatLKR(trip.budget_lkr)}</p>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-2xl bg-white/60 p-3"><dt className="text-xs font-semibold text-ink-muted">Per person</dt><dd className="font-bold text-ink">{formatLKR(trip.budget_lkr / trip.travelers)}</dd></div>
              <div className="rounded-2xl bg-white/60 p-3"><dt className="text-xs font-semibold text-ink-muted">Per day</dt><dd className="font-bold text-ink">{formatLKR(trip.budget_lkr / days)}</dd></div>
            </dl>
            <p className="mt-4 text-xs text-ink-soft">
              That is {formatLKR(perPersonDay)} per person per day. A {style.label.toLowerCase()} trip like this usually needs about{' '}
              <b>{formatLKR(styleTotal)}</b>
              {trip.budget_lkr < styleTotal * 0.8 ? ', so your budget is on the tight side.' : trip.budget_lkr > styleTotal * 1.5 ? ', so you have plenty of room.' : '.'}
            </p>
          </Section>

          <Section title="Interests" icon={Heart}>
            {trip.interests.length ? (
              <div className="flex flex-wrap gap-2">
                {trip.interests.map((t) => <span key={t} className="rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">{labelOf(INTERESTS, t)}</span>)}
              </div>
            ) : <p className="text-sm text-ink-muted">None chosen.</p>}
          </Section>

          <Section title="Notes" icon={StickyNote}>
            <p className="whitespace-pre-line text-sm text-ink-soft">{trip.notes || 'No notes.'}</p>
          </Section>
        </div>
      </div>

      <PlaceDrawer place={open?.place} context={open?.context} onClose={closePlace} />
    </>
  )
}
