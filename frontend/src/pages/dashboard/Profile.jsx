import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, KeyRound, Lock, Mail, Save, SlidersHorizontal, User, UserRound, Users } from 'lucide-react'
import { Alert } from '../../components/AuthLayout'
import Button from '../../components/ui/Button'
import { ChipGroup, Select } from '../../components/ui/Field'
import GlassCard from '../../components/ui/GlassCard'
import { PasswordRules } from '../../components/ui/AuthBits'
import Input from '../../components/ui/Input'
import { PageHeader } from '../../components/ui/States'
import { useAuth } from '../../context/AuthContext'
import { useProfile } from '../../context/ProfileContext'
import { api } from '../../lib/api'
import { nameProblem } from '../../lib/name'
import { passwordProblem } from '../../lib/password'
import { initials, INTERESTS, LANGUAGES, TRAVEL_STYLES } from '../../lib/travel'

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
      <div className="flex items-center gap-4">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-teal-600 text-xl font-bold text-white">
          {initials(user.full_name)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-lg font-extrabold text-ink">{user.full_name}</p>
          <p className="text-sm text-ink-muted">
            Member since {new Date(user.created_at).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
          </p>
        </div>
      </div>
      <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
        <Input label="Full name" icon={User} value={name} maxLength={120} required onChange={(e) => { setName(e.target.value); reset() }} error={name !== user.full_name ? nameProblem(name) : ''} />
        <Input label="Email address" icon={Mail} value={user.email} disabled readOnly />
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
        <Input label="New password" icon={Lock} type="password" name="new_password" autoComplete="new-password" maxLength={72} placeholder="Min. 8 characters" required value={form.new_password} onChange={onChange} error={weak} />
        <PasswordRules value={form.new_password} />
        <Input label="Confirm new password" icon={Lock} type="password" name="confirm" autoComplete="new-password" required value={form.confirm} onChange={onChange} error={mismatch} />
        {state.error && <Alert>{state.error}</Alert>}
        <p className="text-xs text-ink-muted">This logs you out on every other device and browser. Joined with Google or forgot it? <Link to="/forgot-password" state={{ email: user.email }} className="font-semibold text-brand-700 hover:underline">Set a password by email</Link>.</p>
        <div className="flex items-center gap-4">
          <Button type="submit" size="sm" disabled={state.busy}>{state.busy ? 'Updating…' : 'Update password'}</Button>
          <Saved show={state.saved} />
        </div>
      </form>
    </GlassCard>
  )
}

export default function Profile() {
  return (
    <>
      <PageHeader eyebrow={<span className="inline-flex items-center gap-1.5"><UserRound className="h-3.5 w-3.5" />Profile</span>} title="Your profile" subtitle="Your account details and travel preferences." />
      <div className="grid gap-5 xl:grid-cols-[22rem_1fr]">
        <div className="flex flex-col gap-5">
          <AccountCard />
          <PasswordCard />
        </div>
        <PreferencesCard />
      </div>
    </>
  )
}
