import { ChevronRight, CircleCheck, CircleX } from 'lucide-react'
import { placeKind, priceFrom, priceLevel } from '../../lib/places'
import { PlaceThumb, SourceBadge } from './PlaceBits'
import { Rating } from './Stars'

function Availability({ available }) {
  if (available == null) return null
  return available ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-brand-700 shadow-sm">
      <CircleCheck className="h-3.5 w-3.5" />Free on your dates
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-rose-600 shadow-sm">
      <CircleX className="h-3.5 w-3.5" />Full on your dates
    </span>
  )
}

/** One place in the "near your stops" grid. The whole card opens its details. */
export default function PlaceCard({ place, stopName, onOpen }) {
  const where = place.serves_area ? `Serves ${stopName}` : `${place.distance_km} km from ${stopName}`
  return (
    <li>
      <button
        type="button" onClick={() => onOpen(place)}
        className={`group flex h-full w-full flex-col overflow-hidden rounded-2xl text-left transition duration-300 hover:-translate-y-0.5 hover:shadow-glass-lg focus-visible:outline-2 focus-visible:outline-brand-500
          ${place.verified ? 'bg-white/85 ring-1 ring-brand-200' : 'bg-white/60 ring-1 ring-white/80'}`}
      >
        <div className="relative h-36 w-full overflow-hidden">
          <PlaceThumb place={place} className="h-full w-full transition duration-500 group-hover:scale-105" />
          <SourceBadge verified={place.verified} className="absolute left-2.5 top-2.5" />
          <div className="absolute bottom-2.5 left-2.5"><Availability available={place.available} /></div>
        </div>
        <div className="flex flex-1 flex-col gap-1.5 p-3.5">
          <p className="line-clamp-1 font-bold text-ink" title={place.name}>{place.name}</p>
          <p className="line-clamp-1 text-xs text-ink-muted">{placeKind(place)} · {where}</p>
          <Rating rating={place.rating} google={!place.verified} />
          <div className="mt-auto flex items-end justify-between gap-2 pt-1.5">
            {place.verified ? (
              <p className="text-sm font-extrabold text-ink">{priceFrom(place.price_from)}</p>
            ) : (
              <p className="text-xs font-semibold text-ink-muted">{priceLevel(place.price_level) || 'Price not listed'}</p>
            )}
            <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
          </div>
        </div>
      </button>
    </li>
  )
}
