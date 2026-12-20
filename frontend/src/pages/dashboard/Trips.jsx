import { useEffect, useState } from 'react'
import { Map, Plus } from 'lucide-react'
import TripCard from '../../components/dashboard/TripCard'
import Button from '../../components/ui/Button'
import GlassCard from '../../components/ui/GlassCard'
import { ErrorState, PageHeader, Spinner } from '../../components/ui/States'
import { api } from '../../lib/api'
import { todayISO, tripPhase } from '../../lib/travel'

const TABS = [
  { key: 'ahead', label: 'Upcoming', phases: ['active', 'upcoming'], empty: 'No upcoming trips yet.' },
  { key: 'draft', label: 'Drafts', phases: ['draft'], empty: 'No drafts. Trips you save as a draft show up here.' },
  { key: 'past', label: 'Past', phases: ['past'], empty: 'Trips you have finished show up here.' },
]

export default function Trips() {
  const [trips, setTrips] = useState()
  const [error, setError] = useState('')
  const [tab, setTab] = useState('ahead')

  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    api.trips().then(setTrips).catch((err) => setError(err.message))
  }, [attempt])
  const retry = () => { setError(''); setAttempt((n) => n + 1) }

  if (error) return <ErrorState message={error} onRetry={retry} />
  if (!trips) return <Spinner full />

  const today = todayISO()
  const byTab = Object.fromEntries(TABS.map((t) => [t.key, trips.filter((trip) => t.phases.includes(tripPhase(trip, today)))]))
  // Past trips read best newest first; the rest soonest first (the API sorts by start date)
  byTab.past.reverse()
  const current = TABS.find((t) => t.key === tab)
  const list = byTab[tab]

  return (
    <>
      <PageHeader
        title="My trips"
        subtitle="Everything you have planned, in progress and completed."
        actions={<Button to="/dashboard/trips/new"><Plus className="h-4 w-4" />Plan a trip</Button>}
      />

      <div className="glass mb-5 inline-flex rounded-full p-1" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              tab === t.key ? 'bg-white text-brand-700 shadow-glass' : 'text-ink-soft hover:text-ink'
            }`}
          >
            {t.label} <span className="ml-1 text-xs text-ink-muted">{byTab[t.key].length}</span>
          </button>
        ))}
      </div>

      {list.length ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((trip) => <TripCard key={trip.id} trip={trip} />)}
        </div>
      ) : (
        <GlassCard strong className="flex flex-col items-center gap-3 p-10 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-600"><Map className="h-7 w-7" /></span>
          <p className="font-semibold text-ink">{current.empty}</p>
          {tab !== 'past' && <Button to="/dashboard/trips/new" size="sm"><Plus className="h-4 w-4" />Plan a trip</Button>}
        </GlassCard>
      )}
    </>
  )
}
