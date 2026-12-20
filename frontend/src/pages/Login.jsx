import { useState } from 'react'
import { ArrowRight, Lock, Mail } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import AuthLayout, { Alert, SocialAuth } from '../components/AuthLayout'
import Button from '../components/ui/Button'
import Input, { Checkbox } from '../components/ui/Input'
import { useAuth } from '../context/AuthContext'
import { useLoginIntro } from '../context/loginIntro'

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [form, setForm] = useState({ email: '', password: '', remember: true })
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  const [exiting, setExiting] = useState(false)
  const playIntro = useLoginIntro()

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
      await login(form.email, form.password, form.remember)
    } catch (err) {
      setError(err.message)
      setBusy(false)
      return
    }
    // Logged in: the logo drops, the form breaks apart, then the overview loads (LoginIntroContext)
    const logo = document.querySelector('.auth-card [data-logo-mark]')?.getBoundingClientRect()
    setExiting(true)
    await playIntro(logo)
    navigate(location.state?.from?.pathname ?? '/dashboard', { replace: true })
  }

  return (
    <AuthLayout
      image="/images/login-ella-train.jpg"
      imageAlt="Blue train crossing the Nine Arch Bridge in Demodara, Ella"
      imagePosition="45% center"
      caption="Adventure awaits…"
      place="Nine Arch Bridge · Ella"
      title="Welcome Back!"
      subtitle="Your next adventure is just one step away."
      exiting={exiting}
      footer={<>Don’t have an account? <Link to="/signup" className="font-bold text-brand-700 hover:underline">Sign up</Link></>}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-[var(--gap)]">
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
