import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  CalendarDays, CheckCircle2, KeyRound, Lock, Mail, MapPin, Save, SlidersHorizontal, Sparkles, User, UserRound, Users,
} from 'lucide-react'
import { Alert } from '../../components/AuthLayout'
import CloseAccount from '../../components/dashboard/CloseAccount'
import Button from '../../components/ui/Button'
import { ChipGroup, Select } from '../../components/ui/Field'
import GlassCard from '../../components/ui/GlassCard'
import { PasswordRules } from '../../components/ui/AuthBits'
import Input from '../../components/ui/Input'
import { PageHeader } from '../../components/ui/States'
import Tabs from '../../components/ui/Tabs'
import { useAuth } from '../../context/AuthContext'
import { useProfile } from '../../context/ProfileContext'
import { api } from '../../lib/api'
import { nameProblem } from '../../lib/name'
import { passwordProblem } from '../../lib/password'
import { initials, INTERESTS, labelOf, LANGUAGES, TRAVEL_STYLES } from '../../lib/travel'

function Saved({ show }) {
  if (!show) return null
  return <span className="flex items-center gap-1.5 text-sm font-semibold text-brand-700"><CheckCircle2 className="h-4 w-4" />Saved</span>
}

/** Runs a save action and tracks busy / error / "saved" state for one form. */
function useSave() {
  const [state, setState] = useState({ busy: false, error: '', saved: false })
  async function run(action) {
    setState({ busy: true, error: '', saved: false })
    try {
      await action()
      setState({ busy: false, error: '', saved: true })
      return true
    } catch (err) {
      setState({ busy: false, error: err.message, saved: false })
      return false
    }
  }
  const reset = () => setState((s) => (s.saved || s.error ? { ...s, saved: false, error: '' } : s))
  return [state, run, reset]
}

function AccountCard() {
  const { user, setUser } = useAuth()
  const [name, setName] = useState(user.full_name)
  const [state, run, reset] = useSave()

  const submit = (e) => {
    e.preventDefault()
    run(async () => setUser(await api.updateProfile({ full_name: name })))
  }

  return (
    <GlassCard strong className="p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><User className="h-4 w-4 text-brand-600" />Account details</h2>
      <p className="mt-1 text-sm text-ink-soft">Businesses see your name when you book with them.</p>
      <form onSubmit={submit} className="mt-5 flex flex-col gap-4">
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Input label="Full name" icon={User} value={name} maxLength={120} required onChange={(e) => { setName(e.target.value); reset() }} error={name !== user.full_name ? nameProblem(name) : ''} />
          <Input label="Email address" icon={Mail} value={user.email} disabled readOnly />
        </div>
        {state.error && <Alert>{state.error}</Alert>}
        <div className="flex items-center gap-4">
          <Button type="submit" size="sm" disabled={state.busy || nameProblem(name) || name.trim() === user.full_name}>
            <Save className="h-4 w-4" />{state.busy ? 'Saving…' : 'Save name'}
          </Button>
          <Saved show={state.saved} />
        </div>
      </form>
    </GlassCard>
  )
}

function PreferencesCard() {
  const { preferences, destinations, savePreferences } = useProfile()
  const [form, setForm] = useState(preferences)
  const [state, run, reset] = useSave()
  const set = (key) => (value) => { setForm((f) => ({ ...f, [key]: value })); reset() }

  return (
    <GlassCard strong className="p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><SlidersHorizontal className="h-4 w-4 text-brand-600" />Travel preferences</h2>
      <p className="mt-1 text-sm text-ink-soft">New trips start with these, and recommendations follow your interests.</p>
      <div className="mt-5 flex flex-col gap-6">
        <ChipGroup label="Interests" options={INTERESTS} value={form.interests} onChange={set('interests')} multiple />
        <ChipGroup label="Travel style" options={TRAVEL_STYLES} value={form.travel_style} onChange={set('travel_style')} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Select label="Home city" value={form.home_city} onChange={(e) => set('home_city')(e.target.value)} options={destinations.map((d) => ({ value: d.slug, label: d.name }))} />
          <Input
            label="Usual travellers"
            icon={Users}
            type="number"
            min={1}
            max={50}
            value={form.default_travelers}
            onChange={(e) => set('default_travelers')(e.target.value)}
          />
          <Select label="Language" value={form.language} onChange={(e) => set('language')(e.target.value)} options={LANGUAGES} />
        </div>
        {state.error && <Alert>{state.error}</Alert>}
        <div className="flex items-center gap-4">
          <Button
            size="sm"
            disabled={state.busy}
            onClick={() => run(() => savePreferences({ ...form, default_travelers: Number(form.default_travelers) }))}
          >
            <Save className="h-4 w-4" />{state.busy ? 'Saving…' : 'Save preferences'}
          </Button>
          <Saved show={state.saved} />
        </div>
        <p className="text-xs text-ink-muted">The app is in English for now. Your language choice is saved for when Sinhala and Tamil arrive.</p>
      </div>
    </GlassCard>
  )
}

function PasswordCard() {
  const { user } = useAuth()
  const empty = { current_password: '', new_password: '', confirm: '' }
  const [form, setForm] = useState(empty)
  const [state, run, reset] = useSave()
  const [mismatch, setMismatch] = useState('')
  const [weak, setWeak] = useState('')
  const onChange = (e) => { setForm((f) => ({ ...f, [e.target.name]: e.target.value })); setMismatch(''); setWeak(''); reset() }

  async function submit(e) {
    e.preventDefault()
    if (passwordProblem(form.new_password)) return setWeak(passwordProblem(form.new_password))
    if (form.new_password !== form.confirm) return setMismatch('Passwords do not match.')
    const ok = await run(() => api.changePassword({ current_password: form.current_password, new_password: form.new_password }))
    if (ok) setForm(empty)
  }

  return (
    <GlassCard strong className="p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><KeyRound className="h-4 w-4 text-brand-600" />Change password</h2>
      <form onSubmit={submit} className="mt-5 flex flex-col gap-4">
        <Input label="Current password" icon={Lock} type="password" name="current_password" autoComplete="current-password" required value={form.current_password} onChange={onChange} />
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Input label="New password" icon={Lock} type="password" name="new_password" autoComplete="new-password" maxLength={72} placeholder="Min. 8 characters" required value={form.new_password} onChange={onChange} error={weak} />
          <Input label="Confirm new password" icon={Lock} type="password" name="confirm" autoComplete="new-password" required value={form.confirm} onChange={onChange} error={mismatch} />
        </div>
        <PasswordRules value={form.new_password} />
        {state.error && <Alert>{state.error}</Alert>}
        <p className="text-xs text-ink-muted">Joined with Google or forgot it? <Link to="/forgot-password" state={{ email: user.email }} className="font-semibold text-brand-700 hover:underline">Set a password by email</Link>.</p>
        <div className="flex items-center gap-4">
          <Button type="submit" size="sm" disabled={state.busy}>{state.busy ? 'Updating…' : 'Update password'}</Button>
          <Saved show={state.saved} />
        </div>
      </form>
    </GlassCard>
  )
}

/** Who this is, next to every tab. */
function Summary() {
  const { user } = useAuth()
  const { preferences, placeBySlug } = useProfile()
  const facts = [
    [MapPin, 'Home city', placeBySlug(preferences.home_city)?.name],
    [Sparkles, 'Travel style', labelOf(TRAVEL_STYLES, preferences.travel_style)],
    [Users, 'Usual travellers', preferences.default_travelers],
    [CalendarDays, 'Member since', new Date(user.created_at).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })],
  ]
  return (
    <GlassCard strong className="overflow-hidden lg:sticky lg:top-28">
      <div className="h-20 bg-gradient-to-r from-brand-600 to-teal-500" />
      <div className="-mt-10 px-5 pb-5 text-center">
        <span className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-teal-600 text-2xl font-bold text-white ring-4 ring-white">
          {initials(user.full_name)}
        </span>
        <p className="mt-3 break-words text-lg font-extrabold text-ink">{user.full_name}</p>
        <p className="break-words text-sm text-ink-muted">{user.email}</p>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-ink/5 p-5 text-sm lg:grid-cols-1">
        {facts.map(([Icon, label, value]) => (
          <div key={label} className="lg:flex lg:items-center lg:justify-between lg:gap-3">
            <dt className="flex items-center gap-2 text-ink-muted"><Icon className="h-4 w-4 shrink-0 text-brand-600" />{label}</dt>
            <dd className="font-bold text-ink lg:text-right">{value}</dd>
          </div>
        ))}
      </dl>
    </GlassCard>
  )
}

const TABS = [
  { value: 'profile', label: 'Profile', icon: UserRound },
  { value: 'security', label: 'Security', icon: KeyRound },
]

export default function Profile() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'security' ? 'security' : 'profile'

  return (
    <>
      <PageHeader eyebrow={<span className="inline-flex items-center gap-1.5"><UserRound className="h-3.5 w-3.5" />Profile</span>} title="Your profile" subtitle="Your account details, travel preferences and password." />
      <div className="grid items-start gap-5 lg:grid-cols-[19rem_1fr]">
        <Summary />
        <div className="flex min-w-0 flex-col gap-5">
          <Tabs label="Profile sections" items={TABS} value={tab} onChange={(v) => setParams(v === 'profile' ? {} : { tab: v }, { replace: true })} />
          {tab === 'profile' ? <><AccountCard /><PreferencesCard /></> : <><PasswordCard /><CloseAccount /></>}
        </div>
      </div>
    </>
  )
}
