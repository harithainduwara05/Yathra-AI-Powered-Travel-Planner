import { useEffect, useState } from 'react'
import { Star } from 'lucide-react'
import { api } from '../../lib/api'
import { formatDate } from '../../lib/travel'
import { Rating, Stars } from '../places/Stars'
import GlassCard from '../ui/GlassCard'
import Avatar from '../ui/Avatar'

/** What travellers said after their stay or visit. Ratings also lift a business in YATHRA AI's picks. */
export default function GuestReviews({ business }) {
  const [reviews, setReviews] = useState()
  const [error, setError] = useState('')
  const [all, setAll] = useState(false)

  useEffect(() => {
    let live = true
    api.partnerReviews(business.id).then((r) => live && setReviews(r)).catch((err) => live && setError(err.message))
    return () => { live = false }
  }, [business.id])

  const shown = all ? reviews : reviews?.slice(0, 3)
  return (
    <GlassCard strong className="p-5">
      <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><Star className="h-4 w-4 text-brand-600" />Guest reviews</h2>
      <div className="mt-3"><Rating rating={business.rating} size="lg" /></div>
      {error && <p className="mt-3 text-sm text-rose-600">{error}</p>}
      {reviews && reviews.length === 0 && (
        <p className="mt-3 text-sm text-ink-soft">Travellers can rate you once a booking you accepted has started. Good ratings move you up in YATHRA AI’s picks.</p>
      )}
      {shown?.length > 0 && (
        <ul className="mt-4 flex flex-col divide-y divide-ink/5">
          {shown.map((r) => (
            <li key={r.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-2">
                <p className="flex min-w-0 items-center gap-2 text-sm font-bold text-ink"><Avatar name={r.author} photo={r.author_photo} className="h-8 w-8 text-[11px]" />{r.author}</p>
                <Stars value={r.rating} />
              </div>
              {r.comment && <p className="mt-1 text-sm text-ink-soft">{r.comment}</p>}
              <p className="mt-1 text-[11px] text-ink-muted">{[r.service_name, r.created_at && formatDate(r.created_at.slice(0, 10))].filter(Boolean).join(' · ')}</p>
            </li>
          ))}
        </ul>
      )}
      {reviews?.length > 3 && (
        <button type="button" onClick={() => setAll(!all)} className="mt-3 text-sm font-bold text-brand-700 hover:underline">
          {all ? 'Show fewer' : `Show all ${reviews.length}`}
        </button>
      )}
    </GlassCard>
  )
}
