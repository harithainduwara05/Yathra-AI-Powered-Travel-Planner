import { useEffect, useRef, useState } from 'react'
import { Bell, CalendarCheck, CalendarClock, CalendarX, CloudRain } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../../lib/api'

const REFRESH_MS = 30_000
const LOOKS = {
  'booking-accepted': { icon: CalendarCheck, cls: 'bg-brand-50 text-brand-700' },
  'booking-declined': { icon: CalendarX, cls: 'bg-rose-50 text-rose-700' },
  'booking-cancelled': { icon: CalendarX, cls: 'bg-slate-100 text-slate-700' },
  'booking-kept': { icon: CalendarCheck, cls: 'bg-amber-50 text-amber-700' },
  'plan-changed': { icon: CloudRain, cls: 'bg-amber-50 text-amber-700' },
  'booking-expired': { icon: CalendarClock, cls: 'bg-amber-50 text-amber-700' },
}

const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** The bell in the top bar: answers to booking requests, with the number of unread ones. */
export default function Notifications() {
  const [news, setNews] = useState({ items: [], unread: 0 })
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    let live = true
    // A failed check keeps what is already there
    const load = () => { if (!document.hidden) api.notifications().then((n) => live && setNews(n)).catch(() => {}) }
    load()
    const timer = setInterval(load, REFRESH_MS)
    document.addEventListener('visibilitychange', load)
    return () => { live = false; clearInterval(timer); document.removeEventListener('visibilitychange', load) }
  }, [])

  // Close on a click outside or on Escape
  useEffect(() => {
    if (!open) return
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  function toggle() {
    setOpen(!open)
    if (open || !news.unread) return
    api.readNotifications(news.items[0].id).catch(() => {})
    setNews((n) => ({ ...n, unread: 0 })) // the rows keep their mark until the next check
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button" onClick={toggle} aria-expanded={open}
        aria-label={news.unread ? `Notifications, ${news.unread} new` : 'Notifications'}
        className={`relative grid h-11 w-11 place-items-center rounded-full text-ink-soft transition hover:bg-white/70 hover:text-ink ${open ? 'bg-white/70' : ''}`}
      >
        <Bell className="h-5 w-5" />
        {news.unread > 0 && (
          <span className="absolute right-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-rose-600 px-1 text-[11px] font-bold text-white ring-2 ring-white">
            {news.unread > 9 ? '9+' : news.unread}
          </span>
        )}
      </button>
      {open && (
        <div className="fixed inset-x-4 top-24 z-50 rounded-3xl border border-white/80 bg-white p-2 shadow-glass-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-3 sm:w-96">
          <p className="px-3 pb-2 pt-2.5 text-sm font-extrabold text-ink">Notifications</p>
          {news.items.length === 0 ? (
            <p className="px-3 pb-4 text-sm text-ink-soft">Nothing yet. Answers to your booking requests will show up here.</p>
          ) : (
            <ul className="max-h-[60vh] overflow-y-auto">
              {news.items.map((n) => {
                const { icon: Icon, cls } = LOOKS[n.kind] ?? { icon: Bell, cls: 'bg-brand-50 text-brand-700' }
                return (
                  <li key={n.id}>
                    <Link to={n.link} onClick={() => setOpen(false)} className={`flex gap-3 rounded-2xl px-3 py-2.5 transition hover:bg-brand-50/70 ${n.read ? '' : 'bg-brand-50/50'}`}>
                      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${cls}`}><Icon className="h-[18px] w-[18px]" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-ink">{n.title}</span>
                        <span className="line-clamp-3 break-words text-sm text-ink-soft">{n.body}</span>
                        <span className="mt-0.5 block text-xs text-ink-muted">{when(n.created_at)}</span>
                      </span>
                      {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600" aria-label="New" />}
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
