import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight, CalendarDays, CloudRain, Compass, FilePen, MapPin, Plus, Route, ShieldCheck, Users, Wallet,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import PlaceImage from '../../components/dashboard/PlaceImage'
import { PhaseBadge } from '../../components/dashboard/TripCard'
import WeatherCard, { useWeather } from '../../components/dashboard/WeatherCard'
import { AlertItem } from '../../components/news/TravelAlerts'
import Photo from '../../components/ui/Photo'
import Button from '../../components/ui/Button'
import GlassCard from '../../components/ui/GlassCard'
import { ErrorState, PageHeader, Spinner } from '../../components/ui/States'
import { useAuth } from '../../context/AuthContext'
import { useProfile } from '../../context/ProfileContext'
import { api } from '../../lib/api'
import { useTravelAlerts } from '../../lib/news'
import {
  daysBetween, formatDate, formatLKR, formatRange, INTERESTS, labelOf, todayISO, tripLength, tripPhase, weatherWarnings,
} from '../../lib/travel'

function greeting(now) {
  const h = now.getHours()
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

function Stat({ icon: Icon, label, value }) {
  return (
    <GlassCard strong className="flex items-center gap-3 p-4">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-600">
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="text-base font-extrabold leading-tight text-ink sm:text-lg">{value}</p>
        <p className="text-xs font-semibold text-ink-muted">{label}</p>
      </div>
    </GlassCard>
  )
}

/** The trip the user cares about most right now: the one in progress, else the next one. */
function FocusTrip({ trip, today }) {
  const { placeBySlug } = useProfile()
  const places = trip.destinations.map(placeBySlug).filter(Boolean)
  const phase = tripPhase(trip, today)
  const countdown =
    phase === 'active'
      ? `Day ${daysBetween(trip.start_date, today) + 1} of ${tripLength(trip)}`
      : daysBetween(today, trip.start_date) === 1 ? 'Starts tomorrow' : `Starts in ${daysBetween(today, trip.start_date)} days`

  return (
    <div className="relative isolate overflow-hidden rounded-3xl shadow-glass-lg">
      <PlaceImage place={places[0]} className="absolute inset-0 -z-10 h-full w-full" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink/85 via-ink/40 to-ink/10" />
      <div className="flex min-h-72 flex-col justify-end p-6 text-white sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <PhaseBadge phase={phase} />
          <span className="glass-dark rounded-full px-3 py-0.5 text-xs font-bold">{countdown}</span>
        </div>
        <h2 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">{trip.title}</h2>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-white/85">
          <Route className="h-4 w-4" />{places.map((p) => p.name).join(' → ')}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold text-white/90">
          <span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4" />{formatRange(trip.start_date, trip.end_date)}</span>
          <span className="flex items-center gap-1.5"><Users className="h-4 w-4" />{trip.travelers} traveller{trip.travelers > 1 ? 's' : ''}</span>
          <span className="flex items-center gap-1.5"><Wallet className="h-4 w-4" />{formatLKR(trip.budget_lkr)}</span>
        </div>
        <Button to={`/dashboard/trips/${trip.id}`} variant="light" size="sm" className="mt-6 self-start">
          View trip <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
        </Button>
      </div>
    </div>
  )
}

function EmptyTrip({ name }) {
  return (
    <div className="relative isolate overflow-hidden rounded-3xl shadow-glass-lg">
      <Photo src="/images/planner-coast.jpg" aria-hidden className="absolute inset-0 -z-10 h-full w-full object-cover" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-ink/80 via-ink/50 to-ink/10" />
      <div className="flex min-h-72 max-w-lg flex-col justify-center p-6 text-white sm:p-8">
        <span className="glass-dark inline-flex items-center gap-2 self-start rounded-full px-3 py-1 text-xs font-bold">
          <Compass className="h-3.5 w-3.5" />Your first adventure
        </span>
        <h2 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">Where to next, {name}?</h2>
        <p className="mt-2 text-white/85">
          Pick your places, dates and budget. Your trip will show up here with a countdown and the weather for where you’re going.
        </p>
        <Button to="/dashboard/trips/new" className="mt-6 self-start"><Plus className="h-4 w-4" />Plan your first trip</Button>
      </div>
    </div>
  )
}

function AlertsCard({ trip, weather, today }) {
  let content
  if (!trip) {
    content = <p className="text-sm text-ink-soft">Plan a trip to get weather warnings for your travel days.</p>
  } else if (daysBetween(today, trip.start_date) > 6) {
    content = <p className="text-sm text-ink-soft">Forecast warnings start 7 days before your trip ({formatDate(trip.start_date)}).</p>
  } else if (weather === undefined) {
    content = <p className="text-sm text-ink-muted">Checking the forecast…</p>
  } else {
    const warnings = weatherWarnings(weather, trip.start_date > today ? trip.start_date : today, trip.end_date)
    content = warnings.length ? (
      <ul className="flex flex-col gap-2">
        {warnings.map((w) => (
          <li key={w.date} className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-3 text-sm">
            <CloudRain className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span className="text-amber-900">
              <b>{formatDate(w.date, { weekday: 'short', day: 'numeric', month: 'short' })}:</b>{' '}
              {w.storm ? 'Thunderstorms' : `${w.rain_chance}% chance of rain`} in {w.place}. Plan indoor stops for that day.
            </span>
          </li>
        ))}
      </ul>
    ) : (
      <p className="flex items-center gap-2 text-sm font-semibold text-brand-700">
        <ShieldCheck className="h-4 w-4" />No weather warnings for {weather?.name ?? 'your trip'} on your travel days.
      </p>
    )
  }

  return (
    <GlassCard strong className="p-5">
      <p className="text-sm font-bold text-ink">Trip alerts</p>
      <div className="mt-3">{content}</div>
      <NewsAlerts trip={trip} />
      <p className="mt-4 text-[11px] text-ink-muted">
        Weather checks the first stop of your next trip. News alerts cover all its places, from Sri Lankan news of the last 3 days.
      </p>
    </GlassCard>
  )
}

/** The most serious news alerts for the next trip's places, or for all of Sri Lanka without a trip. */
function NewsAlerts({ trip }) {
  const { data, error } = useTravelAlerts(trip ? [trip.start_city, ...trip.destinations] : [])
  if (error) return null
  if (!data) return <p className="mt-3 text-sm text-ink-muted">Reading today’s news…</p>
  const top = data.alerts.slice(0, 3)
  return (
    <div className="mt-4 border-t border-ink/5 pt-4">
      <p className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-muted">In the news</p>
      {top.length ? (
        <ul className="flex flex-col gap-2">{top.map((a) => <AlertItem key={a.id} alert={a} compact />)}</ul>
      ) : (
        <p className="flex items-center gap-2 text-sm font-semibold text-brand-700">
          <ShieldCheck className="h-4 w-4" />No travel alerts {trip ? 'for your places' : 'in Sri Lanka'} right now.
        </p>
      )}
      {trip && data.alerts.length + data.other_alerts.length > top.length && (
        <Link to={`/dashboard/trips/${trip.id}`} className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline">
          All alerts on the trip page<ArrowRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </div>
  )
}

function Recommended({ preferences }) {
  const { destinations } = useProfile()
  const picks = useMemo(() => {
    const likes = new Set(preferences.interests)
    return destinations
      .filter((d) => d.slug !== preferences.home_city)
      .map((d) => ({ ...d, matches: d.tags.filter((t) => likes.has(t)) }))
      // Most matching interests first, places with photos before those without
      .sort((a, b) => b.matches.length - a.matches.length || Boolean(b.image) - Boolean(a.image))
      .slice(0, 4)
  }, [destinations, preferences])

  return (
    <section className="mt-8">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-extrabold text-ink">Recommended for you</h2>
          <p className="text-sm text-ink-soft">
            {preferences.interests.length ? 'Based on the interests in your profile' : 'Add interests in your profile for better picks'}
          </p>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {picks.map((d) => (
          <Link key={d.slug} to={`/dashboard/trips/new?to=${d.slug}`} className="glass-strong group overflow-hidden rounded-3xl transition hover:-translate-y-1">
            <PlaceImage place={d} className="h-32 w-full transition duration-500 group-hover:scale-105" />
            <div className="p-4">
              <p className="font-bold text-ink">{d.name}</p>
              <p className="flex items-center gap-1 text-xs text-ink-muted"><MapPin className="h-3 w-3" />{d.province} Province</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {(d.matches.length ? d.matches : d.tags).slice(0, 3).map((t) => (
                  <span key={t} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${d.matches.includes(t) ? 'bg-brand-50 text-brand-700' : 'bg-white/70 text-ink-muted'}`}>
                    {labelOf(INTERESTS, t)}
                  </span>
                ))}
              </div>
              <span className="mt-3 flex items-center gap-1 text-sm font-bold text-brand-700">
                Plan a trip here <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  )
}

export default function Overview() {
  const { user } = useAuth()
  const { preferences, placeBySlug } = useProfile()
  const [trips, setTrips] = useState()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [now] = useState(() => new Date())
  const today = todayISO()

  useEffect(() => {
    api.trips().then(setTrips).catch((err) => setError(err.message))
  }, [attempt])
  const retry = () => { setError(''); setAttempt((n) => n + 1) }

  const planned = (trips ?? []).filter((t) => t.status !== 'draft')
  const focus = planned.find((t) => tripPhase(t, today) === 'active') ?? planned.find((t) => tripPhase(t, today) === 'upcoming')
  const weatherSlug = focus?.destinations[0] ?? preferences.home_city
  const weatherState = useWeather(weatherSlug)

  const firstName = user.full_name.split(' ')[0]
  if (error) return <ErrorState message={error} onRetry={retry} />
  if (!trips) return <Spinner full />

  const ahead = planned.filter((t) => ['upcoming', 'active'].includes(tripPhase(t, today)))
  const visited = new Set(planned.filter((t) => tripPhase(t, today) === 'past').flatMap((t) => t.destinations))
  const drafts = trips.filter((t) => t.status === 'draft')

  return (
    <>
      <PageHeader
        eyebrow={now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
        title={`${greeting(now)}, ${firstName}`}
        subtitle="Ayubowan! Here’s what’s happening with your travels."
        actions={<Button to="/dashboard/trips/new"><Plus className="h-4 w-4" />Plan a trip</Button>}
      />

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="xl:col-span-2">{focus ? <FocusTrip trip={focus} today={today} /> : <EmptyTrip name={firstName} />}</div>
        <WeatherCard
          state={weatherState}
          caption={focus ? 'Your next stop' : `Home · ${placeBySlug(preferences.home_city)?.name ?? ''}`}
        />
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={CalendarDays} label="Trips ahead" value={ahead.length} />
        <Stat icon={Route} label="Days planned" value={ahead.reduce((n, t) => n + tripLength(t), 0)} />
        <Stat icon={Wallet} label="Budget planned" value={formatLKR(ahead.reduce((n, t) => n + t.budget_lkr, 0))} />
        <Stat icon={MapPin} label="Places visited" value={visited.size} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <AlertsCard trip={focus} weather={focus ? weatherState.weather : undefined} today={today} />
        <GlassCard strong className="p-5">
          <p className="text-sm font-bold text-ink">Drafts</p>
          {drafts.length ? (
            <ul className="mt-3 flex flex-col gap-2">
              {drafts.slice(0, 3).map((t) => (
                <li key={t.id}>
                  <Link to={`/dashboard/trips/${t.id}/edit`} className="flex items-center gap-3 rounded-2xl bg-white/60 p-3 text-sm transition hover:bg-white">
                    <FilePen className="h-4 w-4 text-ink-muted" />
                    <span className="flex-1 truncate font-semibold text-ink">{t.title}</span>
                    <span className="text-xs text-ink-muted">Finish planning</span>
                    <ArrowRight className="h-4 w-4 text-brand-600" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-ink-soft">No drafts. Save a trip as a draft when you’re still deciding.</p>
          )}
        </GlassCard>
      </div>

      <Recommended preferences={preferences} />
    </>
  )
}
