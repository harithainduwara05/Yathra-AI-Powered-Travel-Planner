import { useState } from 'react'
import { ArrowLeft, ArrowRight, TreePalm } from 'lucide-react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Alert } from '../components/AuthLayout'
import Logo from '../components/Logo'
import Photo from '../components/ui/Photo'
import Button from '../components/ui/Button'
import { ChipGroup, Select } from '../components/ui/Field'
import GlassCard from '../components/ui/GlassCard'
import { ErrorState, Spinner } from '../components/ui/States'
import { useAuth } from '../context/AuthContext'
import { useProfile } from '../context/ProfileContext'
import { INTERESTS, LANGUAGES, TRAVEL_STYLES } from '../lib/travel'

const DEFAULTS = { home_city: 'colombo', interests: [], travel_style: 'comfort', default_travelers: 1, language: 'en' }

const TRAVELER_OPTIONS = [
  { value: 1, label: 'Solo' },
  { value: 2, label: 'Couple' },
  { value: 4, label: 'Family / 3–5' },
  { value: 6, label: 'Group / 6+' },
]

/** First-run setup after sign up: 2 short steps. The answers pre-fill every new trip. */
export default function Onboarding() {
  const { user } = useAuth()
  const { preferences, destinations, savePreferences, error: loadError, retry } = useProfile()
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [form, setForm] = useState(DEFAULTS)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (loadError) return <div className="grid min-h-[100svh] place-items-center p-5"><ErrorState message={loadError} onRetry={retry} /></div>
  if (preferences === undefined) return <Spinner full />
  if (preferences && !busy) return <Navigate to="/dashboard" replace />

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }))

  async function finish(values) {
    setError('')
    setBusy(true)
    try {
      await savePreferences(values)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const steps = [
    {
      title: 'What do you love about travelling?',
      subtitle: 'Pick as many as you like. We use them to suggest places and plan your days.',
      body: (
        <>
          <ChipGroup options={INTERESTS} value={form.interests} onChange={set('interests')} multiple />
          <fieldset className="mt-7">
            <legend className="mb-2 text-sm font-semibold text-ink-soft">Your travel style</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {TRAVEL_STYLES.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  aria-pressed={form.travel_style === s.value}
                  onClick={() => set('travel_style')(s.value)}
                  className={`rounded-2xl border p-4 text-left transition ${
                    form.travel_style === s.value
                      ? 'border-brand-500 bg-brand-50 ring-4 ring-brand-500/15'
                      : 'border-white/80 bg-white/60 hover:border-brand-300'
                  }`}
                >
                  <p className="font-bold text-ink">{s.label}</p>
                  <p className="mt-1 text-xs text-ink-soft">{s.hint}</p>
                </button>
              ))}
            </div>
          </fieldset>
        </>
      ),
    },
    {
      title: 'A few travel basics',
      subtitle: 'These become the defaults for new trips. You can change them any time in your profile.',
      body: (
        <div className="grid gap-5 sm:grid-cols-2">
          <Select
            label="Where do you usually start your trips?"
            value={form.home_city}
            onChange={(e) => set('home_city')(e.target.value)}
            options={destinations.map((d) => ({ value: d.slug, label: `${d.name} · ${d.province}` }))}
          />
          <Select label="Preferred language" value={form.language} onChange={(e) => set('language')(e.target.value)} options={LANGUAGES} />
          <ChipGroup
            className="sm:col-span-2"
            label="Who do you usually travel with?"
            options={TRAVELER_OPTIONS}
            value={form.default_travelers}
            onChange={set('default_travelers')}
          />
        </div>
      ),
    },
  ]
  const current = steps[step]
  const last = step === steps.length - 1

  return (
    <div className="relative isolate grid min-h-[100svh] place-items-center p-4 sm:p-8 animate-page">
      <Photo src="/images/signup-tea-hills.jpg" sizes="50vw" aria-hidden className="fixed inset-0 -z-20 h-full w-full object-cover" />
      <div className="fixed inset-0 -z-10 bg-[#eef6f5]/55 backdrop-blur-sm" />

      <GlassCard strong className="w-full max-w-2xl p-6 sm:p-10">
        <div className="flex items-center justify-between gap-4">
          <Logo />
          <button type="button" disabled={busy} onClick={() => finish(DEFAULTS)} className="text-sm font-semibold text-ink-muted hover:text-brand-700">
            Skip for now
          </button>
        </div>

        <div className="mt-8 flex items-center gap-2" aria-label={`Step ${step + 1} of ${steps.length}`}>
          {steps.map((_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full transition ${i <= step ? 'bg-brand-500' : 'bg-ink/10'}`} />
          ))}
        </div>

        <p className="eyebrow mt-6"><TreePalm className="h-3.5 w-3.5" />Welcome, {user.full_name.split(' ')[0]} · step {step + 1} of {steps.length}</p>
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{current.title}</h1>
        <p className="mt-2 text-ink-soft">{current.subtitle}</p>

        <div className="mt-7">{current.body}</div>

        {error && <div className="mt-6"><Alert>{error}</Alert></div>}

        <div className="mt-9 flex items-center justify-between gap-3">
          {step > 0 ? (
            <Button variant="glass" onClick={() => setStep(step - 1)} disabled={busy}><ArrowLeft className="h-4 w-4" />Back</Button>
          ) : <span />}
          <Button onClick={() => (last ? finish(form) : setStep(step + 1))} disabled={busy}>
            {busy ? 'Saving…' : last ? 'Go to my dashboard' : 'Continue'}
            {!busy && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
          </Button>
        </div>
      </GlassCard>
    </div>
  )
}
