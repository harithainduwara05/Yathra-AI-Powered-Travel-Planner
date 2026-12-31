import { useState } from 'react'
import { BadgeCheck, Wallet } from 'lucide-react'
import { formatLKR } from '../../../lib/travel'

const VERDICT = {
  within: { label: 'Fits your budget', cls: 'text-emerald-700' },
  tight: { label: 'Slightly over your budget', cls: 'text-amber-700' },
  over: { label: 'Over your budget', cls: 'text-rose-700' },
}

/**
 * The trip's cost. With partners in the plan, their real prices replace the matching parts of the
 * AI estimate (planner/partners.py), and each line says whether it is a partner price or an estimate.
 */
export default function CostPanel({ budget, partners, travelers, impossible }) {
  const [perPerson, setPerPerson] = useState(false)
  const money = (n) => formatLKR(perPerson ? n / travelers : n)
  const real = partners?.budget && partners.picks.length > 0 ? partners.budget : null
  const groups = new Set(partners?.picks.map((p) => p.group))
  const rows = [
    [budget.transport_kind === 'public' ? 'Bus / train fares' : 'Transport', real?.transport ?? budget.transport.estimate, groups.has('vehicle')],
    ['Stay', real?.stay ?? budget.stay, groups.has('stay')],
    ['Food', real?.food ?? budget.food, groups.has('food')],
    ['Activities & tickets', real?.activities ?? budget.activities, groups.has('experience')],
  ]
  const verdict = real
    ? real.user_budget && VERDICT[real.within_budget ? 'within' : 'over']
    : budget.verdict && VERDICT[budget.verdict]
  const difference = real ? real.difference : budget.difference
  const partnerCount = new Set(partners?.picks.map((p) => p.business_id)).size
  return (
    <div className="rounded-2xl bg-white/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-ink"><Wallet className="h-4 w-4 text-brand-600" />{real ? 'Trip cost' : 'Predicted cost'}</h3>
        {travelers > 1 && (
          <div className="flex rounded-full bg-ink/5 p-0.5 text-xs font-bold">
            {[[false, `All ${travelers}`], [true, 'Per person']].map(([value, label]) => (
              <button key={label} type="button" aria-pressed={perPerson === value} onClick={() => setPerPerson(value)}
                className={`rounded-full px-3 py-1 transition ${perPerson === value ? 'bg-white text-ink shadow-sm' : 'text-ink-soft hover:text-ink'}`}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="mt-2 text-2xl font-extrabold tracking-tight text-ink">{money(real ? real.total : budget.total.estimate)}</p>
      {real ? (
        <p className="text-xs text-ink-muted">
          Uses real prices from {partnerCount} verified partner{partnerCount > 1 ? 's' : ''}. The AI estimate alone was {money(budget.total.estimate)}.
        </p>
      ) : (
        <p className="text-xs text-ink-muted">Likely {money(budget.total.low)} – {money(budget.total.high)}</p>
      )}
      <dl className="mt-3 flex flex-col gap-2 text-sm">
        {rows.map(([label, value, partner]) => (
          <div key={label} className="flex items-center justify-between gap-3">
            <dt className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-ink-soft">
              {label}
              {real && (partner
                ? <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-brand-700"><BadgeCheck className="h-3 w-3" />partner price</span>
                : <span className="text-[10px] font-semibold text-ink-muted">estimate</span>)}
            </dt>
            <dd className="shrink-0 font-semibold text-ink">{money(value)}</dd>
          </div>
        ))}
      </dl>
      {impossible ? (
        <p className="mt-3 border-t border-ink/10 pt-3 text-sm font-bold text-rose-700">This is the cost of a trip that cannot be driven in these days. Fix the plan first.</p>
      ) : verdict && (
        <p className={`mt-3 border-t border-ink/10 pt-3 text-sm font-bold ${verdict.cls}`}>
          {verdict.label}: {money(Math.abs(difference))} {difference >= 0 ? 'to spare from' : 'more than'} your {money(real?.user_budget ?? budget.user_budget)}
        </p>
      )}
    </div>
  )
}
