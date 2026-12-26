import { useState } from 'react'
import { BadgeCheck, MapPin } from 'lucide-react'
import { mediaUrl } from '../../lib/api'
import { groupOf } from '../../lib/places'
import { categoryOf } from '../../lib/partners'

/** "YATHRA verified" only for registered partners; everything else says it comes from Google Maps. */
export function SourceBadge({ verified, className = '' }) {
  return verified ? (
    <span className={`inline-flex items-center gap-1 rounded-full bg-brand-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-btn ${className}`}>
      <BadgeCheck className="h-3.5 w-3.5" />YATHRA verified
    </span>
  ) : (
    <span className={`inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold text-ink-soft ring-1 ring-ink/10 backdrop-blur ${className}`}>
      <MapPin className="h-3.5 w-3.5" />Google Maps
    </span>
  )
}

const TINTS = {
  stay: 'from-brand-100 to-teal-100 text-brand-600',
  food: 'from-amber-50 to-orange-100 text-amber-600',
  experience: 'from-sky-50 to-cyan-100 text-sky-600',
}

/** The place's photo, or a soft tile with its category icon when there is none (or it fails to load). */
export function PlaceThumb({ place, src, className = '' }) {
  const [broken, setBroken] = useState(false)
  const url = mediaUrl(src === undefined ? place.image : src)
  if (url && !broken) {
    return <img src={url} alt="" loading="lazy" onError={() => setBroken(true)} className={`object-cover ${className}`} />
  }
  const Icon = (place.verified && categoryOf(place.category)?.icon) || groupOf(place.group).icon
  return (
    <div className={`grid place-items-center bg-gradient-to-br ${TINTS[place.group] ?? TINTS.stay} ${className}`} aria-hidden>
      <Icon className="h-9 w-9 opacity-70" strokeWidth={1.6} />
    </div>
  )
}
