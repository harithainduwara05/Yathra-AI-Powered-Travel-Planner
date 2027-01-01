import { useState } from 'react'
import { ArrowRight, Check, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import AuthLayout, { Alert } from '../components/AuthLayout'
import EmailCode, { useEmailCode } from '../components/EmailCode'
import { PasswordRules } from '../components/ui/AuthBits'
import Button from '../components/ui/Button'
import Input from '../components/ui/Input'
import { api } from '../lib/api'
import { passwordProblem } from '../lib/password'

const STEPS = [
  { label: 'Email', icon: Mail, title: 'Forgot your password?', subtitle: 'Enter the email of your account and we will send you a code.' },
  { label: 'Code', icon: ShieldCheck, title: 'Check your email', subtitle: 'Enter the code to show that this account is yours.' },
  { label: 'Password', icon: KeyRound, title: 'Choose a new password', subtitle: 'You will use it the next time you log in.' },
]

function Progress({ step }) {
  return (
    <ol className="mb-[var(--block-gap)] flex items-center gap-2">
      {STEPS.map(({ label, icon: Icon }, i) => (
        <li key={label} aria-current={i === step ? 'step' : undefined} className={`flex items-center gap-2 ${i ? 'flex-1' : ''}`}>
          {i > 0 && <span className={`h-0.5 flex-1 rounded-full transition-colors duration-500 ${i <= step ? 'bg-brand-500' : 'bg-ink/10'}`} />}
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full transition duration-500 ${
            i < step ? 'bg-brand-100 text-brand-700' : i === step ? 'bg-gradient-to-br from-brand-500 to-teal-600 text-white shadow-btn' : 'bg-white/70 text-ink-muted'}`}>
            {i < step ? <Check aria-hidden className="h-4 w-4" strokeWidth={3} /> : <Icon aria-hidden className="h-4 w-4" />}
          </span>
          <span className={`text-xs font-bold ${i === step ? 'text-ink' : 'sr-only'}`}>{label}</span>
        </li>
      ))}
    </ol>
  )
}

/** Forgot password in three steps: email, the code sent to it, new password. */
export default function ForgotPassword({ portal = 'traveller' }) {
  const isPartner = portal === 'partner'
  const navigate = useNavigate()
  const location = useLocation()
  const emailCode = useEmailCode(api.forgotPassword)
  const [email, setEmail] = useState(location.state?.email ?? '')
  const [resetToken, setResetToken] = useState('')
  const [form, setForm] = useState({ password: '', confirm: '' })
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const step = resetToken ? 2 : emailCode.open ? 1 : 0
  const loginPath = isPartner ? '/partners/login' : '/login'

  async function run(action) {
    setError('')
    setBusy(true)
    try {
      await action()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const sendCode = (e) => {
    e.preventDefault()
    run(() => emailCode.start(email))
  }
  const verify = async (code) => setResetToken((await api.verifyResetCode(email, code)).reset_token)

  const onChange = (e) => {
    const { name, value } = e.target
    setForm((f) => ({ ...f, [name]: value }))
    setErrors((er) => ({ ...er, [name]: undefined }))
  }
  const save = (e) => {
    e.preventDefault()
    const er = {}
    if (passwordProblem(form.password)) er.password = passwordProblem(form.password)
    if (form.confirm !== form.password) er.confirm = 'Passwords do not match.'
    setErrors(er)
    if (Object.keys(er).length) return
    run(async () => {
      const { role } = await api.resetPassword({ reset_token: resetToken, new_password: form.password })
      navigate(role === 'partner' ? '/partners/login' : '/login', { replace: true, state: { passwordReset: true, email } })
    })
  }

  const look = isPartner
    ? {
        className: 'partner-ui', image: '/images/partner-hero.jpg', imageAlt: 'Hotel pool beside the beach in Sri Lanka',
        caption: 'Back in a moment…', place: 'YATHRA Partners · Sri Lanka', backTo: '/partners', backLabel: 'Back to Partners',
        mobileBackLabel: 'Partners', logoProps: { to: '/partners', tagline: 'Partners' },
      }
    : {
        image: '/images/login-ella-train.jpg', imageAlt: 'Blue train crossing the Nine Arch Bridge in Demodara, Ella',
        imagePosition: '45% center', caption: 'Back on track…', place: 'Nine Arch Bridge · Ella',
      }

  return (
    <AuthLayout
      {...look}
      title={STEPS[step].title}
      subtitle={STEPS[step].subtitle}
      footer={<>Remember it after all? <Link to={loginPath} className="font-bold text-brand-700 hover:underline">Log in</Link></>}
    >
      <Progress step={step} />
      {step === 0 && (
        <form onSubmit={sendCode} className="flex flex-col gap-4">
          <Alert>{error}</Alert>
          <Input label="Email address" icon={Mail} type="email" name="email" autoComplete="email" placeholder="you@example.com" autoFocus required value={email} onChange={(e) => { setEmail(e.target.value); setError('') }} />
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? 'Sending the code…' : <>Send code <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></>}
          </Button>
        </form>
      )}
      {step === 1 && <EmailCode flow={emailCode} onVerify={verify} action="Verify code" back="Change email" />}
      {step === 2 && (
        <form onSubmit={save} className="flex flex-col gap-4">
          <Alert>{error}</Alert>
          <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
          <Input label="New password" icon={Lock} type="password" name="password" autoComplete="new-password" placeholder="Min. 8 characters" autoFocus required maxLength={72} value={form.password} onChange={onChange} error={errors.password} />
          <PasswordRules value={form.password} />
          <Input label="Confirm new password" icon={Lock} type="password" name="confirm" autoComplete="new-password" placeholder="Repeat it" required value={form.confirm} onChange={onChange} error={errors.confirm} />
          <p className="text-xs text-ink-muted">For your safety, this logs you out everywhere you are logged in now.</p>
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? 'Saving…' : <>Change password <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></>}
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}
