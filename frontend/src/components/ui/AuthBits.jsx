import { Check, Circle } from 'lucide-react'
import { PASSWORD_RULES } from '../../lib/password'

/** The password rules, each ticked as soon as the typed password meets it. */
export function PasswordRules({ value }) {
  return (
    <ul aria-label="Password rules" className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold">
      {PASSWORD_RULES.map(({ label, ok }) => {
        const met = ok(value)
        return (
          <li key={label} className={`inline-flex items-center gap-1.5 transition-colors ${met ? 'text-brand-700' : 'text-ink-muted'}`}>
            {met ? <Check aria-hidden className="h-3.5 w-3.5" strokeWidth={3} /> : <Circle aria-hidden className="h-3.5 w-3.5" />}
            {label}
            <span className="sr-only">{met ? '(done)' : '(not yet)'}</span>
          </li>
        )
      })}
    </ul>
  )
}

/** Opens in a new tab, so a half-filled form is not lost. */
export function LegalLink({ to, children }) {
  return <a href={to} target="_blank" rel="noreferrer" className="font-semibold text-brand-700 hover:underline">{children}</a>
}
