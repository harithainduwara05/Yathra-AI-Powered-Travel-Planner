import { useState } from 'react'
import { ArrowRight, Lock, Mail } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import AuthLayout, { Alert, SocialAuth } from '../components/AuthLayout'
import Button from '../components/ui/Button'
import Input, { Checkbox } from '../components/ui/Input'
import { useAuth } from '../context/AuthContext'
import { useLoginIntro } from '../context/loginIntro'

export default function Login({ portal = 'traveller' }) {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const isPartnerPortal = portal === 'partner'
  const [form, setForm] = useState({ email: '', password: '', remember: true })
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  const [exiting, setExiting] = useState(false)
  const playIntro = useLoginIntro()

  const notice = location.state?.roleMismatch
    ? isPartnerPortal
      ? 'Sign in with a partner account to access the Partner Dashboard.'
      : 'Sign in with a traveller account to access your Traveller Dashboard.'
    : location.state?.expired ? 'Your session has expired. Log in again to continue where you were.' : ''

  const onChange = (e) => {
    const { name, value, type, checked } = e.target
    setForm((f) => ({ ...f, [name]: type === 'checkbox' ? checked : value }))
  }

  async function onSubmit(e) {
    e.preventDefault()
    setError('')
    setInfo('')
    setBusy(true)
    try {
      await login(form.email, form.password, form.remember, portal)
    } catch (err) {
      setError(err.message)
      setBusy(false)
      return
    }
    // Logged in: the logo drops, the form breaks apart, then the dashboard loads (LoginIntroContext)
    const logo = document.querySelector('.auth-card [data-logo-mark]')?.getBoundingClientRect()
    setExiting(true)
    await playIntro(logo)
    const from = location.state?.from?.pathname
    const target = isPartnerPortal
      ? (from?.startsWith('/partners') ? from : '/partners/dashboard')
      : (from && !from.startsWith('/partners') ? from : '/dashboard')
    navigate(target, { replace: true })
  }

  const layoutProps = isPartnerPortal
    ? {
        className: 'partner-ui',
        image: '/images/partner-hero.jpg',
        imageAlt: 'Hotel pool beside the beach in Sri Lanka',
        imagePosition: 'center',
        caption: 'Grow with YATHRA…',
        place: 'YATHRA Partners · Sri Lanka',
        title: 'Partner Sign In',
        subtitle: 'Manage your listings, prices and booking requests.',
        backTo: '/partners',
        backLabel: 'Back to Partners',
        mobileBackLabel: 'Partners',
        logoProps: { to: '/partners', tagline: 'Partners' },
        footer: <>New to YATHRA Partners? <Link to="/partners/join" className="font-bold text-brand-700 hover:underline">Join free</Link></>,
      }
    : {
        image: '/images/login-ella-train.jpg',
        imageAlt: 'Blue train crossing the Nine Arch Bridge in Demodara, Ella',
        imagePosition: '45% center',
        caption: 'Adventure awaits…',
        place: 'Nine Arch Bridge · Ella',
        title: 'Welcome Back!',
        subtitle: 'Your next adventure is just one step away.',
        footer: <>Don’t have an account? <Link to="/signup" className="font-bold text-brand-700 hover:underline">Sign up</Link></>,
      }

  return (
    <AuthLayout {...layoutProps} exiting={exiting}>
      <form onSubmit={onSubmit} className="flex flex-col gap-[var(--gap)]">
        {!error && notice && <Alert tone="info">{notice}</Alert>}
        <Alert>{error}</Alert>
        <Input label="Email address" icon={Mail} type="email" name="email" autoComplete="email" placeholder="you@example.com" required value={form.email} onChange={onChange} />
        <Input label="Password" icon={Lock} type="password" name="password" autoComplete="current-password" placeholder="Enter your password" required value={form.password} onChange={onChange} />

        <div className="flex items-center justify-between">
          <Checkbox name="remember" checked={form.remember} onChange={onChange}>Remember me</Checkbox>
          <button
            type="button"
            onClick={() => setInfo('Password reset isn’t available yet. Please contact support if you can’t log in.')}
            className="text-sm font-semibold text-brand-700 hover:underline"
          >
            Forgot password?
          </button>
        </div>
        {info && <Alert tone="info">{info}</Alert>}

        <Button type="submit" disabled={busy} className="mt-[var(--label-gap)] !h-[var(--field-h)] w-full">
          {busy ? 'Logging in…' : <>Login <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></>}
        </Button>
      </form>
      <SocialAuth label="Continue with Google" />
    </AuthLayout>
  )
}
