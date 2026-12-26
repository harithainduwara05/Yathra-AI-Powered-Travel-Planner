import { useEffect, useState } from 'react'
import { BadgeCheck, CalendarDays, Info, MapPin, MapPinned } from 'lucide-react'
import { api } from '../../lib/api'
import { GROUPS, stopContext, stopWhen } from '../../lib/places'
import { Alert } from '../AuthLayout'
import GlassCard from '../ui/GlassCard'
import { Spinner } from '../ui/States'
import PlaceCard from './PlaceCard'

function Tabs({ items, value, onChange, label }) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1.5 overflow-x-auto pb-1">
      {items.map((t) => {
        const on = t.value === value
        return (
          <button
            key={t.value} type="button" role="tab" aria-selected={on} onClick={() => onChange(t.value)}
            className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition
              ${on ? 'bg-ink text-white shadow-glass' : 'bg-white/70 text-ink-soft hover:bg-white hover:text-ink'}`}
          >
            {t.icon && <t.icon className="h-4 w-4" />}
            <span>{t.label}</span>
            {t.hint && <span className={`text-xs font-medium ${on ? 'text-white/70' : 'text-ink-muted'}`}>{t.hint}</span>}
            {t.count != null && <span className={`rounded-full px-1.5 text-[11px] font-bold ${on ? 'bg-white/20' : 'bg-ink/5'}`}>{t.count}</span>}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Places to stay, eat and visit near each stop. Verified YATHRA partners come first, best rated;
 * Google Maps places fill in where there are too few, in their own clearly labelled block.
 */
export default function NearbyPlaces({ trip, planKey, onOpen }) {
  const [data, setData] = useState()
  const [error, setError] = useState('')
  const [stopSlug, setStopSlug] = useState(null)
  const [group, setGroup] = useState('stay')

  useEffect(() => {
    let live = true
    api.nearbyPlaces(trip.id)
      .then((d) => { if (live) { setData(d); setError('') } })
      .catch((err) => live && setError(err.message))
    return () => { live = false }
  }, [trip.id, planKey])

  const stop = data?.stops.find((s) => s.slug === stopSlug) ?? data?.stops[0]
  const items = stop?.groups[group] ?? []
  const verified = items.filter((p) => p.verified)
  const google = items.filter((p) => !p.verified)
  const open = (place) => onOpen(place, stopContext(trip, stop, place.group))
  const groupInfo = GROUPS.find((g) => g.value === group)

  return (
    <GlassCard strong className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><MapPinned className="h-4 w-4 text-brand-600" />Places near your stops</h2>
          <p className="mt-2 max-w-xl text-sm text-ink-soft">
            Verified YATHRA partners come first, with real prices and reviews from our travellers. Where we have too few, we add top-rated places from Google Maps.
          </p>
        </div>
      </div>

      {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      {!data && !error && <div className="mt-6 grid place-items-center"><Spinner /></div>}

      {data && stop && (
        <div className="mt-5 flex flex-col gap-4">
          {data.stops.length > 1 && (
            <Tabs
              label="Stop" value={stop.slug} onChange={setStopSlug}
              items={data.stops.map((s) => ({ value: s.slug, label: s.name, icon: MapPin, hint: s.dates ? stopWhen(s.dates) : '' }))}
            />
          )}
          {data.stops.length === 1 && stop.dates && (
            <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted"><CalendarDays className="h-3.5 w-3.5" />{stop.name} · {stopWhen(stop.dates)}</p>
          )}
          <Tabs
            label="Kind of place" value={group} onChange={setGroup}
            items={GROUPS.map((g) => ({ ...g, count: stop.groups[g.value].length }))}
          />

          {!data.has_dates && (
            <p className="flex items-start gap-2 rounded-2xl bg-sky-50/80 px-4 py-2.5 text-xs text-sky-800">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />Plan your trip above to see which partners are free on the days you are in each place.
            </p>
          )}

          <section aria-label="YATHRA verified partners">
            <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-700">
              <BadgeCheck className="h-4 w-4" />YATHRA verified
            </h3>
            {verified.length ? (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {verified.map((p) => <PlaceCard key={p.id} place={p} stopName={stop.name} onOpen={open} />)}
              </ul>
            ) : (
              <p className="rounded-2xl border border-dashed border-ink/15 px-4 py-3 text-sm text-ink-soft">
                No YATHRA partners for {groupInfo.empty} near {stop.name} yet.
              </p>
            )}
          </section>

          {google.length > 0 && (
            <section aria-label="More places from Google Maps">
              <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-soft">
                  <MapPin className="h-4 w-4" />More from Google Maps
                </h3>
                <p className="text-xs text-ink-muted">Not checked by YATHRA. No prices or booking here.</p>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {google.map((p) => <PlaceCard key={p.id} place={p} stopName={stop.name} onOpen={open} />)}
              </ul>
            </section>
          )}
          {data.google === 'error' && (
            <p className="text-xs text-ink-muted">Google Maps could not be reached, so only YATHRA partners are shown.</p>
          )}
        </div>
      )}
    </GlassCard>
  )
}
