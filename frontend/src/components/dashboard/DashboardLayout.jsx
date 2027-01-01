import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, CalendarCheck, ChevronDown, Compass, LayoutDashboard, LogOut, Map, Plus, UserRound, Van } from 'lucide-react'
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import Photo, { BLURRED } from '../ui/Photo'
import { useAuth } from '../../context/AuthContext'
import { useProfile } from '../../context/ProfileContext'
import { formatTime, initials } from '../../lib/travel'
import ChatPanel from '../assistant/ChatPanel'
import VanLauncher from '../assistant/VanLauncher'
import Logo from '../Logo'
import Notifications from './Notifications'
import { ErrorState, Spinner } from '../ui/States'

const NAV = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/dashboard/trips/new', label: 'Plan a trip', icon: Plus },
  { to: '/dashboard/trips', label: 'My trips', icon: Map, exclude: '/dashboard/trips/new' },
  { to: '/dashboard/bookings', label: 'Bookings', icon: CalendarCheck },
  { to: '/dashboard/alerts', label: 'Live alerts', icon: Bell },
  { to: '/dashboard/profile', label: 'Profile', icon: UserRound },
]

// Planned for later phases: shown so users can see what is coming, but not clickable
const SOON = [
  { label: 'Explore & saved', icon: Compass },
]

function Avatar({ name, className = '' }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-teal-600 font-bold text-white shadow-btn ${className}`}>
      {initials(name)}
    </span>
  )
}

/** Avatar, name and email on the right of the top bar; opens a menu with the dashboard pages and log out. */
function ProfileMenu({ onAssistant }) {
  const { user, logout } = useAuth()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  // Close on a click outside the menu or on Escape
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
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`flex items-center gap-3 rounded-full py-1.5 pl-1.5 pr-3 text-left transition hover:bg-white/70 ${open ? 'bg-white/70' : ''}`}
      >
        <Avatar name={user.full_name} className="h-10 w-10 text-sm" />
        <span className="hidden min-w-0 sm:block">
          <span className="block max-w-44 truncate text-sm font-bold leading-tight text-ink">{user.full_name}</span>
          <span className="block max-w-44 truncate text-xs leading-tight text-ink-muted">{user.email}</span>
        </span>
        <ChevronDown className={`h-4 w-4 text-ink-muted transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
      </button>

      <div
        role="menu"
        className={`absolute right-0 top-full z-50 mt-3 w-72 origin-top-right rounded-3xl border border-white/80 bg-white/95 p-2 shadow-glass-lg backdrop-blur-2xl transition-all duration-200 ${
          open ? 'scale-100 opacity-100' : 'pointer-events-none scale-95 opacity-0'
        }`}
      >
        {/* Name and email again, for small screens where the button shows only the avatar */}
        <div className="flex items-center gap-3 px-3 py-2.5 sm:hidden">
          <Avatar name={user.full_name} className="h-9 w-9 text-xs" />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-ink">{user.full_name}</p>
            <p className="truncate text-xs text-ink-muted">{user.email}</p>
          </div>
        </div>

        {NAV.map(({ to, label, icon: Icon, end, exclude }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            role="menuitem"
            tabIndex={open ? 0 : -1}
            onClick={() => setOpen(false)}
            className={({ isActive }) => {
              const active = isActive && !(exclude && pathname.startsWith(exclude))
              return `flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition ${
                active ? 'bg-gradient-to-r from-brand-600 to-teal-500 text-white shadow-btn' : 'text-ink-soft hover:bg-white/80 hover:text-ink'
              }`
            }}
          >
            <Icon className="h-[18px] w-[18px]" />
            {label}
          </NavLink>
        ))}

        <button
          type="button"
          role="menuitem"
          tabIndex={open ? 0 : -1}
          onClick={() => { setOpen(false); onAssistant() }}
          className="flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold text-ink-soft transition hover:bg-white/80 hover:text-ink"
        >
          <Van className="h-[18px] w-[18px] -scale-x-100 text-brand-600" />
          Ask YATHRA AI
        </button>

        <p className="mt-2 px-3.5 pt-2 text-[11px] font-bold uppercase tracking-[0.16em] text-ink-muted">Coming soon</p>
        {SOON.map(({ label, icon: Icon }) => (
          <span key={label} className="flex cursor-default items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold text-ink-muted/70">
            <Icon className="h-[18px] w-[18px]" />
            {label}
          </span>
        ))}

        <div className="mt-1 border-t border-ink/10 pt-1">
          <button
            type="button"
            role="menuitem"
            tabIndex={open ? 0 : -1}
            onClick={logout}
            className="flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold text-rose-600 transition hover:bg-rose-50"
          >
            <LogOut className="h-[18px] w-[18px]" />
            Log out
          </button>
        </div>
      </div>
    </div>
  )
}

export default function DashboardLayout() {
  const { preferences, closesAt, error, retry } = useProfile()
  const [assistantOpen, setAssistantOpen] = useState(false)
  const closeAssistant = useCallback(() => setAssistantOpen(false), [])

  if (error) {
    return (
      <div className="grid min-h-[100svh] place-items-center p-5">
        <ErrorState message={error} onRetry={retry} />
      </div>
    )
  }
  if (preferences === undefined) return <Spinner full />
  if (preferences === null) return <Navigate to="/onboarding" replace />

  return (
    <div className="relative isolate min-h-[100svh] animate-page">
      <Photo src="/images/nuwara-eliya.jpg" sizes={BLURRED} aria-hidden className="fixed inset-0 -z-20 h-full w-full scale-110 object-cover blur-2xl" />
      <div className="fixed inset-0 -z-10 bg-[#eef6f5]/70" />

      {/* Glass top bar, same look as the landing page navbar and as wide as the page content */}
      <header className="sticky top-0 z-40 pt-3 sm:pt-4">
        <nav className="container-page" aria-label="Dashboard">
          <div className="glass-strong flex items-center justify-between rounded-[1.6rem] px-4 py-2 sm:px-5">
            <Logo />
            <div className="flex items-center gap-1 sm:gap-2">
              <Notifications />
              <ProfileMenu onAssistant={() => setAssistantOpen(true)} />
            </div>
          </div>
        </nav>
      </header>

      {/* Room at the end on phones, so the van does not cover the last buttons */}
      <main className="container-page pb-28 pt-6 sm:py-8">
        {closesAt && (
          <div role="status" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-amber-200 bg-amber-50/95 px-5 py-3.5 text-sm text-amber-900">
            <p><b>Your account closes on {formatTime(closesAt)}.</b> After that it cannot be undone.</p>
            <Link to="/dashboard/profile?tab=security" className="font-bold text-brand-700 hover:underline">Keep my account</Link>
          </div>
        )}
        <Outlet />
      </main>

      {/* YATHRA AI: a van in the corner races off, then the chat slides in from the right */}
      <VanLauncher chatOpen={assistantOpen} onOpen={() => setAssistantOpen(true)} />
      <ChatPanel open={assistantOpen} onClose={closeAssistant} />
    </div>
  )
}
