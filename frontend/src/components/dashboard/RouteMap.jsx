import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { ExternalLink, MapPinned } from 'lucide-react'

const SELECTED = '#059669' // brand-600
const OTHER = '#94a3b8' // slate-400

function stopIcon(label, isStart, dim) {
  return L.divIcon({
    className: '',
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    html: `<div style="display:grid;place-items:center;width:26px;height:26px;border-radius:9999px;
      background:${dim ? OTHER : isStart ? '#0c2a2f' : SELECTED};color:#fff;font:700 11px/1 system-ui,sans-serif;
      border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3)">${label}</div>`,
  })
}

/** Google Maps directions for the loop: start → stops in order → back to start. */
function googleMapsUrl(route) {
  const [start, ...stops] = route.points
  const ll = (p) => `${p.lat},${p.lon}`
  const params = new URLSearchParams({ api: '1', origin: ll(start), destination: ll(start), travelmode: 'driving' })
  if (stops.length) params.set('waypoints', stops.map(ll).join('|'))
  return `https://www.google.com/maps/dir/?${params}`
}

/**
 * Every route option on one map; the selected one is drawn on top in brand green with numbered stops.
 * focus: slugs to zoom to (one day of the trip); the other stops turn grey.
 */
export default function RouteMap({ routes, selectedId, onSelect, focus, title }) {
  const el = useRef(null)
  const map = useRef(null)
  const layer = useRef(null)
  const focusKey = focus?.join() ?? '' // a stable value for the effect below

  useEffect(() => {
    map.current = L.map(el.current, { scrollWheelZoom: false })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map.current)
    layer.current = L.layerGroup().addTo(map.current)
    return () => map.current.remove()
  }, [])

  useEffect(() => {
    const group = layer.current
    group.clearLayers()
    const selected = routes.find((r) => r.id === selectedId) ?? routes[0]
    // Others first so the selected line sits on top
    for (const r of [...routes.filter((r) => r !== selected), selected]) {
      const isSel = r === selected
      L.polyline(r.path, {
        color: isSel ? SELECTED : OTHER,
        weight: isSel ? 5 : 4,
        opacity: isSel ? 0.9 : 0.6,
        dashArray: isSel ? null : '6 8',
      })
        .bindTooltip(r.label, { sticky: true })
        .on('click', () => onSelect?.(r.id))
        .addTo(group)
    }
    const near = new Set(focusKey ? focusKey.split(',') : [])
    selected.points.forEach((p, i) => {
      const dim = near.size > 0 && !near.has(p.slug)
      L.marker([p.lat, p.lon], { icon: stopIcon(i === 0 ? 'S' : i, i === 0, dim), zIndexOffset: dim ? 0 : i === 0 ? 1000 : 500 })
        .bindTooltip(i === 0 ? `Start: ${p.name}` : `${i}. ${p.name}`)
        .addTo(group)
    })
    const area = near.size ? selected.points.filter((p) => near.has(p.slug)).map((p) => [p.lat, p.lon]) : selected.path
    map.current.fitBounds(L.latLngBounds(area), { padding: [40, 40], maxZoom: 11 })
  }, [routes, selectedId, onSelect, focusKey])

  const selected = routes.find((r) => r.id === selectedId) ?? routes[0]
  return (
    <div className="rounded-2xl bg-white/60 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
        <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
          <MapPinned className="h-4 w-4 text-brand-600" />{title ?? `Route map · ${selected.label}`}
        </h3>
        <a
          href={googleMapsUrl(selected)} target="_blank" rel="noreferrer"
          className="inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline"
        >
          Open in Google Maps<ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
      {/* isolate keeps Leaflet's z-indexes below the app's menus and dialogs */}
      <div ref={el} className="isolate h-80 w-full overflow-hidden rounded-xl sm:h-96" />
      <p className="mt-2 px-1 text-[11px] text-ink-muted">
        {selected.path_source === 'road'
          ? 'Road line from Google Maps.'
          : 'Straight lines between stops (road line needs a Google Maps key).'}
        {routes.length > 1 && ' Grey dashed lines are the other options; click one to compare.'}
        {selected.id === 'scenic' && ' Google Maps link may use expressways; choose "Avoid highways" there.'}
      </p>
    </div>
  )
}
