import { lazy, Suspense } from 'react'
import { ArrowLeft, ArrowRight, Car, CloudRain, House, MapPin, Sparkles } from 'lucide-react'
import { formatDate } from '../../../lib/travel'
import { Spinner } from '../../ui/States'
import { Pill } from './bits'
import { DRIVE, hours, RISK } from './labels'
import { PartnerPick } from './PlanPartners'

const RouteMap = lazy(() => import('../RouteMap')) // Leaflet loads only when a map is shown

const longDate = (iso) => formatDate(iso, { weekday: 'long', day: 'numeric', month: 'long' })

/** Partner lines the planner added to the day; the partner cards show the same thing. */
const isPartnerLine = (text, picks) => picks.some((p) => text.includes(p.business) && text.includes(`${p.service} (LKR`))

function DayButton({ day, level, selected, onSelect }) {
  return (
    <button
      type="button" aria-pressed={selected} onClick={() => onSelect(day.day)}
      className={`flex w-40 shrink-0 flex-col rounded-2xl p-3 text-left transition
        ${selected ? 'bg-ink text-white shadow-glass' : 'bg-white/70 text-ink hover:bg-white'}`}
    >
      <span className={`text-[11px] font-bold ${selected ? 'text-white/70' : 'text-ink-muted'}`}>
        Day {day.day} · {formatDate(day.date, { weekday: 'short', day: 'numeric' })}
      </span>
      <span className="mt-0.5 truncate text-sm font-bold">{day.stops.map((s) => s.name).join(', ')}</span>
      <span className="mt-2 flex items-center gap-2 whitespace-nowrap text-[11px] font-semibold">
        <span className={`inline-flex items-center gap-1 ${selected ? '' : DRIVE[level].cls}`}>
          <Car className="h-3 w-3" />{day.drive?.km ? hours(day.drive.hours) : 'No drive'}
        </span>
        {day.risk !== 'low' && <span className={`inline-flex items-center gap-1 ${selected ? '' : 'text-sky-700'}`}><CloudRain className="h-3 w-3" />{RISK[day.risk].short}</span>}
      </span>
    </button>
  )
}

/** Pick a day, see its drives, things to do and partners, with the map zoomed to that part of the route. */
export default function DayExplorer({ plan, route, picks, dayNo, onDay, onOpen }) {
  const days = plan.itinerary
  const index = Math.max(0, days.findIndex((d) => d.day === dayNo))
  const day = days[index]
  const levelOf = (d) => plan.feasibility?.days.find((x) => x.day === d.day)?.level ?? 'ok'
  const level = levelOf(day)

  const nameOf = Object.fromEntries(route.points.map((p) => [p.slug, p.name]))
  const legs = (day.drive?.legs ?? [])
    .map((text) => ({ text, leg: route.legs.find((l) => `${nameOf[l.from]} → ${nameOf[l.to]}` === text) }))
    .filter(({ leg }) => !leg || leg.distance_km > 0)
  const focus = [...new Set([...legs.flatMap(({ leg }) => (leg ? [leg.from, leg.to] : [])), ...day.stops.map((s) => s.slug)])]

  const today = picks.filter((p) => p.days.includes(day.day) && (p.group !== 'vehicle' || p.days[0] === day.day))
  const activities = day.activities.filter((a) => !isPartnerLine(a, picks))

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Days" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
        {days.map((d, i) => <DayButton key={d.day} day={d} level={levelOf(d)} selected={i === index} onSelect={onDay} />)}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-live="polite" className="flex min-w-0 flex-col gap-4 rounded-2xl bg-white/60 p-4 sm:p-5">
          <div>
            <p className="text-xs font-bold text-brand-700">Day {day.day} · {longDate(day.date)}</p>
            <h3 className="mt-0.5 text-lg font-extrabold tracking-tight text-ink">{day.title}</h3>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Pill className={RISK[day.risk].cls}><CloudRain className="h-3 w-3" />{RISK[day.risk].label}</Pill>
              {level !== 'ok' && <Pill className={level === 'impossible' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}><Car className="h-3 w-3" />{DRIVE[level].label}</Pill>}
            </div>
            {day.weather_note && <p className="mt-2 text-sm text-ink-soft">{day.weather_note}</p>}
          </div>

          {legs.length > 0 && (
            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-ink-soft"><Car className="h-3.5 w-3.5" />On the road</h4>
              <ul className="flex flex-col gap-1.5">
                {legs.map(({ text, leg }) => (
                  <li key={text} className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-xl bg-white/70 px-3 py-2 text-sm">
                    <span className="font-semibold text-ink">{text}</span>
                    {leg && <span className="text-xs text-ink-soft">{Math.round(leg.distance_km)} km · {hours(leg.drive_hours)}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {activities.length > 0 && (
            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-ink-soft"><Sparkles className="h-3.5 w-3.5" />Things to do</h4>
              <ul className="flex flex-col gap-1.5">
                {activities.map((a) => (
                  <li key={a} className="flex gap-2 text-sm text-ink"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />{a}</li>
                ))}
              </ul>
            </div>
          )}

          {today.length > 0 && (
            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-ink-soft"><House className="h-3.5 w-3.5" />Partners for this day</h4>
              <ul className="flex flex-col gap-2">
                {today.map((p) => <li key={`${p.group}-${p.service_id}`}><PartnerPick pick={p} onOpen={onOpen} /></li>)}
              </ul>
            </div>
          )}

          <div className="mt-auto flex justify-between gap-2 border-t border-ink/10 pt-3 text-sm font-bold">
            <button type="button" disabled={index === 0} onClick={() => onDay(days[index - 1].day)}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-ink-soft hover:text-brand-700 disabled:invisible">
              <ArrowLeft className="h-4 w-4" />Day {day.day - 1}
            </button>
            <button type="button" disabled={index === days.length - 1} onClick={() => onDay(days[index + 1].day)}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-brand-700 hover:text-brand-800 disabled:invisible">
              Day {day.day + 1}<ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>

        <Suspense fallback={<div className="grid h-80 place-items-center rounded-2xl bg-white/60"><Spinner /></div>}>
          <RouteMap routes={[route]} selectedId={route.id} focus={focus} title={`Day ${day.day} on the map`} />
        </Suspense>
      </div>
    </div>
  )
}
