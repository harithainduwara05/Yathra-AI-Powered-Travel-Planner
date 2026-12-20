import { Link } from 'react-router-dom'

/**
 * The YATHRA mark: a start point, a dashed route and the destination pin, i.e. a trip.
 * Same drawing as public/favicon.svg.
 */
export function LogoMark({ className = 'h-10 w-10' }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-teal-600 text-white shadow-btn ${className}`}>
      <svg
        viewBox="0 0 64 64" className="h-[78%] w-[78%]" aria-hidden
        fill="none" stroke="currentColor" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round"
      >
        <circle cx="15" cy="47" r="4.5" />
        <path d="M21 47c8 0 10-2 12-6s5-6 9-6" strokeDasharray="4 5" />
        <path d="M42 36s11-9.2 11-17.5a11 11 0 0 0-22 0C31 26.8 42 36 42 36z" />
        <circle cx="42" cy="18.5" r="3.6" />
      </svg>
    </span>
  )
}

export default function Logo({ light = false, className = '' }) {
  return (
    <Link to="/" className={`inline-flex items-center gap-2.5 ${className}`} aria-label="YATHRA home">
      <LogoMark />
      <span className="flex flex-col leading-none">
        <span className={`text-xl font-extrabold tracking-[0.14em] ${light ? 'text-white' : 'text-ink'}`}>
          YATH<span className={light ? 'text-brand-300' : 'text-brand-600'}>RA</span>
        </span>
        <span className={`mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] ${light ? 'text-white/60' : 'text-ink-muted'}`}>
          AI Travel Planner
        </span>
      </span>
    </Link>
  )
}
