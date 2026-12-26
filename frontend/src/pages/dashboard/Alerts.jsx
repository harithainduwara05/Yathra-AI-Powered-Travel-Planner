import { useEffect, useState } from 'react'
import { BrainCircuit, CheckCircle2, Database, Newspaper, Rss, ShieldCheck, XCircle } from 'lucide-react'
import { AlertItem } from '../../components/news/TravelAlerts'
import GlassCard from '../../components/ui/GlassCard'
import { PageHeader } from '../../components/ui/States'
import { api } from '../../lib/api'
import { SEVERITY, timeAgo, useTravelAlerts } from '../../lib/news'
import { todayISO, tripPhase } from '../../lib/travel'

const STEPS = [
  { icon: Rss, title: 'Read', text: 'Every 15 minutes at most, YATHRA reads the RSS feeds of Sri Lankan news sites: the stories of the last 3 days.' },
  { icon: BrainCircuit, title: 'Sort', text: 'YATHRA AI reads each headline and decides if it could change a visitor’s travel, how serious it is and which places it affects. Politics, sport and business news are left out.' },
  { icon: Database, title: 'Keep', text: 'Only the headline, a link and our advice are kept, for 7 days. The full story stays on the news site: open it to read the details.' },
]

function Chip({ active, onClick, children }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${
        active ? 'bg-gradient-to-r from-brand-600 to-teal-500 text-white shadow-btn' : 'glass text-ink-soft hover:text-ink'
      }`}>
      {children}
    </button>
  )
}

function HowItWorks({ data }) {
  return (
    <GlassCard strong className="p-5 sm:p-6">
      <h2 className="text-sm font-bold text-ink">Where the news comes from</h2>
      <ol className="mt-4 flex flex-col gap-4">
        {STEPS.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon className="h-4 w-4" /></span>
            <div>
              <p className="text-sm font-bold text-ink">{title}</p>
              <p className="text-sm text-ink-soft">{text}</p>
            </div>
          </li>
        ))}
      </ol>
      {data?.sources?.length > 0 && (
        <div className="mt-5 border-t border-ink/5 pt-4">
          <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">Sources</p>
          <ul className="mt-2 flex flex-col gap-1.5">
            {data.sources.map((s) => (
              <li key={s.name} className="flex items-center gap-2 text-sm">
                {s.ok ? <CheckCircle2 className="h-4 w-4 text-brand-600" /> : <XCircle className="h-4 w-4 text-rose-500" />}
                <span className="font-semibold text-ink">{s.name}</span>
                <span className="text-ink-muted">{s.ok ? 'read' : 'could not be reached'}</span>
              </li>
            ))}
          </ul>
          {data.updated_at && <p className="mt-2 text-[11px] text-ink-muted">Last checked {timeAgo(data.updated_at)}.</p>}
        </div>
      )}
      <p className="mt-4 text-[11px] text-ink-muted">
        The AI can be wrong. Always follow official notices (Disaster Management Centre, police, Met Department).
      </p>
    </GlassCard>
  )
}

/** All travel alerts in Sri Lanka, or those for one of the user's coming trips. */
export default function Alerts() {
  const [trips, setTrips] = useState([])
  const [tripId, setTripId] = useState(null)
  useEffect(() => {
    const today = todayISO()
    api.trips()
      .then((all) => setTrips(all.filter((t) => ['upcoming', 'active'].includes(tripPhase(t, today)))))
      .catch(() => setTrips([])) // without trips the page still shows all of Sri Lanka
  }, [])

  const trip = trips.find((t) => t.id === tripId)
  const { data, error } = useTravelAlerts(trip ? [trip.start_city, ...trip.destinations] : [])
  const counts = Object.fromEntries(Object.keys(SEVERITY).map((k) => [k, data?.alerts.filter((a) => a.severity === k).length ?? 0]))

  return (
    <>
      <PageHeader eyebrow="From today’s Sri Lankan news" title="Live alerts"
        subtitle="Floods, landslides, road and train trouble, strikes and other news that could change your travel." />

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            <Chip active={!trip} onClick={() => setTripId(null)}>All of Sri Lanka</Chip>
            {trips.map((t) => <Chip key={t.id} active={t.id === tripId} onClick={() => setTripId(t.id)}>{t.title}</Chip>)}
          </div>

          <GlassCard strong className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
                <Newspaper className="h-4 w-4 text-brand-600" />{trip ? `For ${trip.title}` : 'Across Sri Lanka'}
              </h2>
              {data && data.alerts.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(counts).filter(([, n]) => n).map(([k, n]) => (
                    <span key={k} className={`rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ${SEVERITY[k].chip}`}>{n} {SEVERITY[k].label.toLowerCase()}</span>
                  ))}
                </div>
              )}
            </div>
            <div className="mt-4">
              {error && <p className="text-sm text-rose-600">{error}</p>}
              {!data && !error && <p className="text-sm text-ink-muted">Reading today’s news…</p>}
              {data && (data.alerts.length ? (
                <ul className="flex flex-col gap-2.5">{data.alerts.map((a) => <AlertItem key={a.id} alert={a} />)}</ul>
              ) : (
                <p className="flex items-center gap-2 text-sm font-semibold text-brand-700">
                  <ShieldCheck className="h-4 w-4" />No travel alerts {trip ? 'for this trip’s places' : 'in Sri Lanka'} in the last 3 days.
                </p>
              ))}
            </div>
          </GlassCard>

          {trip && data?.other_alerts.length > 0 && (
            <GlassCard className="p-5 sm:p-6">
              <h2 className="text-sm font-bold text-ink">Elsewhere in Sri Lanka</h2>
              <ul className="mt-4 flex flex-col gap-2.5">{data.other_alerts.map((a) => <AlertItem key={a.id} alert={a} compact />)}</ul>
            </GlassCard>
          )}
        </div>

        <div><HowItWorks data={data} /></div>
      </div>
    </>
  )
}
