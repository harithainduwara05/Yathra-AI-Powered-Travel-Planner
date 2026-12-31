import { BadgeCheck } from 'lucide-react'
import { formatLKR } from '../../../lib/travel'
import { Pill } from './bits'
import { hours } from './labels'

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

/** The route choices; picking one shows it on the map next to them. */
export default function RouteOptions({ plan, selectedId, onSelect }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="rounded-2xl bg-brand-600/10 px-4 py-3 text-sm font-semibold text-brand-800">{plan.recommendation_reason}</p>
      <ul className="flex flex-col gap-3">
        {plan.routes.map((r) => (
          <RouteCard key={r.id} route={r} recommended={r.id === plan.recommended_route_id} selected={r.id === selectedId} onSelect={onSelect} />
        ))}
      </ul>
      {plan.routes.length > 1 && <p className="text-xs text-ink-muted">Pick a route to see it on the map. The days and the cost follow the recommended one.</p>}
    </div>
  )
}
