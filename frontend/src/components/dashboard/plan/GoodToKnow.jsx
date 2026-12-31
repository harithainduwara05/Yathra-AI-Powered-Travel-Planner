import { useState } from 'react'
import { ChevronDown, Gauge, Lightbulb } from 'lucide-react'
import { Pill } from './bits'

const SOURCE_LABELS = {
  routing: { google: 'Google Maps', mock: 'Estimated roads' },
  weather: { 'open-meteo': 'Live forecast', climate: 'Seasonal weather', mixed: 'Forecast + seasonal' },
  ai: { gemini: 'YATHRA AI', mock: 'Basic planner' },
}

/** Inputs the cost model received for the recommended route, for checking how the price was made. */
function ModelInputs({ inputs }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-2xl bg-white/40 p-3">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between text-xs font-bold text-ink-soft">
        <span className="flex items-center gap-1.5"><Gauge className="h-3.5 w-3.5" />What the cost model was given</span>
        <ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 text-[11px] sm:grid-cols-2">
          {Object.entries(inputs).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-2 border-b border-ink/5 py-0.5">
              <dt className="text-ink-muted">{k}</dt>
              <dd className="font-mono font-semibold text-ink">{typeof v === 'number' ? Math.round(v * 100) / 100 : v}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}

/** Tips, where the facts came from, and the cost model's inputs. */
export default function GoodToKnow({ plan, route }) {
  return (
    <div className="flex flex-col gap-5">
      {plan.tips.length > 0 && (
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {plan.tips.map((t) => (
            <li key={t} className="flex gap-2.5 rounded-2xl bg-white/70 p-3.5 text-sm text-ink-soft">
              <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />{t}
            </li>
          ))}
        </ul>
      )}
      <div>
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-muted">What this plan is based on</h3>
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(SOURCE_LABELS).map(([key, labels]) => (
            <Pill key={key} className={plan.sources[key] === 'mock' || plan.sources[key] === 'climate' ? 'bg-slate-100 text-slate-600' : 'bg-brand-50 text-brand-700'}>
              {labels[plan.sources[key]] ?? plan.sources[key]}
            </Pill>
          ))}
        </div>
      </div>
      {route && <ModelInputs inputs={route.model_inputs} />}
    </div>
  )
}
