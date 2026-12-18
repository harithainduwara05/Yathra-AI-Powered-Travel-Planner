import { useId, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

const fieldCls =
  'h-[var(--field-h,3rem)] w-full rounded-2xl border border-white/80 bg-white/70 pl-11 pr-4 text-[15px] text-ink placeholder:text-ink-muted/80 ' +
  'shadow-[0_1px_2px_rgb(12_42_47_/_0.04)] backdrop-blur transition outline-none ' +
  'hover:border-brand-200 focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-500/15'

/** Text input with a leading icon, optional label, and a show/hide toggle for passwords. */
export default function Input({ label, icon: Icon, type = 'text', error, className = '', ...props }) {
  const id = useId()
  const [show, setShow] = useState(false)
  const isPassword = type === 'password'

  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="mb-[var(--label-gap,0.375rem)] block text-sm font-semibold text-ink-soft">
          {label}
        </label>
      )}
      <div className="relative">
        {Icon && (
          <Icon aria-hidden className="pointer-events-none absolute left-4 top-1/2 z-10 h-[18px] w-[18px] -translate-y-1/2 text-ink-muted" />
        )}
        <input
          id={id}
          type={isPassword && show ? 'text' : type}
          className={`${fieldCls} ${isPassword ? 'pr-12' : ''} ${Icon ? '' : 'pl-4'} ${error ? 'border-rose-300' : ''}`}
          aria-invalid={error ? true : undefined}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-ink-muted transition hover:bg-brand-50 hover:text-brand-700"
            aria-label={show ? 'Hide password' : 'Show password'}
          >
            {show ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
          </button>
        )}
      </div>
      {error && <p className="mt-1.5 text-xs font-medium text-rose-600">{error}</p>}
    </div>
  )
}

export function Checkbox({ children, className = '', ...props }) {
  return (
    <label className={`flex cursor-pointer select-none items-start gap-2.5 text-sm text-ink-soft ${className}`}>
      <input
        type="checkbox"
        className="mt-0.5 h-[18px] w-[18px] shrink-0 cursor-pointer rounded-md border-ink/20 accent-brand-600"
        {...props}
      />
      <span>{children}</span>
    </label>
  )
}
