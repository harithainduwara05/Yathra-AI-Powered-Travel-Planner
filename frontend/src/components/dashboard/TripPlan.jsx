import { lazy, Suspense, useEffect, useState } from 'react'
import { BedDouble, CalendarDays, Car, CloudRain, Hourglass, Lightbulb, MapPinned, Route, SlidersHorizontal, TriangleAlert, Van, Wallet } from 'lucide-react'
import { Alert } from '../AuthLayout'
import Button from '../ui/Button'
import { Select } from '../ui/Field'
import GlassCard from '../ui/GlassCard'
import { Spinner } from '../ui/States'
import Tabs from '../ui/Tabs'
import { api } from '../../lib/api'
import { useSlow } from '../../lib/useSlow'
import { addDays, formatLKR, todayISO } from '../../lib/travel'
import CostPanel from './plan/CostPanel'
import DayExplorer from './plan/DayExplorer'
import Feasibility from './plan/Feasibility'
import GoodToKnow from './plan/GoodToKnow'
import { hours } from './plan/labels'
import PlanPartners from './plan/PlanPartners'
import RouteOptions from './plan/RouteOptions'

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

const FEW_LEFT = 3 // from here on, say how many plans are left today

/** The answer in four numbers; each opens the tab that explains it. */
function Summary({ plan, route, onOpen }) {
  const real = plan.partners?.picks.length ? plan.partners.budget : null // partner prices, when there are any
  const wet = plan.itinerary.filter((d) => d.risk === 'high').length
  const showers = plan.itinerary.filter((d) => d.risk === 'medium').length
  const many = (n, what) => `${n} ${what} day${n > 1 ? 's' : ''}`
  const busiest = Math.max(...plan.itinerary.map((d) => d.drive?.hours ?? 0))
  const tiles = [
    { tab: 'cost', icon: Wallet, label: 'Trip cost', value: formatLKR(real ? real.total : plan.budget.total.estimate), hint: 'for everyone' },
    { tab: 'route', icon: Route, label: 'Distance', value: `${Math.round(route.distance_km).toLocaleString('en-US')} km`, hint: route.label },
    { tab: 'days', icon: Car, label: 'Driving', value: hours(route.drive_hours), hint: `up to ${hours(busiest)} in a day` },
    { tab: 'days', icon: CloudRain, label: 'Weather', value: wet ? many(wet, 'wet') : showers ? many(showers, 'showery') : 'Mostly dry', hint: `of ${plan.itinerary.length}` },
  ]
  return (
    <ul className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
      {tiles.map(({ tab, icon: Icon, label, value, hint }) => (
        <li key={label}>
          <button type="button" onClick={() => onOpen(tab)} className="h-full w-full rounded-2xl bg-white/70 p-3.5 text-left transition hover:bg-white hover:shadow-glass">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted"><Icon className="h-3.5 w-3.5 text-brand-600" />{label}</span>
            <span className="mt-1 block text-lg font-extrabold leading-tight tracking-tight text-ink">{value}</span>
            <span className="block text-xs text-ink-muted">{hint}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * onPlanned: called after a new plan is made. onOpenPlace(place, context): show a partner's details.
 * onTripChange: called with the trip after a suggested fix changed its dates or stops.
 */
export default function TripPlan({ trip, onPlanned, onOpenPlace, onTripChange }) {
  const [plan, setPlan] = useState()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [vehicle, setVehicle] = useState('')
  const [departure, setDeparture] = useState('07:00')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [tab, setTab] = useState('days')
  const [dayNo, setDayNo] = useState(1)
  const [picked, setPicked] = useState(null) // route shown on the map; null = the recommended one
  const [restoring, setRestoring] = useState(true)
  const [usage, setUsage] = useState(null) // plans left today
  const [changes, setChanges] = useState([]) // worse weather or news since the plan was made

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

  useEffect(() => { api.planChanges(trip.id).then(setChanges).catch(() => {}) }, [trip.id])

  async function keepPlan() {
    setError('')
    try {
      await api.keepPlan(trip.id)
      setChanges([])
    } catch (err) {
      setError(err.message)
    }
  }

  useEffect(() => { api.planUsage().then(setUsage).catch(() => {}) }, []) // only a hint: the server decides

  /** Plan the trip; with a fix, change its dates or stops first. */
  async function generate(fix) {
    setLoading(true)
    setError('')
    try {
      if (fix) {
        // The change drops the old plan, so first make sure a new one can be made
        const now = await api.planUsage()
        setUsage(now)
        if (now.left === 0) return
        const dropped = new Set(fix.drop.map((s) => s.slug))
        const changed = await api.updateTrip(trip.id, {
          ...trip,
          end_date: addDays(trip.start_date, fix.days - 1),
          destinations: trip.destinations.filter((s) => !dropped.has(s)),
        })
        setPlan(undefined) // the server dropped the old plan with the change
        onTripChange?.(changed)
      }
      const next = await api.planTrip(trip.id, { vehicle: vehicle || null, departure_time: departure })
      setPlan(next)
      setChanges([])
      setUsage(next.usage)
      setPicked(null)
      setTab('days')
      setDayNo(1)
      setSettingsOpen(false)
      onPlanned?.(next)
    } catch (err) {
      setError(err.message)
      if (err.status === 429) api.planUsage().then((now) => { setUsage(now); if (now.left === 0) setError('') }).catch(() => {})
    } finally {
      setLoading(false)
    }
  }

  const slow = useSlow(loading)
  const usedUp = usage?.left === 0
  const over = trip.end_date < todayISO() // only the plan it had can be shown
  const best = plan?.routes.find((r) => r.id === plan.recommended_route_id)
  const selectedId = plan?.routes.some((r) => r.id === picked) ? picked : plan?.recommended_route_id
  const picks = plan?.partners?.picks ?? [] // plans saved before the partner site have none
  const openPick = (p) => onOpenPlace?.(
    { source: 'yathra', verified: true, id: `y-${p.business_id}`, business_id: p.business_id, name: p.business, category: p.category, group: p.group, image: p.image },
    { tripId: trip.id, start: p.start_date, end: p.end_date, guests: trip.travelers, stopName: p.destination_name },
  )
  const car = plan?.settings.vehicle

  return (
    <GlassCard strong className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-ink"><Van className="h-5 w-5 -scale-x-100 text-brand-600" />Your AI trip plan</h2>
          {plan ? (
            <p className="mt-1 text-sm text-ink-soft">
              {car.count > 1 ? `${car.count} × ` : ''}{car.label} · leaving at {plan.settings.departure_time}
            </p>
          ) : over ? (
            <p className="mt-1 text-sm text-ink-soft">{restoring ? '' : 'This trip is over and no plan was made for it.'}</p>
          ) : (
            <p className="mt-1 max-w-xl text-sm text-ink-soft">
              YATHRA finds the best road for your stops, checks the weather on your dates and works out the cost, using partner prices wherever it can.
            </p>
          )}
        </div>
        {plan && !over && (
          <Button size="sm" variant="outline" aria-expanded={settingsOpen} onClick={() => setSettingsOpen(!settingsOpen)}>
            <SlidersHorizontal className="h-4 w-4" />Change
          </Button>
        )}
      </div>

      {(!plan || settingsOpen) && !restoring && !over && (
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
          <Select label="Vehicle" options={VEHICLES} value={vehicle} onChange={(e) => setVehicle(e.target.value)} />
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-ink-soft">Leave at</span>
            <input
              type="time" value={departure} onChange={(e) => setDeparture(e.target.value)}
              className="h-12 w-full rounded-2xl border border-white/80 bg-white/70 px-4 text-[15px] text-ink outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-500/15"
            />
          </label>
          <Button onClick={() => generate()} disabled={loading || usedUp || !departure}>
            <Route className="h-4 w-4" />{loading ? 'Planning…' : plan ? 'Plan again' : 'Plan my trip'}
          </Button>
        </div>
      )}

      {!over && plan && changes.length > 0 && (
        <div role="alert" className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-sm text-amber-900">
          <p className="flex items-center gap-2 font-bold"><TriangleAlert className="h-5 w-5 shrink-0" />Something changed since you made this plan</p>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">{changes.map((c) => <li key={c.text}>{c.text}</li>)}</ul>
          <p className="mt-2">Your plan is still the same. It is your choice: make a new plan that looks at this, or keep the one you have.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => generate()} disabled={loading || usedUp || !departure}>{loading ? 'Planning…' : 'Make a new plan'}</Button>
            <Button size="sm" variant="glass" onClick={keepPlan} disabled={loading}>Keep my plan</Button>
          </div>
        </div>
      )}
      {!over && usage?.limit && usage.left <= FEW_LEFT && (
        <p role="status" className="mt-4 flex gap-2 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-sm text-amber-800">
          <Hourglass className="mt-0.5 h-4 w-4 shrink-0" />
          {usedUp
            ? `You have made all ${usage.limit} trip plans for today. You can plan again after midnight.`
            : `${usage.left} AI plan${usage.left > 1 ? 's' : ''} left today. You can make up to ${usage.limit} a day.`}
        </p>
      )}
      {slow && (
        <p role="status" className="mt-4 text-sm text-ink-soft">
          Still working on your plan. It can take longer when many people are planning, so please keep this page open.
        </p>
      )}
      {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      {(loading || restoring) && !plan && <div className="mt-6 grid place-items-center"><Spinner /></div>}

      {plan && (
        <div aria-busy={loading} className={`mt-5 flex flex-col gap-4 transition ${loading ? 'pointer-events-none opacity-50' : ''}`}>
          {!over && <Feasibility check={plan.feasibility} trip={trip} busy={loading || usedUp} onFix={generate} />}
          {plan.warnings.map((w) => (
            <p key={w} className="flex gap-2 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-sm text-amber-800">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />{w}
            </p>
          ))}

          <Summary plan={plan} route={best} onOpen={setTab} />

          <Tabs
            label="Trip plan" value={tab} onChange={setTab}
            items={[
              { value: 'days', label: 'Day by day', icon: CalendarDays },
              { value: 'route', label: 'Route', icon: MapPinned },
              { value: 'cost', label: 'Cost', icon: Wallet },
              ...(picks.length ? [{ value: 'partners', label: 'Partners', icon: BedDouble, count: picks.length }] : []),
              { value: 'tips', label: 'Good to know', icon: Lightbulb },
            ]}
          />

          <div role="tabpanel">
            {tab === 'days' && <DayExplorer plan={plan} route={best} picks={picks} dayNo={dayNo} onDay={setDayNo} onOpen={openPick} />}
            {tab === 'route' && (
              <div className="grid gap-4 lg:grid-cols-2">
                <RouteOptions plan={plan} selectedId={selectedId} onSelect={setPicked} />
                <Suspense fallback={<div className="grid h-80 place-items-center rounded-2xl bg-white/60"><Spinner /></div>}>
                  <RouteMap routes={plan.routes} selectedId={selectedId} onSelect={setPicked} />
                </Suspense>
              </div>
            )}
            {tab === 'cost' && (
              <CostPanel budget={plan.budget} partners={plan.partners} travelers={trip.travelers} impossible={plan.feasibility?.level === 'impossible'} />
            )}
            {tab === 'partners' && <PlanPartners picks={picks} onOpen={openPick} />}
            {tab === 'tips' && <GoodToKnow plan={plan} route={best} />}
          </div>
        </div>
      )}
    </GlassCard>
  )
}
