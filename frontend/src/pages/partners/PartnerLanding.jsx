import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight, BadgeCheck, CalendarCheck, Camera, ChevronDown, Compass, LayoutGrid, ListChecks, LogOut, MapPin, Menu, MessageCircle, Route, Store, UserPlus, Van, Wallet, X,
} from 'lucide-react'
import Footer from '../../components/Footer'
import Logo from '../../components/Logo'
import Reveal from '../../components/Reveal'
import Photo from '../../components/ui/Photo'
import Button from '../../components/ui/Button'
import GlassCard from '../../components/ui/GlassCard'
import { useAuth } from '../../context/AuthContext'
import { CATEGORIES } from '../../lib/partners'

const NAV_LINKS = [
  { label: 'Who can join', id: 'categories' },
  { label: 'How to join', id: 'join' },
  { label: 'How AI finds you', id: 'ai' },
  { label: 'Questions', id: 'faq' },
]
const footerLinks = NAV_LINKS.map((l) => [l.label, `#${l.id}`])

const steps = [
  { icon: UserPlus, title: 'Create your partner account', text: 'Sign up with your business email in under a minute.' },
  { icon: LayoutGrid, title: 'Choose your service', text: 'A room, a meal, a vehicle, a tour. Pick what you offer.' },
  { icon: MapPin, title: 'Pin your location', text: 'Drop a pin on the map, and add the other places you serve.' },
  { icon: Camera, title: 'Add price and photos', text: 'Set your own price, upload photos and publish.' },
]

const reasons = [
  { icon: Route, title: 'Found at the right moment', text: 'You appear while a traveller is planning a trip to your area, not in a long list nobody scrolls.' },
  { icon: Wallet, title: 'You set the price', text: 'YATHRA fits your real price into the traveller’s budget. Change it whenever you like.' },
  { icon: CalendarCheck, title: 'Bookings in one place', text: 'See each request with its dates, group size and total. Accept or decline in two taps.' },
  { icon: MessageCircle, title: 'Talk to them directly', text: 'Call or WhatsApp the traveller from the request. They pay you, not us.' },
]

const checks = [
  ['Near the route', 'Your pin, or a place you serve, matches a stop on the trip.'],
  ['Free on those dates', 'Accepted bookings and days you block are left out.'],
  ['Right size', 'Enough rooms, seats or places for the whole group.'],
  ['Inside the budget', 'Your price keeps the trip within what they want to spend.'],
]

const faqs = [
  ['Does it cost anything?', 'No. Listing your business and receiving requests is free.'],
  ['Do I need a hotel or a shop?', 'No. Guides, drivers and photographers can join too. Pin the place you start from and pick the towns you serve.'],
  ['Can I list more than one business?', 'Yes. One account can hold a homestay, a restaurant and a van, and you switch between them in the dashboard.'],
  ['How do travellers pay me?', 'Directly, the way you agree with them. YATHRA does not take payments.'],
  ['What if I am full or closed?', 'Block those days, or pause a service. YATHRA AI stops suggesting it until you are back.'],
]

function PartnerNavbar() {
  const { isPartner, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(null)
  const [indicator, setIndicator] = useState({ left: 0, width: 0, visible: false })
  const lockUntil = useRef(0)
  const linkRefs = useRef({})

  const updateActiveFromScroll = useCallback(() => {
    if (Date.now() < lockUntil.current) return
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 48) {
      setActive(NAV_LINKS[NAV_LINKS.length - 1].id)
      return
    }
    let current = null
    for (const l of NAV_LINKS) {
      const el = document.getElementById(l.id)
      if (el && el.getBoundingClientRect().top <= 160) current = l.id
    }
    setActive(current)
  }, [])

  useEffect(() => {
    const frame = requestAnimationFrame(updateActiveFromScroll)
    window.addEventListener('scroll', updateActiveFromScroll, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', updateActiveFromScroll)
    }
  }, [updateActiveFromScroll])

  const measureIndicator = useCallback(() => {
    const el = active ? linkRefs.current[active] : null
    if (!el) {
      setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev))
      return
    }
    const pad = Math.min(12, Math.floor(el.offsetWidth / 4))
    setIndicator({ left: el.offsetLeft + pad, width: Math.max(0, el.offsetWidth - pad * 2), visible: true })
  }, [active])

  useLayoutEffect(() => {
    measureIndicator()
    window.addEventListener('resize', measureIndicator)
    return () => window.removeEventListener('resize', measureIndicator)
  }, [measureIndicator])

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [open])

  const handleLinkClick = (id) => {
    lockUntil.current = Date.now() + 650
    setActive(id)
    setOpen(false)
  }

  const authButtons = isPartner ? (
    <>
      <Button to="/partners/dashboard" variant="outline" size="sm">Dashboard</Button>
      <Button onClick={logout} variant="primary" size="sm"><LogOut className="h-4 w-4" />Log out</Button>
    </>
  ) : (
    <>
      <Button to="/partners/login" variant="outline" size="sm" className="px-5">Login</Button>
      <Button to="/partners/join" size="sm" className="px-5">Join free</Button>
    </>
  )

  return (
    <header className="fixed inset-x-0 top-0 z-50 pt-3 sm:pt-4">
      <div className="container-page">
        <nav aria-label="Main" className="glass-strong flex items-center justify-between gap-2 rounded-[1.6rem] px-4 py-2.5 sm:px-6">
          <Logo to="/partners" tagline="Partners" />

          <ul className="relative hidden items-center gap-1 lg:flex">
            {NAV_LINKS.map((l) => (
              <li key={l.id}>
                <a
                  ref={(node) => { linkRefs.current[l.id] = node }}
                  href={`#${l.id}`}
                  onClick={() => handleLinkClick(l.id)}
                  aria-current={active === l.id ? 'true' : undefined}
                  className={`relative block rounded-full px-2 py-2 text-sm xl:px-4 xl:text-[15px] transition ${
                    active === l.id ? 'font-semibold text-brand-700' : 'font-medium text-ink-soft hover:text-ink'
                  }`}
                >
                  {l.label}
                </a>
              </li>
            ))}
            <li>
              <Link to="/" className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-brand-50 px-3 py-2 text-sm font-bold text-brand-800 transition hover:bg-brand-100">
                <Compass className="h-4 w-4" />For Travellers
              </Link>
            </li>
            <span
              aria-hidden
              style={{ transform: `translateX(${indicator.left}px)`, width: `${indicator.width}px` }}
              className={`pointer-events-none absolute -bottom-0.5 left-0 h-[2.5px] rounded-full bg-gradient-to-r from-brand-400 via-brand-500 to-teal-400 shadow-[0_0_8px_rgb(16_185_129_/_0.55)] transition-all duration-300 ease-out ${
                indicator.visible ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </ul>

          <div className="hidden items-center gap-2.5 lg:flex">{authButtons}</div>

          <button
            className="grid h-11 w-11 place-items-center rounded-full text-ink transition hover:bg-white/60 lg:hidden"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="partner-mobile-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
          >
            {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </nav>

        {/* Mobile menu */}
        <div
          id="partner-mobile-menu"
          inert={!open}
          className={`mt-2 max-h-[calc(100dvh-6rem)] overflow-y-auto origin-top transition-all duration-300 lg:hidden ${
            open ? 'scale-y-100 opacity-100' : 'pointer-events-none scale-y-95 opacity-0'
          }`}
        >
          <div className="glass-strong rounded-[1.6rem] p-3">
            <ul>
              {NAV_LINKS.map((l) => (
                <li key={l.id}>
                  <a
                    href={`#${l.id}`}
                    onClick={() => handleLinkClick(l.id)}
                    aria-current={active === l.id ? 'true' : undefined}
                    className={`block rounded-2xl px-4 py-3 text-base font-semibold transition ${
                      active === l.id ? 'bg-brand-50 text-brand-700' : 'text-ink hover:bg-white/70'
                    }`}
                  >
                    {l.label}
                  </a>
                </li>
              ))}
              <li>
                <Link to="/" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-2xl bg-brand-50 px-4 py-3 font-bold text-brand-800">
                  <Compass className="h-5 w-5" />For Travellers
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

function SectionHeader({ eyebrow, title, lead }) {
  return (
    <Reveal className="mx-auto max-w-2xl text-center">
      <span className="eyebrow">{eyebrow}</span>
      <h2 className="section-title mt-4">{title}</h2>
      {lead && <p className="section-lead">{lead}</p>}
    </Reveal>
  )
}

function Hero() {
  return (
    <section id="home" className="relative isolate flex min-h-[100svh] items-center overflow-hidden pb-28 pt-28">
      <div className="absolute inset-0 -z-10 lg:left-[30%] lg:[mask-image:linear-gradient(to_right,transparent,black_28%)]">
        <Photo src="/images/partner-hero.jpg" alt="Hotel pool beside the beach in Sri Lanka" className="h-full w-full object-cover" fetchPriority="high" />
      </div>
      <div className="absolute inset-0 -z-20 bg-gradient-to-b from-[#dceef3] via-[#e8f3f2] to-[#eef6f5]" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-[#eef6f5]/95 via-[#eef6f5]/90 to-[#eef6f5]/25 lg:bg-gradient-to-r lg:from-[#e6f2f2] lg:via-[#e6f2f2]/85 lg:to-transparent" />
      <div className="container-page">
        <div className="max-w-2xl">
          <span className="eyebrow animate-fade-up"><Store className="h-3.5 w-3.5" />For Sri Lankan travel businesses</span>
          <h1 className="mt-6 animate-fade-up text-[2.6rem] font-extrabold leading-[1.05] tracking-tight text-ink [animation-delay:80ms] sm:text-6xl lg:text-7xl">
            Bring travellers to <span className="text-brand-600">your door</span>
          </h1>
          <p className="mt-7 max-w-xl animate-fade-up text-lg leading-relaxed text-ink-soft [animation-delay:160ms] sm:text-xl">
            List your rooms, meals, vehicles or tours. When someone plans a trip near you, YATHRA AI can put you in their plan.
          </p>
          <div className="mt-9 flex animate-fade-up flex-col sm:flex-row sm:flex-wrap gap-3 [animation-delay:240ms]">
            <Button to="/partners/join" size="lg"><Store className="h-5 w-5" />List your business<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></Button>
            <Button href="#join" variant="glass" size="lg"><ListChecks className="h-5 w-5 text-brand-600" />See how it works</Button>
          </div>
        </div>
      </div>
      <svg aria-hidden viewBox="0 0 1440 120" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-16 w-full text-[#eef6f5] sm:h-24">
        <path fill="currentColor" d="M0 64c180 36 360 52 600 30S1080 8 1260 18c80 4 140 16 180 26v76H0z" />
      </svg>
    </section>
  )
}

function Categories() {
  return (
    <section id="categories" className="container-page scroll-mt-24 pt-12">
      <SectionHeader eyebrow={<><Store className="h-3.5 w-3.5" />Who can join</>} title="Everything a traveller needs on the road" lead="Big hotel or one spare room, a fleet of vans or a single tuk-tuk." />
      <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-12">
        {CATEGORIES.map((c, i) => (
          <Reveal key={c.value} delay={(i % 4) * 80} className={i < 4 ? 'lg:col-span-3' : 'lg:col-span-4'}>
            <article className="group relative isolate flex h-64 flex-col justify-end overflow-hidden rounded-3xl p-5 text-white shadow-glass">
              <Photo src={c.image} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" loading="lazy" className="absolute inset-0 -z-20 h-full w-full object-cover transition duration-700 group-hover:scale-105" />
              <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink/85 via-ink/25 to-transparent" />
              <span className="glass-dark mb-auto grid h-11 w-11 place-items-center rounded-2xl"><c.icon className="h-5 w-5" /></span>
              <h3 className="text-xl font-bold">{c.label}</h3>
              <p className="mt-1 text-sm text-white/85">{c.hint}</p>
            </article>
          </Reveal>
        ))}
      </div>
    </section>
  )
}

function HowToJoin() {
  return (
    <section id="join" className="container-page scroll-mt-24 pt-28">
      <SectionHeader eyebrow={<><ListChecks className="h-3.5 w-3.5" />How to join</>} title="From sign up to published in four steps" lead="Have your price and a few photos ready." />
      <ol className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map(({ icon: Icon, title, text }, i) => (
          <Reveal as="li" key={title} delay={i * 90}>
            <GlassCard className="h-full p-7 text-center">
              <span className="relative mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-teal-600 text-white shadow-btn">
                <Icon className="h-6 w-6" />
                <span className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-white text-xs font-extrabold text-brand-700 shadow">{i + 1}</span>
              </span>
              <h3 className="mt-6 text-lg font-bold text-ink">{title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{text}</p>
            </GlassCard>
          </Reveal>
        ))}
      </ol>
      <Reveal className="mt-12 text-center"><Button to="/partners/join" size="lg">Start now<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></Button></Reveal>
    </section>
  )
}

function AiMatch() {
  return (
    <section id="ai" className="container-page scroll-mt-24 pt-28">
      <div className="relative isolate overflow-hidden rounded-[2.25rem] shadow-glass-lg">
        <Photo src="/images/partner-hike.jpg" loading="lazy" className="absolute inset-0 -z-10 h-full w-full object-cover" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-ink/85 via-ink/65 to-ink/50 lg:bg-gradient-to-r lg:from-ink/85 lg:via-ink/55 lg:to-ink/20" />
        <div className="grid items-center gap-10 p-6 sm:p-10 lg:grid-cols-2 lg:gap-16 lg:p-16">
          <Reveal className="text-white">
            <span className="glass-dark inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold"><Van className="h-3.5 w-3.5 -scale-x-100 text-brand-300" />How AI finds you</span>
            <h2 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">Four checks, then you are in the plan</h2>
            <ol className="mt-8 space-y-5">
              {checks.map(([title, text], i) => (
                <li key={title} className="flex gap-4">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-500 text-sm font-extrabold">{i + 1}</span>
                  <div><p className="font-bold">{title}</p><p className="mt-0.5 text-[15px] text-white/80">{text}</p></div>
                </li>
              ))}
            </ol>
          </Reveal>
          <Reveal delay={120}>
            <GlassCard strong className="p-6 sm:p-8">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-ink-muted">Example of a plan</p>
              <p className="mt-2 text-lg font-extrabold text-ink">Day 1 · Travel to Ella</p>
              <ul className="mt-4 flex flex-col gap-3">
                {[['/images/partner-tuktuk.jpg', 'Vehicle', 'Your vehicle', 'Pick-up at the start city'], ['/images/partner-food.jpg', 'Eat', 'Your restaurant', 'Open on the day they pass'], ['/images/partner-room.jpg', 'Stay', 'Your homestay', 'Free that night, in the budget']].map(([img, kind, name, why]) => (
                  <li key={kind} className="flex items-center gap-4 rounded-2xl bg-white/70 p-2.5">
                    <Photo src={img} sizes="80px" loading="lazy" className="h-16 w-20 rounded-xl object-cover" />
                    <div><p className="text-xs font-bold text-brand-700">{kind}</p><p className="font-bold text-ink">{name}</p><p className="text-sm text-ink-soft">{why}</p></div>
                  </li>
                ))}
              </ul>
            </GlassCard>
          </Reveal>
        </div>
      </div>
    </section>
  )
}

function Reasons() {
  return (
    <section id="why" className="container-page scroll-mt-24 pt-28">
      <SectionHeader eyebrow={<><BadgeCheck className="h-3.5 w-3.5" />Why YATHRA</>} title="Less chasing, more guests" />
      <div className="mt-12 grid gap-5 sm:grid-cols-2">
        {reasons.map(({ icon: Icon, title, text }, i) => (
          <Reveal key={title} delay={(i % 2) * 90}>
            <GlassCard className="flex h-full gap-5 p-7">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100"><Icon className="h-6 w-6" /></span>
              <div><h3 className="text-lg font-bold text-ink">{title}</h3><p className="mt-1.5 text-[15px] leading-relaxed text-ink-soft">{text}</p></div>
            </GlassCard>
          </Reveal>
        ))}
      </div>
    </section>
  )
}

function Faq() {
  return (
    <section id="faq" className="container-page scroll-mt-24 pt-28">
      <SectionHeader eyebrow={<><MessageCircle className="h-3.5 w-3.5" />Questions</>} title="Before you join" />
      <div className="mx-auto mt-10 flex max-w-3xl flex-col gap-3">
        {faqs.map(([q, a]) => (
          <details key={q} className="glass group rounded-3xl px-6 py-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold text-ink">{q}<ChevronDown className="h-5 w-5 shrink-0 text-brand-600 transition group-open:rotate-180" /></summary>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">{a}</p>
          </details>
        ))}
      </div>
      <Reveal className="mt-12 text-center"><Button to="/partners/join" size="lg"><Store className="h-5 w-5" />List your business</Button></Reveal>
    </section>
  )
}

export default function PartnerLanding() {
  return (
    <div className="partner-ui animate-page">
      <PartnerNavbar />
      <main><Hero /><Categories /><HowToJoin /><AiMatch /><Reasons /><Faq /></main>
      <Footer
        logo={{ to: '/partners', tagline: 'Partners' }}
        about="YATHRA Partners connects hotels, restaurants, drivers and guides across Sri Lanka with travellers who are planning a trip."
        links={footerLinks}
        secondTitle="Partners"
        secondLinks={[['Join as a partner', '/partners/join'], ['Partner dashboard', '/partners/dashboard'], ['Plan a trip instead', '/']]}
      />
    </div>
  )
}
