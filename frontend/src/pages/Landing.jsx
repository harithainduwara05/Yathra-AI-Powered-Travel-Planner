import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight, Calendar, CalendarDays, Check, CloudSun, Compass, Landmark, LayoutGrid, Map, MapPin, Minus, Navigation,
  Plane, Plus, Route, ShieldAlert, Store, Users, Van, Wallet,
} from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import Reveal from '../components/Reveal'
import DestinationCard from '../components/DestinationCard'
import Photo from '../components/ui/Photo'
import Button from '../components/ui/Button'
import GlassCard from '../components/ui/GlassCard'
import Input from '../components/ui/Input'
import { destinations } from '../data/destinations'
import { useAuth } from '../context/AuthContext'

const highlights = [
  { value: '70%', label: 'less re-planning time' },
  { value: '±5%', label: 'budget accuracy' },
  { value: 'Live', label: 'weather & alerts' },
]

const features = [
  { icon: CalendarDays, title: 'AI itinerary generation', text: 'Day-by-day plans built around your interests, pace and travel dates.' },
  { icon: CloudSun, title: 'Real-time weather', text: 'Forecasts for every stop, so you know when to chase sunshine or stay in.' },
  { icon: ShieldAlert, title: 'Travel safety alerts', text: 'Local news is scanned for disruptions and safety issues on your route.' },
  { icon: Wallet, title: 'Budget-friendly picks', text: 'Recommendations that keep your spending close to the budget you set.' },
  { icon: Route, title: 'Dynamic route changes', text: 'Rain or road closure? Your plan re-routes instantly with indoor options.' },
  { icon: Store, title: 'Local business finds', text: 'Discover family-run cafés, guesthouses and crafts right along your path.' },
]

const steps = [
  { icon: Compass, title: 'Choose your destination', text: 'Tell us where you want to go, your dates, budget and travel style.' },
  { icon: Map, title: 'AI builds your itinerary', text: 'Routes, weather, safety news and local stops combined into one plan.' },
  { icon: Navigation, title: 'Explore with confidence', text: 'Travel Sri Lanka with smart suggestions that adapt as you go.' },
]

function SectionHeader({ eyebrow, title, lead, align = 'center' }) {
  return (
    <Reveal className={align === 'center' ? 'mx-auto max-w-2xl text-center' : 'max-w-xl'}>
      {eyebrow && <span className="eyebrow">{eyebrow}</span>}
      <h2 className="section-title mt-4">{title}</h2>
      {lead && <p className="section-lead">{lead}</p>}
    </Reveal>
  )
}

/* ---------------------------------------------------------------- Hero */
function Hero() {
  return (
    <section id="home" className="relative isolate flex min-h-[100svh] items-center overflow-hidden pb-28 pt-28 lg:pb-36">
      {/* Photo: full-bleed on mobile, right-aligned and faded into the sky on desktop */}
      <div className="absolute inset-0 -z-10 lg:left-[28%] lg:[mask-image:linear-gradient(to_right,transparent,black_28%)]">
        <Photo
          src="/images/hero-sigiriya.jpg"
          alt="Sigiriya Rock Fortress rising above the jungle, seen from Pidurangala Rock"
          className="h-full w-full object-cover object-[50%_60%] saturate-[1.15] contrast-[1.04]"
          fetchPriority="high"
        />
      </div>
      <div className="absolute inset-0 -z-20 bg-gradient-to-b from-[#dceef3] via-[#e8f3f2] to-[#eef6f5]" />
      {/* Readability wash behind the text */}
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-[#eef6f5]/95 via-[#eef6f5]/70 to-transparent lg:bg-gradient-to-r lg:from-[#e6f2f2] lg:via-[#e6f2f2]/40 lg:to-transparent" />

      <p
        aria-hidden
        className="absolute right-[7%] top-32 hidden -rotate-6 font-script text-4xl leading-tight text-white [text-shadow:0_2px_16px_rgb(12_42_47_/_0.55)] xl:block"
      >
        Travel more,
        <br />
        explore Sri Lanka
      </p>

      <div className="container-page relative">
        <div className="max-w-2xl">
          <span className="eyebrow animate-fade-up">
            <Van className="h-3.5 w-3.5 -scale-x-100" />
            AI Powered Travel Planner
          </span>
          <h1 className="mt-6 animate-fade-up text-[2.6rem] font-extrabold leading-[1.05] tracking-tight text-ink [animation-delay:80ms] sm:text-6xl lg:text-7xl">
            Plan Your Perfect Journey in{' '}
            <span className="relative whitespace-nowrap text-brand-600">
              Sri Lanka
              <svg aria-hidden viewBox="0 0 300 20" preserveAspectRatio="none" className="absolute -bottom-2 left-0 h-3 w-full text-brand-400">
                <path d="M3 15C70 5 160 2 297 9" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
              </svg>
            </span>
          </h1>
          <p className="mt-7 max-w-xl animate-fade-up text-lg leading-relaxed text-ink-soft [animation-delay:160ms] sm:text-xl">
            Discover breathtaking destinations, get smart travel suggestions, and explore the island with ease.
          </p>
          <div className="mt-9 flex animate-fade-up flex-wrap gap-3 [animation-delay:240ms]">
            <Button to="/signup" size="lg">
              <Plane className="h-5 w-5" />
              Start Planning
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Button>
            <Button href="#explore" variant="glass" size="lg">
              <Compass className="h-5 w-5 text-brand-600" />
              Explore Destinations
            </Button>
          </div>

          <dl className="glass mt-12 inline-grid animate-fade-up grid-cols-3 divide-x divide-ink/10 rounded-3xl py-4 [animation-delay:320ms]">
            {highlights.map((h) => (
              <div key={h.label} className="px-5 sm:px-7">
                <dt className="sr-only">{h.label}</dt>
                <dd className="text-2xl font-extrabold text-ink sm:text-3xl">{h.value}</dd>
                <dd className="mt-0.5 text-xs font-medium text-ink-muted sm:text-sm">{h.label}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {/* Floating location chip over the photo */}
      <div className="glass-strong absolute bottom-36 right-[8%] hidden items-center gap-3 rounded-2xl px-4 py-3 animate-fade-up [animation-delay:500ms] lg:flex">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600">
          <Landmark className="h-5 w-5" />
        </span>
        <div>
          <p className="text-sm font-bold text-ink">Sigiriya Rock Fortress</p>
          <p className="text-xs text-ink-muted">UNESCO World Heritage Site</p>
        </div>
      </div>

      <svg aria-hidden viewBox="0 0 1440 120" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-16 w-full text-[#eef6f5] sm:h-24">
        <path fill="currentColor" d="M0 64c180 36 360 52 600 30S1080 8 1260 18c80 4 140 16 180 26v76H0z" />
      </svg>
    </section>
  )
}

/* ---------------------------------------------------------------- Destinations */
function Destinations() {
  return (
    <section id="explore" className="container-page scroll-mt-24 pt-12">
      <SectionHeader
        eyebrow={<><MapPin className="h-3.5 w-3.5" />Popular destinations</>}
        title="Explore Sri Lanka"
        lead="From ancient rock fortresses to misty tea country and golden beaches, find your next adventure."
      />
      <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {destinations.map((d, i) => (
          <Reveal key={d.name} delay={(i % 3) * 90}>
            <DestinationCard {...d} />
          </Reveal>
        ))}
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------- AI planner preview */
function PlannerPreview() {
  const navigate = useNavigate()
  const { isTraveller } = useAuth()
  const [travellers, setTravellers] = useState(2)

  function onSubmit(e) {
    e.preventDefault()
    navigate(isTraveller ? '/dashboard' : '/signup')
  }

  return (
    <section id="planner" className="container-page scroll-mt-24 pt-28">
      <div className="relative isolate overflow-hidden rounded-[2.25rem] shadow-glass-lg">
        <Photo
          src="/images/planner-coast.jpg"
          alt=""
          loading="lazy"
          className="absolute inset-0 -z-10 h-full w-full object-cover"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-ink/75 via-ink/45 to-ink/30 lg:bg-gradient-to-r lg:from-ink/80 lg:via-ink/40 lg:to-transparent" />

        <div className="grid items-center gap-10 p-6 sm:p-10 lg:grid-cols-[1fr_minmax(0,30rem)] lg:gap-16 lg:p-16">
          <Reveal className="text-white">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-3.5 py-1.5 text-xs font-semibold tracking-wide backdrop-blur">
              <Van className="h-3.5 w-3.5 -scale-x-100 text-brand-300" />
              Smart travel with AI
            </span>
            <h2 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
              Your Personal AI Travel Companion
            </h2>
            <p className="mt-4 max-w-lg text-base leading-relaxed text-white/85 sm:text-lg">
              Plan smarter journeys with intelligent recommendations tailored to your preferences, budget and travel
              conditions.
            </p>
            <ul className="mt-8 space-y-3">
              {['Personalised day-by-day itineraries', 'Weather and safety checks on every stop', 'Stays inside your budget'].map((t) => (
                <li key={t} className="flex items-center gap-3 text-[15px] font-medium">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-500"><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>
                  {t}
                </li>
              ))}
            </ul>
          </Reveal>

          <Reveal delay={120}>
            <GlassCard as="form" strong onSubmit={onSubmit} className="p-6 sm:p-8" aria-label="Trip planner preview">
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-teal-600 text-white">
                  <Van className="h-5 w-5 -scale-x-100" />
                </span>
                <div>
                  <p className="font-bold text-ink">Plan a new trip</p>
                  <p className="text-xs text-ink-muted">Tell us the basics, AI does the rest</p>
                </div>
              </div>

              <div className="mt-6 space-y-4">
                <Input label="Destination" icon={MapPin} placeholder="e.g. Ella, Kandy, Mirissa" />
                <div className="grid gap-3 min-[420px]:grid-cols-2">
                  <Input label="Start date" icon={Calendar} type="date" />
                  <Input label="End date" icon={Calendar} type="date" />
                </div>
                <div className="grid gap-3 min-[420px]:grid-cols-[1fr_auto]">
                  <div>
                    <label htmlFor="budget" className="mb-1.5 block text-sm font-semibold text-ink-soft">Budget</label>
                    <div className="relative">
                      <Wallet aria-hidden className="pointer-events-none absolute left-4 top-1/2 z-10 h-[18px] w-[18px] -translate-y-1/2 text-ink-muted" />
                      <select
                        id="budget"
                        defaultValue="mid"
                        className="h-12 w-full cursor-pointer appearance-none rounded-2xl border border-white/80 bg-white/70 pl-11 pr-9 text-[15px] text-ink outline-none transition focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-500/15"
                      >
                        <option value="budget">Budget · under LKR 50k</option>
                        <option value="mid">Comfort · LKR 50k–150k</option>
                        <option value="luxury">Luxury · LKR 150k+</option>
                      </select>
                      <svg aria-hidden viewBox="0 0 20 20" className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 fill-ink-muted"><path d="M5.5 7.5 10 12l4.5-4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                    </div>
                  </div>
                  <div>
                    <span className="mb-1.5 block text-sm font-semibold text-ink-soft" id="travellers-label">Travellers</span>
                    <div className="flex h-12 items-center gap-1 rounded-2xl border border-white/80 bg-white/70 px-1.5" role="group" aria-labelledby="travellers-label">
                      <button type="button" aria-label="Fewer travellers" onClick={() => setTravellers((n) => Math.max(1, n - 1))} className="grid h-9 w-9 place-items-center rounded-xl text-ink-soft transition hover:bg-brand-50 hover:text-brand-700"><Minus className="h-4 w-4" /></button>
                      <span className="flex w-10 items-center justify-center gap-1 text-[15px] font-bold text-ink" aria-live="polite"><Users className="h-4 w-4 text-ink-muted" />{travellers}</span>
                      <button type="button" aria-label="More travellers" onClick={() => setTravellers((n) => Math.min(20, n + 1))} className="grid h-9 w-9 place-items-center rounded-xl text-ink-soft transition hover:bg-brand-50 hover:text-brand-700"><Plus className="h-4 w-4" /></button>
                    </div>
                  </div>
                </div>
              </div>

              <Button type="submit" size="lg" className="mt-6 w-full">
                <Route className="h-5 w-5" />
                Generate Itinerary
              </Button>
              <p className="mt-3 text-center text-xs text-ink-muted">
                {isTraveller ? 'Open your dashboard to generate your itinerary.' : 'Create a free account to generate your itinerary.'}
              </p>
            </GlassCard>
          </Reveal>
        </div>
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------- Features */
function Features() {
  return (
    <section id="features" className="relative scroll-mt-24 pt-28">
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-40 -z-10 h-[30rem] w-[min(70rem,100%)] -translate-x-1/2 rounded-full bg-gradient-to-r from-brand-200/50 via-sky-200/50 to-teal-200/50 blur-3xl" />
      <div className="container-page">
        <SectionHeader
          eyebrow={<><LayoutGrid className="h-3.5 w-3.5" />Features</>}
          title="Everything you need for a stress-free trip"
          lead="Static planners break when plans change. YATHRA keeps up with the weather, the news and your wallet."
        />
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(({ icon: Icon, title, text }, i) => (
            <Reveal key={title} delay={(i % 3) * 90}>
              <GlassCard className="group h-full p-7 transition duration-300 hover:-translate-y-1 hover:bg-white/75">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100 transition group-hover:bg-brand-600 group-hover:text-white">
                  <Icon className="h-6 w-6" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-ink">{title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{text}</p>
              </GlassCard>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------- How it works */
function HowItWorks() {
  return (
    <section id="about" className="container-page scroll-mt-24 pt-28">
      <SectionHeader
        eyebrow={<><Compass className="h-3.5 w-3.5" />About YATHRA</>}
        title="How It Works"
        lead="Three simple steps from idea to an itinerary that adapts while you travel."
      />
      <div className="relative mt-14">
      <div aria-hidden className="absolute left-[16%] right-[16%] top-14 hidden border-t-2 border-dashed border-brand-300/70 md:block" />
      <ol className="relative grid gap-6 md:grid-cols-3">
        {steps.map(({ icon: Icon, title, text }, i) => (
          <Reveal as="li" key={title} delay={i * 120} className="relative">
            <GlassCard className="h-full p-8 text-center">
              <span className="relative mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-teal-600 text-white shadow-btn">
                <Icon className="h-6 w-6" />
                <span className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-white text-xs font-extrabold text-brand-700 shadow">
                  {i + 1}
                </span>
              </span>
              <h3 className="mt-6 text-lg font-bold text-ink">{title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{text}</p>
            </GlassCard>
          </Reveal>
        ))}
      </ol>
      </div>
      <Reveal className="mt-12 text-center">
        <Button to="/signup" size="lg">
          Start Planning
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
        </Button>
      </Reveal>
    </section>
  )
}

export default function Landing() {
  return (
    <div className="animate-page">
      <Navbar />
      <main>
        <Hero />
        <Destinations />
        <PlannerPreview />
        <Features />
        <HowItWorks />
      </main>
      <Footer />
    </div>
  )
}
