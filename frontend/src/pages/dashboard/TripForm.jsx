import { useEffect, useState } from 'react'
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CalendarDays, Check, MapPin, Save, TriangleAlert, Type, Users, Wallet, X,
} from 'lucide-react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Alert } from '../../components/AuthLayout'
import Button from '../../components/ui/Button'
import { ChipGroup, Select, Textarea } from '../../components/ui/Field'
import GlassCard from '../../components/ui/GlassCard'
import Input from '../../components/ui/Input'
import { ErrorState, PageHeader, Spinner } from '../../components/ui/States'
import { useProfile } from '../../context/ProfileContext'
import { api } from '../../lib/api'
import {
  addDays, daysBetween, formatLKR, formatRange, INTERESTS, labelOf, todayISO, TRANSPORT, TRAVEL_STYLES,
} from '../../lib/travel'

// The same as PLAN_FIELDS in backend/app/routers/trips.py: changing one of these removes the saved plan
const PLAN_FIELDS = ['start_city', 'destinations', 'start_date', 'end_date', 'travelers', 'transport', 'budget_lkr', 'interests']

const STEPS = ['Where', 'When & who', 'Your style']

function autoTitle(names) {
  if (names.length === 0) return 'My trip'
  if (names.length === 1) return `Trip to ${names[0]}`
  if (names.length === 2) return `${names[0]} & ${names[1]}`
  return `${names[0]}, ${names[1]} & more`
}

/** Ordered list of chosen stops with move up / down / remove. */
function StopList({ stops, onChange, placeBySlug }) {
  const move = (i, dir) => {
    const next = [...stops]
    ;[next[i], next[i + dir]] = [next[i + dir], next[i]]
    onChange(next)
  }
  const iconBtn = 'grid h-8 w-8 place-items-center rounded-full text-ink-muted transition hover:bg-brand-50 hover:text-brand-700 disabled:opacity-30 disabled:hover:bg-transparent'
  return (
    <ol className="flex flex-col gap-2">
      {stops.map((slug, i) => (
        <li key={slug} className="flex items-center gap-3 rounded-2xl border border-white/80 bg-white/70 px-3 py-2">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">{i + 1}</span>
          <span className="flex-1 font-semibold text-ink">{placeBySlug(slug)?.name}</span>
          <button type="button" className={iconBtn} disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp className="h-4 w-4" /></button>
          <button type="button" className={iconBtn} disabled={i === stops.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown className="h-4 w-4" /></button>
          <button type="button" className={`${iconBtn} hover:!bg-rose-50 hover:!text-rose-600`} onClick={() => onChange(stops.filter((s) => s !== slug))} aria-label="Remove"><X className="h-4 w-4" /></button>
        </li>
      ))}
    </ol>
  )
}

export default function TripForm() {
  const { id } = useParams()
  const editing = Boolean(id)
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { preferences, destinations, placeBySlug } = useProfile()

  const [form, setForm] = useState(() => {
    const start = addDays(todayISO(), 14)
    const to = params.get('to')
    return {
      title: '',
      start_city: preferences.home_city,
      destinations: to && placeBySlug(to) ? [to] : [],
      start_date: start,
      end_date: addDays(start, 3),
      travelers: preferences.default_travelers,
      budget_lkr: '',
      interests: preferences.interests,
      transport: 'mixed',
      notes: '',
    }
  })
  const [saved, setSaved] = useState(null) // the dates the trip had when editing began
  const [loaded, setLoaded] = useState(!editing)
  const [loadError, setLoadError] = useState('')
  const [step, setStep] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [hasPlan, setHasPlan] = useState(false)
  const [left, setLeft] = useState(null) // AI plans left today, null when unknown or without a limit
  const [confirm, setConfirm] = useState('') // status to save once they agree to lose the plan

  useEffect(() => {
    if (!editing) return
    api
      .trip(id)
      .then((t) => {
        setForm({ ...t, notes: t.notes ?? '' })
        setSaved(t)
        setLoaded(true)
      })
      .catch((err) => setLoadError(err.message))
    // Only for the warning; without them saving still works
    api.savedPlan(id).then(() => setHasPlan(true)).catch(() => {})
    api.planUsage().then((u) => setLeft(u.left)).catch(() => {})
  }, [editing, id])

  if (loadError) return <ErrorState message={loadError} />
  if (!loaded) return <Spinner full />

  const set = (key) => (value) => {
    setError('')
    setConfirm('')
    setForm((f) => ({ ...f, [key]: value }))
  }
  const onInput = (e) => set(e.target.name)(e.target.value)

  const days = form.start_date && form.end_date ? daysBetween(form.start_date, form.end_date) + 1 : 0
  const style = TRAVEL_STYLES.find((s) => s.value === preferences.travel_style)
  const suggested = days > 0 && form.travelers > 0 ? style.perDay * form.travelers * days : 0
  const names = form.destinations.map((s) => placeBySlug(s)?.name).filter(Boolean)

  // A trip cannot be put in the past, but one that already is may keep its dates (same rule as the backend)
  const today = todayISO()
  const gone = (key) => form[key] < today && form[key] !== saved?.[key]

  function validate(s) {
    if (s === 0 && form.destinations.length === 0) return 'Choose at least one place to visit.'
    if (s === 1) {
      if (!form.start_date || !form.end_date) return 'Choose your travel dates.'
      if (form.end_date < form.start_date) return 'The end date must be on or after the start date.'
      if (gone('start_date')) return 'The start date has already passed. Choose today or a later date.'
      if (gone('end_date')) return 'The end date has already passed. Choose today or a later date.'
      if (days > 61) return 'A trip can be at most 60 days long.'
      const n = Number(form.travelers)
      if (!Number.isInteger(n) || n < 1 || n > 50) return 'Travellers must be between 1 and 50.'
      if (form.budget_lkr === '' || Number(form.budget_lkr) < 0) return 'Enter your total budget in LKR.'
    }
    return ''
  }

  function goTo(target) {
    // Moving forward checks every step in between
    for (let s = step; s < target; s++) {
      const msg = validate(s)
      if (msg) { setStep(s); setError(msg); return }
    }
    setError('')
    setStep(target)
  }

  async function save(status, agreed = false) {
    for (let s = 0; s < STEPS.length; s++) {
      const msg = validate(s)
      if (msg) { setStep(s); setError(msg); return }
    }
    setError('')
    const payload = {
      title: form.title.trim() || autoTitle(names),
      start_city: form.start_city,
      destinations: form.destinations,
      start_date: form.start_date,
      end_date: form.end_date,
      travelers: Number(form.travelers),
      budget_lkr: Math.round(Number(form.budget_lkr)),
      interests: form.interests,
      transport: form.transport,
      status,
      notes: form.notes,
    }
    const replans = editing && hasPlan && PLAN_FIELDS.some((k) => JSON.stringify(payload[k]) !== JSON.stringify(saved[k]))
    if (replans && !agreed) return setConfirm(status)
    setBusy(true)
    try {
      const trip = editing ? await api.updateTrip(id, payload) : await api.createTrip(payload)
      navigate(`/dashboard/trips/${trip.id}`, { replace: editing })
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const stepBody = [
    // ---- 1. Where ----
    <div key="where" className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div>
        <p className="mb-2 text-sm font-semibold text-ink-soft">Places to visit <span className="font-normal text-ink-muted">(tap to add, in the order you want to go)</span></p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
          {destinations.map((d) => {
            const on = form.destinations.includes(d.slug)
            return (
              <button
                key={d.slug}
                type="button"
                aria-pressed={on}
                onClick={() => set('destinations')(on ? form.destinations.filter((s) => s !== d.slug) : [...form.destinations, d.slug])}
                className={`flex items-center gap-2 rounded-2xl border px-3 py-2.5 text-left text-sm transition ${
                  on ? 'border-brand-500 bg-brand-50 font-bold text-brand-800' : 'border-white/80 bg-white/60 font-semibold text-ink-soft hover:border-brand-300'
                }`}
              >
                {on ? <Check className="h-4 w-4 shrink-0 text-brand-600" /> : <MapPin className="h-4 w-4 shrink-0 text-ink-muted" />}
                <span className="min-w-0">
                  <span className="block truncate">{d.name}</span>
                  <span className="block truncate text-[11px] font-medium text-ink-muted">{d.province}</span>
                </span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="flex flex-col gap-5">
        <Select
          label="Starting from"
          name="start_city"
          value={form.start_city}
          onChange={onInput}
          options={destinations.map((d) => ({ value: d.slug, label: d.name }))}
        />
        <div>
          <p className="mb-2 text-sm font-semibold text-ink-soft">Your route</p>
          {form.destinations.length ? (
            <StopList stops={form.destinations} onChange={set('destinations')} placeBySlug={placeBySlug} />
          ) : (
            <p className="rounded-2xl border border-dashed border-ink/15 p-4 text-sm text-ink-muted">No places yet. Pick at least one.</p>
          )}
        </div>
        <Input label="Trip name (optional)" icon={Type} name="title" maxLength={120} placeholder={autoTitle(names)} value={form.title} onChange={onInput} />
      </div>
    </div>,

    // ---- 2. When & who ----
    <div key="when" className="grid gap-5 sm:grid-cols-2">
      <Input label="Start date" icon={CalendarDays} type="date" name="start_date" min={saved?.start_date < today ? saved.start_date : today} value={form.start_date} onChange={onInput} required />
      <Input label="End date" icon={CalendarDays} type="date" name="end_date" min={form.start_date} value={form.end_date} onChange={onInput} required />
      <Input label="Travellers" icon={Users} type="number" name="travelers" min={1} max={50} value={form.travelers} onChange={onInput} required />
      <div>
        <Input label="Total budget (LKR)" icon={Wallet} type="number" name="budget_lkr" min={0} step={1000} placeholder="e.g. 150000" value={form.budget_lkr} onChange={onInput} required />
        {suggested > 0 && (
          <p className="mt-1.5 text-xs text-ink-muted">
            {style.label} style ≈ {formatLKR(suggested)} for {form.travelers} × {days} day{days > 1 ? 's' : ''}.{' '}
            <button type="button" className="font-bold text-brand-700 hover:underline" onClick={() => set('budget_lkr')(String(suggested))}>Use this</button>
          </p>
        )}
      </div>
      <ChipGroup className="sm:col-span-2" label="Getting around" options={TRANSPORT} value={form.transport} onChange={set('transport')} />
    </div>,

    // ---- 3. Style ----
    <div key="style" className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="flex flex-col gap-6">
        <ChipGroup label="What do you want to do on this trip?" options={INTERESTS} value={form.interests} onChange={set('interests')} multiple />
        <Textarea label="Notes (optional)" name="notes" maxLength={2000} placeholder="Must-see places, food preferences, things to avoid…" value={form.notes} onChange={onInput} />
      </div>
      <div className="rounded-3xl border border-white/80 bg-white/60 p-5 text-sm">
        <p className="font-bold text-ink">Summary</p>
        <dl className="mt-3 flex flex-col gap-2 text-ink-soft">
          <div><dt className="text-xs font-semibold text-ink-muted">Trip</dt><dd className="font-semibold text-ink">{form.title.trim() || autoTitle(names)}</dd></div>
          <div><dt className="text-xs font-semibold text-ink-muted">Route</dt><dd>{[placeBySlug(form.start_city)?.name, ...names].join(' → ')}</dd></div>
          <div><dt className="text-xs font-semibold text-ink-muted">Dates</dt><dd>{form.start_date && form.end_date ? `${formatRange(form.start_date, form.end_date)} · ${days} days` : '—'}</dd></div>
          <div><dt className="text-xs font-semibold text-ink-muted">Travellers · transport</dt><dd>{form.travelers} · {labelOf(TRANSPORT, form.transport)}</dd></div>
          <div><dt className="text-xs font-semibold text-ink-muted">Budget</dt><dd>{form.budget_lkr !== '' ? formatLKR(Number(form.budget_lkr)) : '—'}</dd></div>
        </dl>
      </div>
    </div>,
  ]

  const last = step === STEPS.length - 1

  return (
    <>
      <PageHeader
        eyebrow={editing ? 'Edit trip' : 'New trip'}
        title={editing ? form.title || 'Edit trip' : 'Plan a trip'}
        subtitle="Choose where, when and how. The AI itinerary builder will use these details once it is ready."
      />

      <GlassCard strong className="p-5 sm:p-8">
        <ol className="mb-7 grid grid-cols-3 gap-2">
          {STEPS.map((label, i) => (
            <li key={label}>
              <button type="button" onClick={() => goTo(i)} className="w-full text-left" aria-current={i === step ? 'step' : undefined}>
                <span className={`block h-1.5 rounded-full transition ${i <= step ? 'bg-brand-500' : 'bg-ink/10'}`} />
                <span className={`mt-2 block text-xs font-bold sm:text-sm ${i === step ? 'text-brand-700' : 'text-ink-muted'}`}>
                  {i + 1}. {label}
                </span>
              </button>
            </li>
          ))}
        </ol>

        {stepBody[step]}

        {error && <div className="mt-6"><Alert>{error}</Alert></div>}

        {confirm && (
          <div role="alert" className="mt-6 rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-sm text-amber-900">
            <p className="flex items-center gap-2 font-bold"><TriangleAlert className="h-5 w-5 shrink-0" />Your current AI plan will be removed</p>
            <p className="mt-1">
              These changes do not fit the plan you have, so you will need to make a new one.
              {left === 0 ? ' You have no AI plans left today, so that is only possible after midnight.' : left !== null && ` You have ${left} AI plan${left > 1 ? 's' : ''} left today.`}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => save(confirm, true)} disabled={busy}>{busy ? 'Saving…' : 'OK, save changes'}</Button>
              <Button size="sm" variant="glass" onClick={() => setConfirm('')} disabled={busy}>Keep my plan</Button>
            </div>
          </div>
        )}

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
          {step > 0 ? (
            <Button variant="glass" onClick={() => goTo(step - 1)} disabled={busy}><ArrowLeft className="h-4 w-4" />Back</Button>
          ) : (
            <Button variant="glass" onClick={() => navigate(-1)} disabled={busy}>Cancel</Button>
          )}
          <div className="flex flex-wrap gap-2">
            {last && <Button variant="outline" onClick={() => save('draft')} disabled={busy}>Save as draft</Button>}
            {last ? (
              <Button onClick={() => save('planned')} disabled={busy}><Save className="h-4 w-4" />{busy ? 'Saving…' : 'Save trip'}</Button>
            ) : (
              <Button onClick={() => goTo(step + 1)}>Continue <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></Button>
            )}
          </div>
        </div>
      </GlassCard>
    </>
  )
}
