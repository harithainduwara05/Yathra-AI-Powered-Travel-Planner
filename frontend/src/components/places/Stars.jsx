import { Star } from 'lucide-react'
import { reviewCount } from '../../lib/places'

/** Five stars filled to `value` (halves rounded to the nearest half star). */
export function Stars({ value, className = 'h-3.5 w-3.5' }) {
  const v = Math.round(value * 2) / 2
  return (
    <span className="inline-flex items-center gap-0.5" aria-hidden>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className="relative inline-block">
          <Star className={`${className} text-amber-400/35`} fill="currentColor" strokeWidth={0} />
          {v >= i - 0.5 && (
            <span className="absolute inset-0 overflow-hidden" style={{ width: v >= i ? '100%' : '50%' }}>
              <Star className={`${className} text-amber-400`} fill="currentColor" strokeWidth={0} />
            </span>
          )}
        </span>
      ))}
    </span>
  )
}

/**
 * Average, stars and count, saying whose rating it is: YATHRA travellers or Google Maps.
 * No rating yet shows "New on YATHRA" for partners and nothing for Google places.
 */
export function Rating({ rating, google = false, size = 'sm' }) {
  if (!rating) {
    return google ? null : <span className="text-xs font-semibold text-ink-muted">New on YATHRA · no reviews yet</span>
  }
  const big = size === 'lg'
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 ${big ? 'text-sm' : 'text-xs'}`}>
      <b className={`text-ink ${big ? 'text-base' : ''}`}>{rating.average.toFixed(1)}</b>
      <Stars value={rating.average} className={big ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
      <span className="text-ink-muted">{reviewCount(rating.count)}{google ? ' on Google' : ''}</span>
      <span className="sr-only">{`Rated ${rating.average} out of 5`}</span>
    </span>
  )
}

/** Star picker for a review. */
export function StarInput({ value, onChange, disabled = false }) {
  const words = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent']
  return (
    <div className="flex items-center gap-3">
      <div role="radiogroup" aria-label="Your rating" className="flex gap-1">
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i} type="button" role="radio" aria-checked={value === i} aria-label={`${i} star${i > 1 ? 's' : ''}`}
            disabled={disabled} onClick={() => onChange(i)}
            className="rounded-lg p-0.5 transition hover:scale-110 disabled:pointer-events-none"
          >
            <Star className={`h-7 w-7 ${i <= value ? 'text-amber-400' : 'text-ink/15'}`} fill="currentColor" strokeWidth={0} />
          </button>
        ))}
      </div>
      {value > 0 && <span className="text-sm font-bold text-ink-soft">{words[value]}</span>}
    </div>
  )
}
