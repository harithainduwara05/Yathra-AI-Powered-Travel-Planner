import { lazy, Suspense, useEffect, useState } from 'react'
import {
  BadgeCheck, Car, ChevronDown, ChevronRight, CloudRain, Gauge, Lightbulb, Route, TriangleAlert, Van, Wallet,
} from 'lucide-react'
import { Alert } from '../AuthLayout'
import { PlaceThumb } from '../places/PlaceBits'
import { Rating } from '../places/Stars'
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

/**
 * The trip's cost. With partners in the plan, their real prices replace the matching parts of the
 * AI estimate (planner/partners.py), and each line says whether it is a partner price or an estimate.
 */
function Budget({ budget, partners }) {
  const real = partners?.budget && partners.picks.length > 0 ? partners.budget : null
  const groups = new Set(partners?.picks.map((p) => p.group))
  const rows = [
    [budget.transport_kind === 'public' ? 'Bus / train fares' : 'Transport', real?.transport ?? budget.transport.estimate, groups.has('vehicle')],
    ['Stay', real?.stay ?? budget.stay, groups.has('stay')],
    ['Food', real?.food ?? budget.food, groups.has('food')],
    ['Activities & tickets', real?.activities ?? budget.activities, groups.has('experience')],
  ]
  const verdict = real
    ? real.user_budget && VERDICT[real.within_budget ? 'within' : 'over']
    : budget.verdict && VERDICT[budget.verdict]
  const difference = real ? real.difference : budget.difference
  const partnerCount = new Set(partners?.picks.map((p) => p.business_id)).size
  return (
    <div className="rounded-2xl bg-white/60 p-4">
      <h3 className="flex items-center gap-2 text-sm font-bold text-ink"><Wallet className="h-4 w-4 text-brand-600" />{real ? 'Trip cost' : 'Predicted cost'}</h3>
      <p className="mt-2 text-2xl font-extrabold tracking-tight text-ink">{formatLKR(real ? real.total : budget.total.estimate)}</p>
      {real ? (
        <p className="text-xs text-ink-muted">
          Uses real prices from {partnerCount} verified partner{partnerCount > 1 ? 's' : ''}. The AI estimate alone was {formatLKR(budget.total.estimate)}.
        </p>
      ) : (
        <p className="text-xs text-ink-muted">Likely {formatLKR(budget.total.low)} – {formatLKR(budget.total.high)}</p>
      )}
      <dl className="mt-3 flex flex-col gap-2 text-sm">
        {rows.map(([label, value, partner]) => (
          <div key={label} className="flex items-center justify-between gap-3">
            <dt className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-ink-soft">
              {label}
              {real && (partner
                ? <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-brand-700"><BadgeCheck className="h-3 w-3" />partner price</span>
                : <span className="text-[10px] font-semibold text-ink-muted">estimate</span>)}
            </dt>
            <dd className="shrink-0 font-semibold text-ink">{formatLKR(value)}</dd>
          </div>
        ))}
      </dl>
      {verdict && (
        <p className={`mt-3 border-t border-ink/10 pt-3 text-sm font-bold ${verdict.cls}`}>
          {verdict.label}: {formatLKR(Math.abs(difference))} {difference >= 0 ? 'to spare' : 'more than'} your {formatLKR(real?.user_budget ?? budget.user_budget)}
        </p>
      )}
    </div>
  )
}

const PICK_LABELS = { stay: 'Stay', food: 'Meal', vehicle: 'Vehicle hire', experience: 'Experience' }

const dayLabel = (days) => (days.length > 1 ? `Days ${days[0]}–${days.at(-1)}` : `Day ${days[0]}`)

/** The verified partners the planner put into this plan; each opens its details. */
function PlanPartners({ picks, onOpen }) {
  return (
    <div>
      <h3 className="flex items-center gap-2 text-sm font-bold text-ink"><BadgeCheck className="h-4 w-4 text-brand-600" />Verified partners in your plan</h3>
      <p className="mt-1 text-xs text-ink-muted">Picked for your dates, group and budget. Their prices are in the cost above. Nothing is booked until you ask.</p>
      <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
        {picks.map((p) => (
          <li key={`${p.group}-${p.service_id}-${p.start_date}`}>
            <button
              type="button" onClick={() => onOpen(p)}
              className="group flex w-full items-center gap-3 rounded-2xl bg-white/75 p-2.5 text-left ring-1 ring-brand-100 transition hover:bg-white hover:shadow-glass"
            >
              <PlaceThumb place={{ verified: true, category: p.category, group: p.group === 'vehicle' ? 'experience' : p.group }} src={p.image} className="h-16 w-16 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-brand-700">{PICK_LABELS[p.group]} · {dayLabel(p.days)}</p>
                <p className="truncate text-sm font-bold text-ink">{p.business}</p>
                <p className="truncate text-xs text-ink-muted">{p.service} · {formatLKR(p.cost_lkr)}</p>
                {p.rating && <Rating rating={p.rating} />}
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
            </button>
          </li>
        ))}
      </ul>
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

/** onPlanned: called after a new plan is made. onOpenPlace(place, context): show a partner's details. */
export default function TripPlan({ trip, onPlanned, onOpenPlace }) {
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
      const next = await api.planTrip(trip.id, { vehicle: vehicle || null, departure_time: departure })
      setPlan(next)
      onPlanned?.(next)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const best = plan?.routes.find((r) => r.id === plan.recommended_route_id)
  const selectedId = plan?.routes.some((r) => r.id === picked) ? picked : plan?.recommended_route_id
  const picks = plan?.partners?.picks ?? [] // plans saved before the partner site have none
  const openPick = (p) => onOpenPlace?.(
    { source: 'yathra', verified: true, id: `y-${p.business_id}`, business_id: p.business_id, name: p.business, category: p.category, group: p.group, image: p.image },
    { tripId: trip.id, start: p.start_date, end: p.end_date, guests: trip.travelers, stopName: p.destination_name },
  )

  return (
    <GlassCard strong className="relative overflow-hidden p-5 sm:p-6">
      <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-brand-200/40 blur-2xl" />
      <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><Van className="h-4 w-4 -scale-x-100 text-brand-600" />AI trip plan</h2>
      <p className="mt-2 max-w-xl text-sm text-ink-soft">
        YATHRA finds the best road for your stops, checks the weather on your dates and works out the cost, using real prices from verified partners wherever it can.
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
            <Budget budget={plan.budget} partners={plan.partners} />
          </div>

          {picks.length > 0 && <PlanPartners picks={picks} onOpen={openPick} />}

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
