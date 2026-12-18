import { Link } from 'react-router-dom'
import { TreePalm } from 'lucide-react'

export default function Logo({ light = false, className = '' }) {
  return (
    <Link to="/" className={`inline-flex items-center gap-2.5 ${className}`} aria-label="YATHRA home">
      <span className="grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-teal-600 text-white shadow-btn">
        <TreePalm className="h-5 w-5" strokeWidth={2.2} />
      </span>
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
