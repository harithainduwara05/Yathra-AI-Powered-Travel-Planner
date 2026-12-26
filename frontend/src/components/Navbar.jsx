import { Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { LogOut, Menu, Store, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import Logo from './Logo'
import Button from './ui/Button'

const links = [
  { label: 'Home', id: 'home' },
  { label: 'Explore', id: 'explore' },
  { label: 'Features', id: 'features' },
  { label: 'About', id: 'about' },
  { label: 'Contact', id: 'contact' },
]

/** Highlights the nav link of the section currently in view. */
function useActiveSection(ids) {
  const [active, setActive] = useState(ids[0])
  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean)
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
        if (hit) setActive(hit.target.id)
      },
      { rootMargin: '-40% 0px -50% 0px', threshold: [0, 0.25, 0.5] },
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [ids])
  return active
}

const ids = links.map((l) => l.id)

export default function Navbar() {
  const { isTraveller, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const active = useActiveSection(ids)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Lock page scroll while the mobile menu is open
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [open])

  const authButtons = isTraveller ? (
    <>
      <Button to="/dashboard" variant="outline" size="sm">Dashboard</Button>
      <Button onClick={logout} variant="primary" size="sm"><LogOut className="h-4 w-4" />Log out</Button>
    </>
  ) : (
    <>
      <Button to="/login" variant="outline" size="sm" className="px-5">Login</Button>
      <Button to="/signup" variant="primary" size="sm" className="px-5">Get Started</Button>
    </>
  )

  return (
    // container-page: same width as the page sections, so the bar lines up with the content
    <header className="fixed inset-x-0 top-0 z-50 pt-3 sm:pt-4">
      <div className="container-page">
      <nav
        className={`flex items-center justify-between rounded-[1.6rem] px-4 py-2.5 transition-all duration-500 sm:px-6 ${
          scrolled || open ? 'glass-strong' : 'border border-transparent'
        }`}
        aria-label="Main"
      >
        <Logo />

        <ul className="hidden items-center gap-1 lg:flex">
          {links.map((l) => (
            <li key={l.id}>
              <a
                href={`#${l.id}`}
                className={`relative rounded-full px-2 py-2 text-sm xl:px-4 xl:text-[15px] font-medium transition ${
                  active === l.id ? 'text-brand-700' : 'text-ink-soft hover:text-ink'
                }`}
                aria-current={active === l.id ? 'true' : undefined}
              >
                {l.label}
                <span
                  className={`absolute inset-x-4 -bottom-0.5 h-0.5 rounded-full bg-brand-500 transition-transform duration-300 ${
                    active === l.id ? 'scale-x-100' : 'scale-x-0'
                  }`}
                />
              </a>
            </li>
          ))}
          <li>
            <Link to="/partners" className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-brand-50 px-3 py-2 text-sm font-bold text-brand-800 transition hover:bg-brand-100">
              <Store className="h-4 w-4" />For Partners
            </Link>
          </li>
        </ul>

        <div className="hidden items-center gap-2.5 lg:flex">{authButtons}</div>

        <button
          className="grid h-11 w-11 place-items-center rounded-full text-ink transition hover:bg-white/60 lg:hidden"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? 'Close menu' : 'Open menu'}
        >
          {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </nav>

      {/* Mobile menu */}
      <div
        id="mobile-menu"
        inert={!open}
        className={`mt-2 max-h-[calc(100dvh-6rem)] overflow-y-auto origin-top transition-all duration-300 lg:hidden ${
          open ? 'scale-y-100 opacity-100' : 'pointer-events-none scale-y-95 opacity-0'
        }`}
      >
        <div className="glass-strong rounded-[1.6rem] p-3">
          <ul>
            {links.map((l) => (
              <li key={l.id}>
                <a
                  href={`#${l.id}`}
                  onClick={() => setOpen(false)}
                  className={`block rounded-2xl px-4 py-3 text-base font-semibold transition ${
                    active === l.id ? 'bg-brand-50 text-brand-700' : 'text-ink hover:bg-white/70'
                  }`}
                >
                  {l.label}
                </a>
              </li>
            ))}
            <li>
              <Link to="/partners" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-2xl bg-brand-50 px-4 py-3 font-bold text-brand-800">
                <Store className="h-5 w-5" />For Partners
              </Link>
            </li>
          </ul>
          <div className="mt-2 grid grid-cols-2 gap-2 border-t border-ink/5 pt-3 [&>*]:h-12">{authButtons}</div>
        </div>
      </div>
      </div>
    </header>
  )
}
