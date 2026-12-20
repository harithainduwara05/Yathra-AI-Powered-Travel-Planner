import { ArrowRight, CalendarDays, Users, Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useProfile } from '../../context/ProfileContext'
import { formatLKR, formatRange, PHASES, tripLength, tripPhase } from '../../lib/travel'
import PlaceImage from './PlaceImage'

export function PhaseBadge({ phase, className = '' }) {
  const p = PHASES[phase]
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${p.cls} ${className}`}>{p.label}</span>
}

export default function TripCard({ trip }) {
  const { placeBySlug } = useProfile()
  const places = trip.destinations.map(placeBySlug).filter(Boolean)
  const days = tripLength(trip)

  return (
    <Link
      to={`/dashboard/trips/${trip.id}`}
      className="glass-strong group flex flex-col overflow-hidden rounded-3xl transition hover:-translate-y-1 hover:shadow-[0_24px_50px_-20px_rgb(12_42_47_/_0.45)]"
    >
      <div className="relative h-36 overflow-hidden">
        <PlaceImage place={places[0]} className="h-full w-full transition duration-500 group-hover:scale-105" />
        <PhaseBadge phase={tripPhase(trip)} className="absolute left-3 top-3" />
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-bold text-ink">{trip.title}</h3>
        <p className="mt-0.5 truncate text-sm text-ink-soft">{places.map((p) => p.name).join(' → ')}</p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-ink-muted">
          <span className="flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />{formatRange(trip.start_date, trip.end_date)} · {days}d</span>
          <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" />{trip.travelers}</span>
          <span className="flex items-center gap-1"><Wallet className="h-3.5 w-3.5" />{formatLKR(trip.budget_lkr)}</span>
        </div>
        <span className="mt-auto flex items-center gap-1 pt-4 text-sm font-bold text-brand-700">
          View trip <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
        </span>
      </div>
    </Link>
  )
}
