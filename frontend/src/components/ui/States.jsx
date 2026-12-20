import { CircleAlert, RotateCw } from 'lucide-react'
import Button from './Button'

export function Spinner({ full = false, className = '' }) {
  const ring = <div className={`h-9 w-9 animate-spin rounded-full border-4 border-brand-100 border-t-brand-600 ${className}`} role="status" aria-label="Loading" />
  return full ? <div className="grid min-h-[60svh] place-items-center">{ring}</div> : ring
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="glass-strong flex max-w-md flex-col items-center gap-3 rounded-3xl p-8 text-center">
      <CircleAlert className="h-8 w-8 text-rose-500" />
      <p className="font-semibold text-ink">{message}</p>
      {onRetry && (
        <Button onClick={onRetry} variant="glass" size="sm"><RotateCw className="h-4 w-4" />Try again</Button>
      )}
    </div>
  )
}

/** Page title row used at the top of every dashboard page. */
export function PageHeader({ eyebrow, title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-700">{eyebrow}</p>}
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1.5 text-sm text-ink-soft sm:text-base">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}
