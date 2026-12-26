// Travel alerts from Sri Lankan news (backend/app/news.py).
import { useEffect, useState } from 'react'
import {
  CloudRain, Construction, Fuel, HeartPulse, Megaphone, Mountain, ShieldAlert, TrainFront, Trees,
} from 'lucide-react'
import { api } from './api'

// Categories must match CATEGORIES in backend/app/news.py
export const CATEGORY_ICONS = {
  weather: CloudRain, landslide: Mountain, roads: Construction, transport: TrainFront, strike: Megaphone,
  security: ShieldAlert, health: HeartPulse, parks: Trees, utilities: Fuel,
}

export const SEVERITY = {
  high: { label: 'Serious', bar: 'bg-rose-500', chip: 'bg-rose-50 text-rose-700 ring-rose-200', icon: 'text-rose-600 bg-rose-50' },
  medium: { label: 'Expect disruption', bar: 'bg-amber-400', chip: 'bg-amber-50 text-amber-800 ring-amber-200', icon: 'text-amber-600 bg-amber-50' },
  low: { label: 'Be aware', bar: 'bg-sky-400', chip: 'bg-sky-50 text-sky-700 ring-sky-200', icon: 'text-sky-600 bg-sky-50' },
}

export function timeAgo(iso, now = Date.now()) {
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000))
  if (mins < 60) return `${mins || 1} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  return `${days} day${days > 1 ? 's' : ''} ago`
}

/** Alerts for these destination slugs (all of Sri Lanka when empty). undefined while loading. */
export function useTravelAlerts(slugs) {
  const key = [...new Set(slugs)].sort().join(',')
  const [state, setState] = useState({ key: null })
  useEffect(() => {
    let live = true
    api.travelAlerts(key)
      .then((data) => live && setState({ key, data }))
      .catch((err) => live && setState({ key, error: err.message }))
    return () => { live = false }
  }, [key])
  return state.key === key ? state : {} // never show the alerts of the previous places
}
