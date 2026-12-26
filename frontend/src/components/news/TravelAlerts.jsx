import { useState } from 'react'
import { ChevronDown, ExternalLink, Newspaper, ShieldCheck } from 'lucide-react'
import { useProfile } from '../../context/ProfileContext'
import { CATEGORY_ICONS, SEVERITY, timeAgo, useTravelAlerts } from '../../lib/news'
import GlassCard from '../ui/GlassCard'

/** One news alert: severity bar, what happened (linked to the publisher), YATHRA's advice, where and when. */
export function AlertItem({ alert: a, compact = false }) {
  const { placeBySlug } = useProfile()
  const sev = SEVERITY[a.severity] ?? SEVERITY.low
  const Icon = CATEGORY_ICONS[a.category] ?? Newspaper
  const places = a.nationwide ? ['All of Sri Lanka'] : a.destinations.map((s) => placeBySlug(s)?.name ?? s)
  return (
    <li className="relative overflow-hidden rounded-2xl bg-white/75 p-3.5 pl-4 ring-1 ring-ink/5">
      <span className={`absolute inset-y-0 left-0 w-1 ${sev.bar}`} aria-hidden />
      <div className="flex gap-3">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${sev.icon}`}><Icon className="h-4.5 w-4.5" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${sev.chip}`}>{sev.label}</span>
            <span className="text-[11px] font-semibold text-ink-muted">{a.category_label}</span>
          </div>
          <a href={a.url} target="_blank" rel="noreferrer" className="group mt-1 block text-sm font-bold leading-snug text-ink hover:text-brand-700">
            {a.title}<ExternalLink className="ml-1 inline h-3 w-3 align-baseline text-ink-muted group-hover:text-brand-600" />
          </a>
          {a.advice && !compact && <p className="mt-1 text-sm text-ink-soft">{a.advice}</p>}
          <p className="mt-1.5 text-[11px] text-ink-muted">
            {places.length > 0 && <>{places.join(', ')} · </>}{a.source} · {timeAgo(a.published_at)}
          </p>
        </div>
      </div>
    </li>
  )
}

function Footer({ data }) {
  const failed = data.sources?.filter((s) => !s.ok).map((s) => s.name) ?? []
  return (
    <p className="mt-3 text-[11px] text-ink-muted">
      From {data.sources?.map((s) => s.name).join(', ') || 'Sri Lankan news'}, last {Math.round(data.window_hours / 24)} days.
      {data.updated_at && <> Checked {timeAgo(data.updated_at)}.</>}
      {failed.length > 0 && <> {failed.join(', ')} could not be reached.</>}
      {' '}Sorted by YATHRA AI: open the story to read the details.
    </p>
  )
}

/**
 * "Travel alerts" for a trip: its places plus island-wide news, then other alerts in Sri Lanka.
 * startsIn: days until the trip, to remind that today's news may be over by then.
 */
export default function TravelAlerts({ slugs, startsIn = 0 }) {
  const { data, error } = useTravelAlerts(slugs)
  const [showOthers, setShowOthers] = useState(false)
  return (
    <GlassCard strong className="p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><Newspaper className="h-4 w-4 text-brand-600" />Travel alerts</h2>
      <div className="mt-4">
        {error && <p className="text-sm text-rose-600">{error}</p>}
        {!data && !error && <p className="text-sm text-ink-muted">Reading today’s news…</p>}
        {data && (
          <>
            {data.alerts.length ? (
              <ul className="flex flex-col gap-2.5">{data.alerts.map((a) => <AlertItem key={a.id} alert={a} />)}</ul>
            ) : (
              <p className="flex items-start gap-2 text-sm font-semibold text-brand-700">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />No travel alerts for your places in the news right now.
              </p>
            )}
            {data.other_alerts.length > 0 && (
              <div className="mt-3">
                <button type="button" onClick={() => setShowOthers(!showOthers)} aria-expanded={showOthers}
                  className="flex w-full items-center justify-between rounded-xl px-1 py-1.5 text-xs font-bold text-ink-soft hover:text-brand-700">
                  {data.other_alerts.length} other alert{data.other_alerts.length > 1 ? 's' : ''} in Sri Lanka
                  <ChevronDown className={`h-4 w-4 transition ${showOthers ? 'rotate-180' : ''}`} />
                </button>
                {showOthers && (
                  <ul className="mt-2 flex flex-col gap-2.5">{data.other_alerts.map((a) => <AlertItem key={a.id} alert={a} compact />)}</ul>
                )}
              </div>
            )}
            {startsIn > 7 && (
              <p className="mt-3 rounded-xl bg-sky-50/80 px-3 py-2 text-xs text-sky-800">
                This is today’s news and your trip is {startsIn} days away. Check again in the week before you go.
              </p>
            )}
            <Footer data={data} />
          </>
        )}
      </div>
    </GlassCard>
  )
}
