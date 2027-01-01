// Labels, icons and small helpers shared by the dashboard pages.
// The allowed values must match backend/app/catalog.py.
import {
  Bus, Camera, Car, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun,
  Footprints, Landmark, Leaf, Mountain, PawPrint, Shuffle, Sun, Tent, Train, Utensils, Waves,
} from 'lucide-react'

export const INTERESTS = [
  { value: 'beach', label: 'Beaches', icon: Waves },
  { value: 'culture', label: 'Culture', icon: Landmark },
  { value: 'history', label: 'History', icon: Landmark },
  { value: 'nature', label: 'Nature', icon: Leaf },
  { value: 'wildlife', label: 'Wildlife', icon: PawPrint },
  { value: 'hiking', label: 'Hiking', icon: Mountain },
  { value: 'food', label: 'Food', icon: Utensils },
  { value: 'adventure', label: 'Adventure', icon: Tent },
  { value: 'relaxation', label: 'Relaxation', icon: Footprints },
  { value: 'photography', label: 'Photography', icon: Camera },
]

// perDay = rough spend per person per day in LKR, used only as a hint in the trip form
export const TRAVEL_STYLES = [
  { value: 'budget', label: 'Budget', hint: 'Guesthouses, local food, buses and trains', perDay: 8000 },
  { value: 'comfort', label: 'Comfort', hint: 'Mid-range hotels and a private driver at times', perDay: 20000 },
  { value: 'luxury', label: 'Luxury', hint: 'Boutique stays, private transfers, fine dining', perDay: 50000 },
]

export const TRANSPORT = [
  { value: 'private_vehicle', label: 'Private vehicle', icon: Car },
  { value: 'public_transport', label: 'Bus', icon: Bus },
  { value: 'train', label: 'Train', icon: Train },
  { value: 'mixed', label: 'Mixed', icon: Shuffle },
]

export const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'si', label: 'සිංහල' },
  { value: 'ta', label: 'தமிழ்' },
]

/** 'Kasun Perera' → 'KP' (for avatars). */
export const initials = (name = '') =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('')

export const labelOf = (list, value) => list.find((x) => x.value === value)?.label ?? value

// ---- Dates (trip dates are plain 'YYYY-MM-DD' strings) ----

/** Today in Sri Lanka, where the trips are (the backend uses the same day). */
export const todayISO = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10)

const toUTC = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

/** Whole days from a to b (b − a). */
export const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 86_400_000)

/** The date n days after iso (n may be negative). */
export function addDays(iso, n) {
  return new Date(toUTC(iso) + n * 86_400_000).toISOString().slice(0, 10)
}

export const tripLength = (trip) => daysBetween(trip.start_date, trip.end_date) + 1

export function formatDate(iso, opts = { day: 'numeric', month: 'short' }) {
  return new Date(toUTC(iso)).toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts })
}

export function formatRange(start, end) {
  const year = { day: 'numeric', month: 'short', year: 'numeric' }
  if (start === end) return formatDate(start, year)
  return `${formatDate(start)} – ${formatDate(end, year)}`
}

/** 'Sat 2 Jan, 14:30' for a time from the server, on the clock of the person looking. */
export const formatTime = (iso) =>
  new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export const formatLKR = (n) => `LKR ${Math.round(n).toLocaleString('en-US')}`

/** draft | upcoming | active | past */
export function tripPhase(trip, today = todayISO()) {
  if (trip.status === 'draft') return 'draft'
  if (trip.end_date < today) return 'past'
  if (trip.start_date <= today) return 'active'
  return 'upcoming'
}

export const PHASES = {
  upcoming: { label: 'Upcoming', cls: 'bg-brand-50 text-brand-700 border-brand-200' },
  active: { label: 'On the road', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  past: { label: 'Completed', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  draft: { label: 'Draft', cls: 'bg-white/70 text-ink-muted border-ink/10' },
}

// ---- Weather (WMO weather codes from Open-Meteo) ----

export function describeWeather(code) {
  if (code === 0) return { label: 'Clear sky', icon: Sun }
  if (code <= 2) return { label: 'Partly cloudy', icon: CloudSun }
  if (code === 3) return { label: 'Overcast', icon: Cloud }
  if (code <= 48) return { label: 'Fog', icon: CloudFog }
  if (code <= 57) return { label: 'Drizzle', icon: CloudDrizzle }
  if (code <= 67) return { label: 'Rain', icon: CloudRain }
  if (code <= 77) return { label: 'Snow', icon: CloudSnow }
  if (code <= 82) return { label: 'Rain showers', icon: CloudRain }
  if (code <= 86) return { label: 'Snow showers', icon: CloudSnow }
  return { label: 'Thunderstorm', icon: CloudLightning }
}

/** Forecast days that fall inside [start, end] and look bad for outdoor plans. */
export function weatherWarnings(weather, start, end) {
  if (!weather) return []
  return weather.daily
    .filter((d) => d.date >= start && d.date <= end)
    .filter((d) => d.weather_code >= 95 || (d.rain_chance ?? 0) >= 70)
    .map((d) => ({
      date: d.date,
      place: weather.name,
      storm: d.weather_code >= 95,
      rain_chance: d.rain_chance,
    }))
}
