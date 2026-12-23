import { useMemo, useState } from 'react'
import GlassCard from '../ui/GlassCard'
import { formatLKR } from '../../lib/travel'

const DAY = 86_400_000
const utcDay = (date) => Math.floor(date.getTime() / DAY)
const dayLabel = (day) => new Date(day * DAY).toLocaleDateString('en-GB', {
  day: 'numeric', month: 'short', timeZone: 'UTC',
})

/** Group requests by their creation date. Value reflects currently accepted requests. */
function growthSeries(bookings, days, metric, today = utcDay(new Date())) {
  const start = today - days + 1
  const size = days === 7 ? 1 : days === 30 ? 5 : 7
  const bins = Array.from({ length: Math.ceil(days / size) }, (_, i) => ({
    start: start + i * size, end: Math.min(start + (i + 1) * size - 1, today), value: 0,
  }))
  let previous = 0
  for (const booking of bookings) {
    const day = utcDay(new Date(booking.created_at))
    if (!Number.isFinite(day) || day > today || day < start - days) continue
    const value = metric === 'value' ? (booking.status === 'accepted' ? Number(booking.total_lkr) : 0) : 1
    if (day < start) previous += value
    else bins[Math.floor((day - start) / size)].value += value
  }
  return { bins, previous, total: bins.reduce((sum, bin) => sum + bin.value, 0) }
}

export default function BusinessGrowthChart({ bookings }) {
  const [days, setDays] = useState(30)
  const [metric, setMetric] = useState('requests')
  const { bins, previous, total } = useMemo(() => growthSeries(bookings, days, metric), [bookings, days, metric])
  const max = Math.max(1, ...bins.map((b) => b.value))
  const display = (n) => metric === 'value' ? formatLKR(n) : String(n)
  const change = previous ? ((total - previous) / previous) * 100 : null
  const width = 600
  const plotHeight = 130
  const step = width / bins.length

  return (
    <GlassCard strong className="min-w-0 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-ink">Performance Analysis</h2>
          <p className="mt-1 text-xs text-ink-soft">Booking activity by request date (UTC)</p>
        </div>
        <label className="text-xs font-semibold text-ink-soft">
          Period
          <select className="ml-2 rounded-lg border border-brand-200 bg-white p-2 text-sm text-ink" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {[7, 30, 90].map((n) => <option key={n} value={n}>Last {n} days</option>)}
          </select>
        </label>
      </div>
      <div className="mt-4 flex flex-wrap gap-2" aria-label="Chart measure">
        {[['requests', 'Requests'], ['value', 'Accepted value']].map(([key, label]) => (
          <button key={key} type="button" aria-pressed={metric === key} onClick={() => setMetric(key)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${metric === key ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-700'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-baseline gap-3">
        <span className="text-2xl font-extrabold text-ink">{display(total)}</span>
        {change !== null && <span className="text-xs font-semibold text-ink-soft">{change > 0 ? '+' : ''}{change.toFixed(1)}% vs previous {days} days</span>}
      </div>
      {total === 0 && previous === 0 && <p className="mt-2 text-sm text-ink-soft">No {metric === 'value' ? 'accepted booking value' : 'booking requests'} in this period yet.</p>}
      <svg className="mt-4 w-full overflow-visible" viewBox="0 0 660 175" role="img" aria-label={`${metric === 'value' ? 'Accepted booking value' : 'Booking requests'} over the last ${days} days: ${display(total)}`}>
        {[0, 0.5, 1].map((fraction) => (
          <g key={fraction}>
            <line x1="55" x2="655" y1={10 + plotHeight * (1 - fraction)} y2={10 + plotHeight * (1 - fraction)} stroke="currentColor" opacity=".12" />
            <text x="48" y={14 + plotHeight * (1 - fraction)} textAnchor="end" fontSize="11" fill="currentColor" opacity=".75">
              {Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(max * fraction)}
            </text>
          </g>
        ))}
        {bins.map((bin, i) => {
          const height = (bin.value / max) * plotHeight
          return (
            <g key={bin.start}>
              <rect x={55 + i * step + step * .16} y={140 - height} width={step * .68} height={height} rx="3" fill="#159777">
                <title>{dayLabel(bin.start)}{bin.end !== bin.start ? ` – ${dayLabel(bin.end)}` : ''}: {display(bin.value)}</title>
              </rect>
              {(i === 0 || i === bins.length - 1 || (i % Math.ceil(bins.length / 4) === 0 && i < bins.length - 2)) &&
                <text x={55 + (i + .5) * step} y="160" textAnchor="middle" fontSize="11" fill="currentColor" opacity=".75">{dayLabel(bin.start)}</text>}
            </g>
          )
        })}
      </svg>
      <p className="text-xs text-ink-soft">{metric === 'value' ? 'Accepted request totals by request date. This is not collected revenue.' : 'Includes all request statuses. Longer periods group requests into multi-day intervals.'}</p>
    </GlassCard>
  )
}
