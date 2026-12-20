import { useId } from 'react'
import { Check, ChevronDown } from 'lucide-react'

const control =
  'w-full rounded-2xl border border-white/80 bg-white/70 px-4 text-[15px] text-ink placeholder:text-ink-muted/80 ' +
  'shadow-[0_1px_2px_rgb(12_42_47_/_0.04)] backdrop-blur transition outline-none ' +
  'hover:border-brand-200 focus:border-brand-400 focus:bg-white focus:ring-4 focus:ring-brand-500/15'

function Label({ htmlFor, children }) {
  return <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-semibold text-ink-soft">{children}</label>
}

export function Select({ label, options, className = '', ...props }) {
  const id = useId()
  return (
    <div className={className}>
      {label && <Label htmlFor={id}>{label}</Label>}
      <div className="relative">
        <select id={id} className={`${control} h-12 cursor-pointer appearance-none pr-10`} {...props}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
      </div>
    </div>
  )
}

export function Textarea({ label, className = '', ...props }) {
  const id = useId()
  return (
    <div className={className}>
      {label && <Label htmlFor={id}>{label}</Label>}
      <textarea id={id} className={`${control} min-h-28 py-3`} {...props} />
    </div>
  )
}

/**
 * Toggle chips. `multiple` → value is an array; otherwise a single value.
 * options: [{ value, label, icon? }]
 */
export function ChipGroup({ label, options, value, onChange, multiple = false, className = '' }) {
  const selected = (v) => (multiple ? value.includes(v) : value === v)
  const toggle = (v) => {
    if (!multiple) return onChange(v)
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])
  }
  return (
    <fieldset className={className}>
      {label && <legend className="mb-2 text-sm font-semibold text-ink-soft">{label}</legend>}
      <div className="flex flex-wrap gap-2">
        {options.map(({ value: v, label: l, icon: Icon }) => {
          const on = selected(v)
          return (
            <button
              key={v}
              type="button"
              onClick={() => toggle(v)}
              aria-pressed={on}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition ${
                on
                  ? 'border-brand-500 bg-brand-600 text-white shadow-btn'
                  : 'border-white/80 bg-white/70 text-ink-soft hover:border-brand-300 hover:text-brand-700'
              }`}
            >
              {on && multiple ? <Check className="h-4 w-4" /> : Icon && <Icon className="h-4 w-4" />}
              {l}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
