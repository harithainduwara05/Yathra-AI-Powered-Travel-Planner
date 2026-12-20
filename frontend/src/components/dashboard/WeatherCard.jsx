import { useEffect, useState } from 'react'
import { Droplets, MapPin, Wind } from 'lucide-react'
import { api } from '../../lib/api'
import { describeWeather, formatDate } from '../../lib/travel'
import GlassCard from '../ui/GlassCard'
import { Spinner } from '../ui/States'

/** Loads weather for one place. Returns { weather, error } (weather undefined while loading). */
// eslint-disable-next-line react-refresh/only-export-components
export function useWeather(slug) {
  const [state, setState] = useState({ slug: null, weather: undefined, error: '' })
  useEffect(() => {
    if (!slug) return
    let live = true
    api
      .weather(slug)
      .then((weather) => live && setState({ slug, weather, error: '' }))
      .catch((err) => live && setState({ slug, weather: null, error: err.message }))
    return () => { live = false }
  }, [slug])
  // Ignore a result that belongs to the previous place while the new one loads
  return state.slug === slug ? state : { weather: undefined, error: '' }
}

/** Pass `state` (from useWeather) when the parent already loaded the weather, to avoid a second request. */
export default function WeatherCard({ slug, state, caption, className = '' }) {
  const own = useWeather(state ? null : slug)
  const { weather, error } = state ?? own

  return (
    <GlassCard strong className={`p-5 ${className}`}>
      <div className="flex items-center justify-between">
        <p className="text-sm font-bold text-ink">Weather</p>
        {caption && <p className="text-xs font-semibold text-ink-muted">{caption}</p>}
      </div>

      {weather === undefined && <div className="grid h-40 place-items-center"><Spinner /></div>}
      {error && <p className="mt-4 text-sm text-ink-muted">{error}</p>}

      {weather && (() => {
        const now = describeWeather(weather.current.weather_code)
        const Icon = now.icon
        return (
          <>
            <div className="mt-3 flex items-center gap-4">
              <span className="grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-amber-100 to-sky-100">
                <Icon className="h-9 w-9 text-amber-500" />
              </span>
              <div>
                <p className="text-4xl font-extrabold tracking-tight text-ink">{Math.round(weather.current.temperature)}°C</p>
                <p className="flex items-center gap-1 text-sm font-semibold text-ink-soft">
                  <MapPin className="h-3.5 w-3.5" />{weather.name} · {now.label}
                </p>
              </div>
            </div>
            <div className="mt-3 flex gap-4 text-xs font-semibold text-ink-muted">
              <span className="flex items-center gap-1"><Droplets className="h-3.5 w-3.5" />{weather.current.humidity}% humidity</span>
              <span className="flex items-center gap-1"><Wind className="h-3.5 w-3.5" />{Math.round(weather.current.wind_speed)} km/h</span>
            </div>
            <ul className="mt-4 grid grid-cols-5 gap-1.5">
              {weather.daily.slice(0, 5).map((d) => {
                const DayIcon = describeWeather(d.weather_code).icon
                return (
                  <li key={d.date} className="flex flex-col items-center gap-1 rounded-2xl bg-white/60 py-2 text-center" title={describeWeather(d.weather_code).label}>
                    <span className="text-[11px] font-bold text-ink-muted">{formatDate(d.date, { weekday: 'short' })}</span>
                    <DayIcon className="h-5 w-5 text-brand-600" />
                    <span className="text-xs font-bold text-ink">{Math.round(d.temp_max)}°</span>
                    <span className="text-[10px] font-semibold text-sky-600">{d.rain_chance ?? 0}%</span>
                  </li>
                )
              })}
            </ul>
            <p className="mt-3 text-[11px] text-ink-muted">Forecast by Open-Meteo · % = chance of rain</p>
          </>
        )
      })()}
    </GlassCard>
  )
}
