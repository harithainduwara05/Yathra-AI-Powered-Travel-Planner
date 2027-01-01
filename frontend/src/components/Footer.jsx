import { Mail, MapPin, Phone } from 'lucide-react'
import { Link } from 'react-router-dom'
import Logo from './Logo'
import { FacebookIcon, InstagramIcon, XIcon, YoutubeIcon } from './BrandIcons'

const quickLinks = [
  ['Home', '#home'],
  ['Explore', '#explore'],
  ['AI Planner', '#planner'],
  ['How it works', '#about'],
]
const featureLinks = ['AI itineraries', 'Weather updates', 'Safety alerts', 'Budget planning', 'Local businesses'].map((f) => [f, '#features'])
const YEAR = new Date().getFullYear()
const socials = [
  ['Facebook', FacebookIcon],
  ['Instagram', InstagramIcon],
  ['X', XIcon],
  ['YouTube', YoutubeIcon],
]

/** The props are for the partner site; without them this is the main site's footer. */
export default function Footer({
  logo = {},
  about = 'AI-powered journeys across Sri Lanka that adapt to weather, safety and your budget, and connect you with the local businesses along the way.',
  links = quickLinks,
  secondTitle = 'Features',
  secondLinks = featureLinks,
}) {
  return (
    <footer id="contact" className="relative mt-24 scroll-mt-24 overflow-hidden bg-deep text-white/75">
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[60rem] -translate-x-1/2 rounded-full bg-brand-500/20 blur-3xl" />

      <div className="container-page relative grid gap-12 py-16 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.3fr]">
        <div>
          <Logo light {...logo} />
          <p className="mt-5 max-w-xs text-sm leading-relaxed text-white/65">
            {about}
          </p>
          <div className="mt-6 flex gap-2.5">
            {socials.map(([label, Icon]) => (
              <a
                key={label}
                href="#contact"
                aria-label={label}
                className="grid h-10 w-10 place-items-center rounded-full border border-white/15 bg-white/5 text-white/80 transition hover:-translate-y-0.5 hover:border-brand-400 hover:bg-brand-500/20 hover:text-white"
              >
                <Icon />
              </a>
            ))}
          </div>
        </div>

        <nav aria-label="Quick links">
          <h3 className="text-sm font-bold uppercase tracking-wider text-white">Quick links</h3>
          <ul className="mt-5 space-y-3 text-sm">
            {links.map(([label, href]) => (
              <li key={label}>
                {href.startsWith('/')
                  ? <Link to={href} className="transition hover:text-brand-300">{label}</Link>
                  : <a href={href} className="transition hover:text-brand-300">{label}</a>}
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-white">{secondTitle}</h3>
          <ul className="mt-5 space-y-3 text-sm">
            {secondLinks.map(([label, href]) => (
              <li key={label}>
                {href.startsWith('/')
                  ? <Link to={href} className="transition hover:text-brand-300">{label}</Link>
                  : <a href={href} className="transition hover:text-brand-300">{label}</a>}
              </li>
            ))}
          </ul>
        </div>

        <address className="not-italic">
          <h3 className="text-sm font-bold uppercase tracking-wider text-white">Contact</h3>
          <ul className="mt-5 space-y-4 text-sm">
            <li className="flex gap-3"><MapPin className="h-5 w-5 shrink-0 text-brand-400" />University of Colombo, Colombo 07, Sri Lanka</li>
            <li className="flex gap-3"><Mail className="h-5 w-5 shrink-0 text-brand-400" /><a href="mailto:hello@yathra.lk" className="hover:text-brand-300">hello@yathra.lk</a></li>
            <li className="flex gap-3"><Phone className="h-5 w-5 shrink-0 text-brand-400" />+94 11 000 0000</li>
          </ul>
        </address>
      </div>

      <div className="relative border-t border-white/10">
        <div className="container-page flex flex-col items-center justify-between gap-3 py-6 text-xs text-white/50 sm:flex-row">
          <p>© {YEAR} YATHRA. All rights reserved.</p>
          <p className="flex gap-5">
            <Link to="/terms" className="hover:text-white">Terms of Service</Link>
            <Link to="/privacy" className="hover:text-white">Privacy Policy</Link>
          </p>
          <p>
            Photos from{' '}
            <a href="/images/CREDITS.md" className="underline decoration-white/30 underline-offset-2 hover:text-white">
              Wikimedia Commons contributors
            </a>
          </p>
        </div>
      </div>
    </footer>
  )
}
