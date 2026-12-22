import { lazy, Suspense, useEffect, useState } from 'react'
import {
  BadgeCheck, Car, ChevronDown, CloudRain, Gauge, Lightbulb, Route, TriangleAlert, Van, Wallet,
} from 'lucide-react'
import { Alert } from '../AuthLayout'
import Button from '../ui/Button'
import { Select } from '../ui/Field'
import GlassCard from '../ui/GlassCard'
import { Spinner } from '../ui/States'
import { api } from '../../lib/api'
import { formatDate, formatLKR } from '../../lib/travel'

// Leaflet is only needed once a plan exists, so load it then
const RouteMap = lazy(() => import('./RouteMap'))

// Must match VEHICLE_SUBTYPES in backend/app/schemas.py
const VEHICLES = [
  { value: '', label: 'Choose for me' },
  { value: 'Three_Wheeler', label: 'Three-wheeler (up to 3)' },
  { value: 'Mini_Car', label: 'Small car (up to 3)' },
  { value: 'Sedan_Car', label: 'Sedan (up to 4)' },
  { value: 'Compact_SUV', label: 'Compact SUV (up to 4)' },
  { value: 'Luxury_4x4_Jeep', label: 'Luxury 4x4 (up to 6)' },
  { value: 'Flat_Roof_Van', label: 'Van (up to 9)' },
  { value: 'High_Roof_Van', label: 'High-roof van (up to 14)' },
]

const SOURCE_LABELS = {
  routing: { google: 'Google Maps', mock: 'Estimated roads' },
  weather: { 'open-meteo': 'Live forecast', climate: 'Seasonal weather', mixed: 'Forecast + seasonal' },
  ai: { gemini: 'YATHRA AI', mock: 'Basic planner' },
}

const RISK = {
  low: { label: 'Low rain risk', cls: 'bg-emerald-50 text-emerald-700' },
  medium: { label: 'Showers likely', cls: 'bg-amber-50 text-amber-700' },
  high: { label: 'Heavy rain risk', cls: 'bg-rose-50 text-rose-700' },
}

const VERDICT = {
  within: { label: 'Fits your budget', cls: 'text-emerald-700' },
  tight: { label: 'Slightly over your budget', cls: 'text-amber-700' },
  over: { label: 'Over your budget', cls: 'text-rose-700' },
}

const hours = (h) => (h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(1)} h`)

function Pill({ children, className = '' }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${className}`}>{children}</span>
}

function RouteCard({ route, recommended, selected, onSelect }) {
  return (
    <li
      role="button" tabIndex={0} aria-pressed={selected}
      onClick={() => onSelect(route.id)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(route.id))}
      className={`cursor-pointer rounded-2xl p-4 transition hover:bg-white/80 ${selected ? 'bg-brand-50/80 ring-2 ring-brand-400' : 'bg-white/60'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold text-ink">{route.label}</p>
        <div className="flex gap-1.5">
          {selected && !recommended && <Pill className="bg-slate-100 text-slate-700">On map</Pill>}
          {recommended && <Pill className="bg-brand-600 text-white"><BadgeCheck className="h-3 w-3" />Recommended</Pill>}
        </div>
      </div>
      <p className="mt-1 text-xs text-ink-soft">{route.stops.join(' → ')} → back</p>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-4">
        <div><dt className="text-ink-muted">Distance</dt><dd className="font-bold text-ink">{Math.round(route.distance_km)} km</dd></div>
        <div><dt className="text-ink-muted">Driving</dt><dd className="font-bold text-ink">{hours(route.drive_hours)}</dd></div>
        <div><dt className="text-ink-muted">Expressway</dt><dd className="font-bold text-ink">{Math.round(route.expressway_km)} km</dd></div>
        <div><dt className="text-ink-muted">Traffic</dt><dd className="font-bold text-ink">{route.traffic_level}</dd></div>
      </dl>
      <p className="mt-3 text-sm">
        <span className="font-bold text-ink">{formatLKR(route.transport_cost.estimate)}</span>
        <span className="text-xs text-ink-muted"> transport · likely {formatLKR(route.transport_cost.low)} – {formatLKR(route.transport_cost.high)}</span>
      </p>
    </li>
  )
}

function Budget({ budget }) {
  const rows = [
    [budget.transport_kind === 'public' ? 'Bus / train fares' : 'Transport (cost model)', budget.transport.estimate],
    ['Stay', budget.stay],
    ['Food', budget.food],
    ['Activities & tickets', budget.activities],
  ]
  const verdict = budget.verdict && VERDICT[budget.verdict]
  return (
    <div className="rounded-2xl bg-white/60 p-4">
      <h3 className="flex items-center gap-2 text-sm font-bold text-ink"><Wallet className="h-4 w-4 text-brand-600" />Predicted cost</h3>
      <p className="mt-2 text-2xl font-extrabold tracking-tight text-ink">{formatLKR(budget.total.estimate)}</p>
      <p className="text-xs text-ink-muted">Likely {formatLKR(budget.total.low)} – {formatLKR(budget.total.high)}</p>
      <dl className="mt-3 flex flex-col gap-1.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3"><dt className="text-ink-soft">{label}</dt><dd className="font-semibold text-ink">{formatLKR(value)}</dd></div>
        ))}
      </dl>
      {verdict && (
        <p className={`mt-3 border-t border-ink/10 pt-3 text-sm font-bold ${verdict.cls}`}>
          {verdict.label}: {formatLKR(Math.abs(budget.difference))} {budget.difference >= 0 ? 'to spare' : 'more than'} your {formatLKR(budget.user_budget)}
        </p>
      )}
    </div>
  )
}

function Day({ day }) {
  const risk = RISK[day.risk]
  return (
    <li className="relative pb-5 pl-7 last:pb-0">
      <span className="absolute -left-[11px] top-0 grid h-5 w-5 place-items-center rounded-full bg-brand-600 text-[10px] font-bold text-white ring-4 ring-white">{day.day}</span>
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-bold text-ink">{day.title}</p>
        <span className="text-xs font-semibold text-ink-muted">{formatDate(day.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
        <Pill className={risk.cls}><CloudRain className="h-3 w-3" />{risk.label}</Pill>
      </div>
      {day.drive && (
        <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-soft">
          <Car className="h-3.5 w-3.5 shrink-0" />{day.drive.legs.join(', ')} · {Math.round(day.drive.km)} km · {hours(day.drive.hours)}
        </p>
      )}
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {day.activities.map((a) => <li key={a} className="rounded-full bg-white/70 px-3 py-1 text-xs font-semibold text-ink">{a}</li>)}
      </ul>
      {day.weather_note && <p className="mt-2 text-xs text-amber-700">{day.weather_note}</p>}
    </li>
  )
}

/** Inputs the cost model received for the recommended route, for checking how the price was made. */
function ModelInputs({ inputs }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-2xl bg-white/40 p-3">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between text-xs font-bold text-ink-soft">
        <span className="flex items-center gap-1.5"><Gauge className="h-3.5 w-3.5" />What the cost model was given</span>
        <ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 text-[11px] sm:grid-cols-2">
          {Object.entries(inputs).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-2 border-b border-ink/5 py-0.5">
              <dt className="text-ink-muted">{k}</dt>
              <dd className="font-mono font-semibold text-ink">{typeof v === 'number' ? Math.round(v * 100) / 100 : v}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}

export default function TripPlan({ trip }) {
  const [plan, setPlan] = useState()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [vehicle, setVehicle] = useState('')
  const [departure, setDeparture] = useState('07:00')
  const [picked, setPicked] = useState(null) // route shown on the map; null = the recommended one
  const [restoring, setRestoring] = useState(true)

  // The last plan is saved on the server, so it comes back after a refresh
  useEffect(() => {
    let live = true
    api.savedPlan(trip.id)
      .catch((err) => { if (err.status !== 404) throw err; return null }) // 404: no plan yet
      .then((saved) => {
        if (!live || !saved) return
        setPlan(saved)
        setVehicle(saved.options?.vehicle ?? '')
        setDeparture(saved.options?.departure_time ?? '07:00')
      })
      .catch((err) => live && setError(err.message))
      .finally(() => live && setRestoring(false))
    return () => { live = false }
  }, [trip.id])

  async function generate() {
    setLoading(true)
    setError('')
    setPicked(null)
    try {
      setPlan(await api.planTrip(trip.id, { vehicle: vehicle || null, departure_time: departure }))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const best = plan?.routes.find((r) => r.id === plan.recommended_route_id)
  const selectedId = plan?.routes.some((r) => r.id === picked) ? picked : plan?.recommended_route_id

  return (
    <GlassCard strong className="relative overflow-hidden p-5 sm:p-6">
      <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-brand-200/40 blur-2xl" />
      <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><Van className="h-4 w-4 -scale-x-100 text-brand-600" />AI trip plan</h2>
      <p className="mt-2 max-w-xl text-sm text-ink-soft">
        YATHRA finds the best road for your stops, checks the weather on your dates and predicts what the trip will cost.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <Select label="Vehicle" options={VEHICLES} value={vehicle} onChange={(e) => setVehicle(e.target.value)} />
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-ink-soft">Leave at</span>
          <input
            type="time" value={departure} onChange={(e) => setDeparture(e.target.value)}
            className="h-12 w-full rounded-2xl border border-white/80 bg-white/70 px-4 text-[15px] text-ink outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-500/15"
          />
        </label>
        <Button onClick={generate} disabled={loading || !departure}>
          <Route className="h-4 w-4" />{loading ? 'Planning…' : plan ? 'Plan again' : 'Plan my trip'}
        </Button>
      </div>

      {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      {(loading || restoring) && !plan && <div className="mt-6 grid place-items-center"><Spinner /></div>}

      {plan && (
        <div className={`mt-6 flex flex-col gap-5 transition ${loading ? 'opacity-50' : ''}`}>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(SOURCE_LABELS).map(([key, labels]) => (
              <Pill key={key} className={plan.sources[key] === 'mock' || plan.sources[key] === 'climate' ? 'bg-slate-100 text-slate-600' : 'bg-brand-50 text-brand-700'}>
                {labels[plan.sources[key]] ?? plan.sources[key]}
              </Pill>
            ))}
            <Pill className="bg-brand-50 text-brand-700">{plan.settings.vehicle.count > 1 ? `${plan.settings.vehicle.count} × ` : ''}{plan.settings.vehicle.label}</Pill>
          </div>

          {plan.warnings.map((w) => (
            <p key={w} className="flex gap-2 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-sm text-amber-800">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />{w}
            </p>
          ))}

          <p className="rounded-2xl bg-brand-600/10 px-4 py-3 text-sm font-semibold text-brand-800">{plan.recommendation_reason}</p>

          <div className="grid gap-5 lg:grid-cols-[1fr_17rem]">
            <ul className="flex flex-col gap-3">
              {plan.routes.map((r) => (
                <RouteCard
                  key={r.id} route={r} recommended={r.id === plan.recommended_route_id}
                  selected={r.id === selectedId} onSelect={setPicked}
                />
              ))}
            </ul>
            <Budget budget={plan.budget} />
          </div>

          <Suspense fallback={<div className="grid h-80 place-items-center rounded-2xl bg-white/60"><Spinner /></div>}>
            <RouteMap routes={plan.routes} selectedId={selectedId} onSelect={setPicked} />
          </Suspense>

          <div>
            <h3 className="mb-3 text-sm font-bold text-ink">Day by day</h3>
            <ol className="ml-3 border-l-2 border-dashed border-brand-200">
              {plan.itinerary.map((d) => <Day key={d.day} day={d} />)}
            </ol>
          </div>

          {plan.tips.length > 0 && (
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-ink"><Lightbulb className="h-4 w-4 text-brand-600" />Tips</h3>
              <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-ink-soft">
                {plan.tips.map((t) => <li key={t}>{t}</li>)}
              </ul>
            </div>
          )}

          {best && <ModelInputs inputs={best.model_inputs} />}
        </div>
      )}
    </GlassCard>
  )
}
