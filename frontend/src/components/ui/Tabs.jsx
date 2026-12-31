/** Pill tabs. Left/right arrows move between them, as screen reader and keyboard users expect. */
export default function Tabs({ items, value, onChange, label }) {
  function onKeyDown(e) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const next = (items.findIndex((t) => t.value === value) + step + items.length) % items.length
    onChange(items[next].value)
    e.currentTarget.children[next].focus()
  }

  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex gap-1.5 overflow-x-auto pb-1">
      {items.map((t) => {
        const on = t.value === value
        return (
          <button
            key={t.value} type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => onChange(t.value)}
            className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition
              ${on ? 'bg-ink text-white shadow-glass' : 'bg-white/70 text-ink-soft hover:bg-white hover:text-ink'}`}
          >
            {t.icon && <t.icon className="h-4 w-4" />}
            <span>{t.label}</span>
            {t.hint && <span className={`text-xs font-medium ${on ? 'text-white/70' : 'text-ink-muted'}`}>{t.hint}</span>}
            {t.count != null && <span className={`rounded-full px-1.5 text-[11px] font-bold ${on ? 'bg-white/20' : 'bg-ink/5'}`}>{t.count}</span>}
          </button>
        )
      })}
    </div>
  )
}
