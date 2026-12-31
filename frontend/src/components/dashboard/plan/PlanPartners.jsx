import { BadgeCheck, ChevronRight } from 'lucide-react'
import { PlaceThumb } from '../../places/PlaceBits'
import { Rating } from '../../places/Stars'
import { formatLKR } from '../../../lib/travel'

const PICK_LABELS = { stay: 'Stay', food: 'Meal', vehicle: 'Vehicle hire', experience: 'Experience' }

const dayLabel = (days) => (days.length > 1 ? `Days ${days[0]}–${days.at(-1)}` : `Day ${days[0]}`)

/** One partner in the plan; opens its details. */
export function PartnerPick({ pick: p, onOpen }) {
  return (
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
  )
}

/** The verified partners the planner put into this plan. */
export default function PlanPartners({ picks, onOpen }) {
  return (
    <div>
      <h3 className="flex items-center gap-2 text-sm font-bold text-ink"><BadgeCheck className="h-4 w-4 text-brand-600" />Verified partners in your plan</h3>
      <p className="mt-1 text-xs text-ink-muted">Picked for your dates, group and budget. Their prices are in the trip cost. Nothing is booked until you ask.</p>
      <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
        {picks.map((p) => <li key={`${p.group}-${p.service_id}-${p.start_date}`}><PartnerPick pick={p} onOpen={onOpen} /></li>)}
      </ul>
    </div>
  )
}
