import { useEffect, useRef, useState } from 'react'
import { Clock, ExternalLink, Globe, Info, MapPin, Phone, X } from 'lucide-react'
import { api } from '../../lib/api'
import { placeKind, priceLevel } from '../../lib/places'
import { Alert } from '../AuthLayout'
import Button from '../ui/Button'
import { Spinner } from '../ui/States'
import PartnerPlace from './PartnerPlace'
import { PlaceThumb, SourceBadge } from './PlaceBits'
import { Rating } from './Stars'

/** A Google Maps place: Google's rating, contact and hours, and a clear note that YATHRA has not checked it. */
function GooglePlace({ summary }) {
  const [place, setPlace] = useState()
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    api.googlePlace(summary.place_id)
      .then((d) => live && setPlace(d))
      .catch((err) => live && setError(err.message))
    return () => { live = false }
  }, [summary.place_id])

  const p = { ...summary, ...place, group: summary.group }
  const [cover] = place?.images ?? []

  return (
    <div className="pb-6">
      <div className="relative h-56 overflow-hidden sm:h-64">
        <PlaceThumb place={p} src={cover ?? summary.image ?? null} className="h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/40 via-transparent to-transparent" />
        <SourceBadge verified={false} className="absolute bottom-3 left-4" />
      </div>
      <div className="flex flex-col gap-5 px-5 pt-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">{placeKind(p)}</p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">{p.name}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <Rating rating={p.rating} google size="lg" />
            {priceLevel(p.price_level) && <span className="text-xs font-semibold text-ink-muted">· {priceLevel(p.price_level)}</span>}
          </div>
        </div>

        <p className="flex gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Not a YATHRA partner yet. We have not checked this place, and YATHRA prices, booking and traveller reviews are not available for it. Contact them directly.</span>
        </p>

        {error && <Alert>{error}</Alert>}
        {!place && !error && <div className="grid place-items-center py-6"><Spinner /></div>}

        {place && (
          <>
            {place.closed && <Alert>Google Maps says this place has closed.</Alert>}
            {place.summary && <p className="text-sm text-ink-soft">{place.summary}</p>}
            <ul className="flex flex-col gap-2.5 text-sm text-ink-soft">
              {place.address && <li className="flex gap-2.5"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" />{place.address}</li>}
              {place.phone && <li className="flex gap-2.5"><Phone className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" /><a href={`tel:${place.phone}`} className="font-semibold text-ink hover:text-brand-700">{place.phone}</a></li>}
              {place.website && (
                <li className="flex gap-2.5"><Globe className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" />
                  <a href={place.website} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 break-all font-semibold text-ink hover:text-brand-700">{place.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}<ExternalLink className="h-3 w-3 shrink-0" /></a>
                </li>
              )}
            </ul>
            {place.hours.length > 0 && (
              <section>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-ink"><Clock className="h-4 w-4 text-ink-muted" />Opening hours</h3>
                <ul className="grid gap-1 rounded-2xl bg-white/60 p-3.5 text-xs text-ink-soft">
                  {place.hours.map((h) => {
                    const [day, ...rest] = h.split(': ')
                    return <li key={h} className="flex justify-between gap-3"><span className="font-semibold text-ink">{day}</span><span className="text-right">{rest.join(': ')}</span></li>
                  })}
                </ul>
              </section>
            )}
          </>
        )}

        {p.maps_url && (
          <Button href={p.maps_url} target="_blank" rel="noreferrer" variant="outline" size="sm">
            <ExternalLink className="h-4 w-4" />Open in Google Maps and read reviews
          </Button>
        )}
        {place?.photo_credits?.length > 0 && <p className="text-[11px] text-ink-muted">Photos: {place.photo_credits.join(', ')} via Google Maps</p>}
        <p className="text-[11px] text-ink-muted">Place details from Google Maps.</p>
      </div>
    </div>
  )
}

/**
 * Slide-in details of a place, verified partner or Google Maps.
 * place: an item from the nearby list or a plan pick; context: { tripId, start, end, guests, stopName }.
 */
export default function PlaceDrawer({ place, context, onClose }) {
  const closeRef = useRef(null)

  useEffect(() => {
    if (!place) return
    const before = document.activeElement
    closeRef.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      before?.focus?.() // back to the card that opened it
    }
  }, [place, onClose])

  if (!place) return null
  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 animate-page bg-ink/30 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <aside
        role="dialog" aria-modal="true" aria-label={place.name}
        className="absolute inset-0 flex animate-drawer-in flex-col overflow-hidden bg-[#f4faf9]/95 shadow-glass-lg backdrop-blur-2xl
          sm:inset-auto sm:bottom-3 sm:right-3 sm:top-3 sm:w-[32rem] sm:rounded-[1.75rem] sm:border sm:border-white/80"
      >
        <button
          ref={closeRef} type="button" onClick={onClose} aria-label="Close"
          className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full bg-white/90 text-ink shadow-glass transition hover:bg-white hover:text-brand-700"
        >
          <X className="h-5 w-5" />
        </button>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {place.verified
            ? <PartnerPlace key={place.id} summary={place} context={context} />
            : <GooglePlace key={place.id} summary={place} />}
        </div>
      </aside>
    </div>
  )
}
