import { useEffect, useRef, useState } from 'react'
import { CalendarCheck, Check, ChevronDown, Compass, LayoutDashboard, LogOut, Plus, Store } from 'lucide-react'
import { Link, Navigate, NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { PartnerProvider, usePartner } from '../../context/PartnerContext'
import { categoryOf } from '../../lib/partners'
import { isOutage } from '../errors/codes'
import ErrorPage from '../errors/ErrorPage'
import Logo from '../Logo'
import { ErrorState, Spinner } from '../ui/States'

const item = 'flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-sm font-semibold transition'

/** The business being managed; opens a menu to switch business, add one, or go back to travelling. */
function BusinessMenu() {
  const { user, logout } = useAuth()
  const { businesses, business, select } = usePartner()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const Icon = categoryOf(business.category).icon

  useEffect(() => {
    if (!open) return
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`${business.name}: open menu`}
        className={`flex items-center gap-3 rounded-full py-1.5 pl-1.5 pr-3 text-left transition hover:bg-white/70 ${open ? 'bg-white/70' : ''}`}
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-teal-600 text-white shadow-btn"><Icon className="h-5 w-5" /></span>
        <span className="hidden min-w-0 sm:block">
          <span className="block max-w-48 truncate text-sm font-bold leading-tight text-ink">{business.name}</span>
          <span className="block max-w-48 truncate text-xs leading-tight text-ink-muted">{user.full_name}</span>
        </span>
        <ChevronDown className={`h-4 w-4 text-ink-muted transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-3 w-72 max-w-[calc(100vw-3rem)] max-h-[70dvh] overflow-y-auto rounded-3xl border border-white/80 bg-white/95 p-2 shadow-glass-lg backdrop-blur-2xl">
          <p className="px-3.5 pb-1 pt-2 text-[11px] font-bold uppercase tracking-[0.16em] text-ink-muted">Your businesses</p>
          {businesses.map((b) => (
            <button key={b.id} type="button" onClick={() => { select(b.id); setOpen(false) }} className={`${item} text-ink-soft hover:bg-brand-50 hover:text-ink`}>
              <Store className="h-[18px] w-[18px] shrink-0" />
              <span className="flex-1 truncate">{b.name}</span>
              {b.id === business.id && <Check className="h-4 w-4 shrink-0 text-brand-600" />}
            </button>
          ))}
          <Link to="/partners/join" className={`${item} text-brand-700 hover:bg-brand-50`}><Plus className="h-[18px] w-[18px]" />Add another business</Link>
          <div className="mt-1 border-t border-ink/10 pt-1">
            <Link to="/" className={`${item} text-ink-soft hover:bg-brand-50 hover:text-ink`}><Compass className="h-[18px] w-[18px]" />Traveller site</Link>
            <button type="button" onClick={logout} className={`${item} text-rose-600 hover:bg-rose-50`}><LogOut className="h-[18px] w-[18px]" />Log out</button>
          </div>
        </div>
      )}
    </div>
  )
}

function Shell() {
  const { businesses, business, error, errorStatus, reload, waiting } = usePartner()

  if (error && !businesses && isOutage(errorStatus)) return <ErrorPage code={errorStatus} onRetry={reload} home="/partners" />
  if (error && !businesses) return <div className="grid min-h-[100svh] place-items-center p-5"><ErrorState message={error} onRetry={reload} /></div>
  if (!businesses) return <Spinner full />
  if (!business) return <Navigate to="/partners/join" replace />

  const nav = [
    { to: '/partners/dashboard', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/partners/dashboard/bookings', label: 'Bookings', icon: CalendarCheck, badge: waiting },
    { to: '/partners/dashboard/services', label: categoryOf(business.category).services, icon: categoryOf(business.category).icon },
    { to: '/partners/dashboard/business', label: 'Business', icon: Store },
  ]

  return (
    <div className="partner-ui partner-dashboard relative isolate min-h-[100svh]">
      <header className="sticky top-0 z-40 pt-3 sm:pt-4">
        <div className="container-page">
          <div className="glass-strong flex items-center justify-between rounded-[1.6rem] px-4 py-2 sm:px-5">
            <Logo to="/partners" tagline="Partners" />
            <BusinessMenu />
          </div>
        </div>
      </header>

      <nav aria-label="Partner dashboard" className="container-page mt-4">
        <ul className="partner-tabs glass rounded-3xl p-1.5">
          {nav.map(({ to, label, icon: Icon, end, badge }) => (
            <li key={to}>
              <NavLink
                to={to} end={end}
                className={({ isActive }) => `flex flex-col items-center justify-center gap-1 rounded-2xl px-0.5 py-2 text-xs font-semibold transition sm:flex-row sm:gap-2 sm:px-5 sm:py-2.5 sm:text-sm ${
                  isActive ? 'bg-brand-700 text-white shadow-sm' : 'text-ink-soft hover:bg-white/80 hover:text-ink'
                }`}
              >
                <span className="relative flex items-center">
                  <Icon className="h-[18px] w-[18px]" />
                  {badge > 0 && <span className="absolute left-full -top-1.5 ml-0.5 grid sm:static sm:ml-1 h-4 min-w-4 place-items-center rounded-full bg-amber-200 px-1 text-[10px] font-bold text-amber-950" aria-label={`${badge} waiting`}>{badge}</span>}
                </span>
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      {/* key: switching business starts each page fresh, so no form keeps the other one's values */}
      <main key={business.id} className="container-page py-6"><Outlet /></main>
    </div>
  )
}

export default function PartnerLayout() {
  return <PartnerProvider><Shell /></PartnerProvider>
}
