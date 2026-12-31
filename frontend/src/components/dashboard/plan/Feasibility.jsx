import { CalendarPlus, MapPinOff, TriangleAlert } from 'lucide-react'
import { addDays, formatDate, tripLength } from '../../../lib/travel'

const names = (stops) => new Intl.ListFormat('en', { type: 'conjunction' }).format(stops.map((s) => s.name))

function fixText(fix, trip) {
  const more = fix.days > tripLength(trip) && `Make it ${fix.days} days (until ${formatDate(addDays(trip.start_date, fix.days - 1))})`
  const drop = fix.drop.length > 0 && `eave out ${names(fix.drop)}`
  if (more && drop) return `${more} and l${drop}`
  return more || `L${drop}`
}

/** Warns when a day has too much driving. Each fix changes the trip and plans it again. */
export default function Feasibility({ check, trip, busy, onFix }) {
  if (!check || check.level === 'ok') return null
  const bad = check.level === 'impossible'
  return (
    <div role={bad ? 'alert' : 'status'} className={`rounded-2xl border p-4 ${bad ? 'border-rose-200 bg-rose-50/90' : 'border-amber-200 bg-amber-50/90'}`}>
      <p className={`flex items-center gap-2 font-bold ${bad ? 'text-rose-800' : 'text-amber-800'}`}>
        <TriangleAlert className="h-5 w-5 shrink-0" />{bad ? 'This trip does not fit in your days' : 'One of your days is mostly driving'}
      </p>
      <p className={`mt-1 text-sm ${bad ? 'text-rose-800' : 'text-amber-800'}`}>{check.message}</p>
      {check.fixes.length > 0 && (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            {check.fixes.map((fix) => {
              const text = fixText(fix, trip)
              const Icon = fix.days > tripLength(trip) ? CalendarPlus : MapPinOff
              return (
                <button key={text} type="button" disabled={busy} onClick={() => onFix(fix)}
                  className="inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-2.5 text-left text-sm font-bold text-ink shadow-sm ring-1 ring-ink/10 transition hover:text-brand-700 hover:ring-brand-400 disabled:opacity-60">
                  <Icon className="h-4 w-4 shrink-0 text-brand-600" />{text}
                </button>
              )
            })}
          </div>
          <p className="mt-2 text-xs text-ink-soft">This changes your trip and plans it again. You can change it back with Edit.</p>
        </>
      )}
    </div>
  )
}
