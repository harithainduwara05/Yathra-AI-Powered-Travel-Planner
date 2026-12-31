// Labels and helpers shared by the parts of the trip plan.

export const RISK = {
  low: { label: 'Low rain risk', short: 'Dry', cls: 'bg-emerald-50 text-emerald-700' },
  medium: { label: 'Showers likely', short: 'Showers', cls: 'bg-amber-50 text-amber-700' },
  high: { label: 'Heavy rain risk', short: 'Heavy rain', cls: 'bg-rose-50 text-rose-700' },
}

// Levels from backend/app/planner/feasibility.py
export const DRIVE = {
  ok: { label: '', cls: 'text-ink-muted' },
  long: { label: 'Long drive', cls: 'text-amber-700' },
  impossible: { label: 'Too much driving', cls: 'text-rose-700' },
}

export const hours = (h) => (h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(1)} h`)
