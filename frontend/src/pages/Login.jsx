import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, Lock, Mail } from 'lucide-react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import AuthLayout, { Alert, SocialAuth } from '../components/AuthLayout'
import KeepAccount from '../components/KeepAccount'
import Button from '../components/ui/Button'
import Input from '../components/ui/Input'
import { useAuth } from '../context/AuthContext'
import { api, keepCookie } from '../lib/api'
import { useLoginIntro } from '../context/loginIntro'

// ?google=… from backend/app/routers/google_auth.py
const GOOGLE_PROBLEMS = {
  cancelled: 'Google login was cancelled. You can try again or use your password.',
  expired: 'That took too long. Please try Google again.',
  closed: 'Your account has been deleted.',
  failed: 'Google login did not work. Please try again or use your password.',
  off: 'Google login is not available right now. Please use your email and password.',
}

export default function Login({ portal = 'traveller' }) {
  const { login, user, loading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const isPartnerPortal = portal === 'partner'
  const [form, setForm] = useState({ email: location.state?.email ?? '', password: '' })
  const [params] = useSearchParams()
  const google = params.get('google')
  const [error, setError] = useState(google === 'other-role'
    ? isPartnerPortal
      ? 'This Google account belongs to a traveller account. Use another Google account, or log in on the traveller page.'
      : 'This Google account belongs to a partner account. Use another Google account, or log in on the partner page.'
    : GOOGLE_PROBLEMS[google] ?? '')
  const [busy, setBusy] = useState(false)
  const [offer, setOffer] = useState(null) // the account waits to be deleted and can still be kept
  const [exiting, setExiting] = useState(false)
  const playIntro = useLoginIntro()

  const notice = google === 'secured'
    ? 'We found your account. Its old password was set before we checked emails, so we removed it to keep you safe. Continue with Google once more to log in.'
    : location.state?.passwordReset
    ? 'Your password was changed. Log in with the new one.'
    : location.state?.roleMismatch
    ? isPartnerPortal
      ? 'Sign in with a partner account to access the Partner Dashboard.'
      : 'Sign in with a traveller account to access your Traveller Dashboard.'
    : typeof location.state?.expired === 'string' ? `${location.state.expired}${location.state.expired.startsWith('You were logged out') ? ' If that was not you, change your password.' : ''}`
      : location.state?.expired ? 'Your session has expired. Log in again to continue where you were.' : ''

  const onChange = (e) => {
    const { name, value } = e.target
    setForm((f) => ({ ...f, [name]: value }))
  }

  // Logged in: the logo drops, the form breaks apart, then the page loads (LoginIntroContext)
  const enter = useCallback(async (target, greeting) => {
    const logo = document.querySelector('.auth-card [data-logo-mark]')?.getBoundingClientRect()
    setExiting(true)
    await playIntro(logo, greeting)
    navigate(target, { replace: true })
  }, [playIntro, navigate])

  // Back from Google with a login cookie: AuthContext loads the user, then the same animation plays
  const fromGoogle = google === 'ok'
  const googleLost = fromGoogle && !loading && !user
  const waiting = busy || (fromGoogle && !googleLost)
  const entered = useRef(false)
  const home = isPartnerPortal ? '/partners/dashboard' : '/dashboard'
  const wanted = params.get('page') ?? ''
  const googleTarget = wanted === home || wanted.startsWith(`${home}/`) ? wanted : home
  const greeting = params.get('new') ? 'Welcome' : undefined
  useEffect(() => {
    if (!fromGoogle || !user || entered.current) return
    // Let the card finish appearing first, so the animation starts exactly on the logo
    const timer = setTimeout(() => { entered.current = true; enter(googleTarget, greeting) }, 600)
    return () => clearTimeout(timer)
  }, [fromGoogle, user, enter, googleTarget, greeting])

  // Back from Google, but the account waits to be deleted
  const askedByGoogle = google === 'keep'
  useEffect(() => {
    if (!askedByGoogle) return
    const token = keepCookie.get()
    const load = token ? api.keepOffer(token) : Promise.reject(new Error(GOOGLE_PROBLEMS.expired))
    load.then(setOffer).catch((err) => setError(err.message))
  }, [askedByGoogle])

  function leaveOffer() {
    keepCookie.clear()
    setOffer(null)
    setForm((f) => ({ ...f, password: '' }))
  }

  async function onSubmit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await login(form.email, form.password, portal)
    } catch (err) {
      if (err.data?.keep_token) setOffer(err.data)
      else setError(err.message)
      setBusy(false)
      return
    }
    const from = location.state?.from?.pathname
    const target = isPartnerPortal
      ? (from?.startsWith('/partners') ? from : '/partners/dashboard')
      : (from && !from.startsWith('/partners') ? from : '/dashboard')
    enter(target)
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

  if (offer) {
    return (
      <AuthLayout {...layoutProps} title="Your account will be deleted" subtitle="You can still change your mind." footer={null} exiting={exiting}>
        <KeepAccount offer={offer} onKept={() => { keepCookie.clear(); enter(home) }} onLeave={leaveOffer} />
      </AuthLayout>
    )
  }

  return (
    <AuthLayout {...layoutProps} exiting={exiting}>
      <form onSubmit={onSubmit} className="flex flex-col gap-[var(--gap)]">
        {!error && notice && <Alert tone="info">{notice}</Alert>}
        <Alert>{error || (googleLost && GOOGLE_PROBLEMS.failed)}</Alert>
        <Input label="Email address" icon={Mail} type="email" name="email" autoComplete="email" placeholder="you@example.com" required value={form.email} onChange={onChange} />
        <Input label="Password" icon={Lock} type="password" name="password" autoComplete="current-password" placeholder="Enter your password" required value={form.password} onChange={onChange} />

        <div className="flex justify-end">
          <Link
            to={isPartnerPortal ? '/partners/forgot-password' : '/forgot-password'}
            state={{ email: form.email }}
            className="text-sm font-semibold text-brand-700 hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        <Button type="submit" disabled={waiting} className="mt-[var(--label-gap)] !h-[var(--field-h)] w-full">
          {waiting ? 'Logging in…' : <>Login <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></>}
        </Button>
      </form>
      <SocialAuth label="Continue with Google" role={portal} page={location.state?.from?.pathname} />
    </AuthLayout>
  )
}
