import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LocateFixed } from 'lucide-react'
import Button from '../ui/Button'

const PIN = L.divIcon({
  className: '',
  iconSize: [32, 40],
  iconAnchor: [16, 38],
  html: `<svg viewBox="0 0 32 40" width="32" height="40"><path d="M16 38S30 25 30 15a14 14 0 1 0-28 0c0 10 14 23 14 23z" fill="#059669" stroke="#fff" stroke-width="2.5"/><circle cx="16" cy="15" r="5" fill="#fff"/></svg>`,
})
const inSriLanka = (lat, lon) => lat >= 5.8 && lat <= 9.95 && lon >= 79.4 && lon <= 82
const round = (n) => Math.round(n * 1e5) / 1e5

/** Map with one pin: click or drag to move it. */
export default function LocationPicker({ lat, lon, onChange, destinations }) {
  const el = useRef(null)
  const map = useRef(null)
  const marker = useRef(null)
  const change = useRef(onChange)
  const [message, setMessage] = useState('')

  useEffect(() => { change.current = onChange })

  const place = useRef((la, lo) => {
    if (!inSriLanka(la, lo)) return setMessage('Choose a place in Sri Lanka.')
    setMessage('')
    change.current(round(la), round(lo))
  })

  useEffect(() => {
    const m = L.map(el.current, { scrollWheelZoom: false }).setView([7.75, 80.7], 7)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m)
    m.on('click', (e) => place.current(e.latlng.lat, e.latlng.lng))
    map.current = m
    return () => { m.remove(); marker.current = null }
  }, [])

  useEffect(() => {
    if (lat == null) return
    if (!marker.current) {
      marker.current = L.marker([lat, lon], { icon: PIN, draggable: true, alt: 'Your business' })
        .on('dragend', (e) => {
          const p = e.target.getLatLng()
          if (!inSriLanka(p.lat, p.lng)) e.target.setLatLng(e.target.options.saved)
          place.current(p.lat, p.lng)
        })
        .addTo(map.current)
      map.current.setView([lat, lon], Math.max(map.current.getZoom(), 13))
    }
    marker.current.options.saved = [lat, lon]
    marker.current.setLatLng([lat, lon])
  }, [lat, lon])

  function locate() {
    if (!navigator.geolocation) return setMessage('Your browser cannot share its location. Tap the map instead.')
    setMessage('Finding you…')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        place.current(coords.latitude, coords.longitude)
        if (inSriLanka(coords.latitude, coords.longitude)) map.current?.setView([coords.latitude, coords.longitude], 16)
      },
      () => setMessage('Could not get your location. Tap the map instead.'),
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select
          aria-label="Jump the map to a town"
          defaultValue=""
          onChange={(e) => {
            const d = destinations.find((x) => x.slug === e.target.value)
            if (d) map.current.setView([d.lat, d.lon], 13)
          }}
          className="h-10 cursor-pointer rounded-full border border-white/80 bg-white/70 px-4 text-sm font-semibold text-ink-soft outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-500/15"
        >
          <option value="" disabled>Jump to a town…</option>
          {destinations.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}
        </select>
        <Button type="button" variant="glass" size="sm" onClick={locate}><LocateFixed className="h-4 w-4 text-brand-600" />I’m there now</Button>
      </div>
      {/* isolate keeps Leaflet's z-indexes below the app's menus and dialogs */}
      <div ref={el} className="isolate h-72 w-full overflow-hidden rounded-2xl sm:h-80" />
      <p className="mt-2 text-xs text-ink-muted" role="status">
        {message || (lat == null ? 'Tap the map where your business is.' : 'Drag the pin or tap again to move it.')}
      </p>
    </div>
  )
}
