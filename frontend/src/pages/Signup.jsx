import { useState } from 'react'
import { ArrowRight, Lock, Mail, User } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import AuthLayout, { Alert, SocialAuth } from '../components/AuthLayout'
import EmailCode, { useEmailCode } from '../components/EmailCode'
import Button from '../components/ui/Button'
import { LegalLink, PasswordRules } from '../components/ui/AuthBits'
import Input, { Checkbox } from '../components/ui/Input'
import { useAuth } from '../context/AuthContext'
import { nameProblem } from '../lib/name'
import { passwordProblem } from '../lib/password'

export default function Signup() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ full_name: '', email: '', password: '', confirm: '', terms: false })
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const emailCode = useEmailCode()

  const onChange = (e) => {
    const { name, value, type, checked } = e.target
    setForm((f) => ({ ...f, [name]: type === 'checkbox' ? checked : value }))
    setErrors((er) => ({ ...er, [name]: undefined }))
  }

  function validate() {
    const er = {}
    if (nameProblem(form.full_name)) er.full_name = nameProblem(form.full_name)
    if (passwordProblem(form.password)) er.password = passwordProblem(form.password)
    if (form.confirm !== form.password) er.confirm = 'Passwords do not match.'
    if (!form.terms) er.terms = 'Please accept the terms to continue.'
    setErrors(er)
    return Object.keys(er).length === 0
  }

  async function createAccount(code) {
    await register(form.full_name, form.email, form.password, 'traveller', code)
    navigate('/onboarding', { replace: true })
  }

  async function onSubmit(e) {
    e.preventDefault()
    setError('')
    if (!validate()) return
    setBusy(true)
    try {
      if (!(await emailCode.start(form.email))) await createAccount()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout
      dense
      image="/images/signup-tea-hills.jpg"
      imageAlt="Rolling tea fields of the Labookellie estate near Nuwara Eliya"
      imagePosition="60% center"
      caption="Join our travel community"
      place="Tea country · Nuwara Eliya"
      title={emailCode.open ? 'Check your email' : 'Start Your Journey'}
      subtitle={emailCode.open ? 'One last step: confirm that this address is yours.' : 'Create your account and discover a smarter way to explore Sri Lanka.'}
      footer={<>Already have an account? <Link to="/login" className="font-bold text-brand-700 hover:underline">Log in</Link></>}
    >
      {emailCode.open ? <EmailCode flow={emailCode} onVerify={createAccount} /> : <>
      <form onSubmit={onSubmit} className="flex flex-col gap-[var(--gap)]">
        <Alert>{error}</Alert>
        <Input label="Full name" icon={User} name="full_name" autoComplete="name" placeholder="Your full name" required maxLength={120} value={form.full_name} onChange={onChange} error={errors.full_name} />
        <Input label="Email address" icon={Mail} type="email" name="email" autoComplete="email" placeholder="you@example.com" required value={form.email} onChange={onChange} />
        <div className="grid gap-[var(--gap)] sm:grid-cols-2">
          <Input label="Password" icon={Lock} type="password" name="password" autoComplete="new-password" placeholder="Min. 8 chars" required maxLength={72} value={form.password} onChange={onChange} error={errors.password} />
          <Input label="Confirm password" icon={Lock} type="password" name="confirm" autoComplete="new-password" placeholder="Repeat it" required value={form.confirm} onChange={onChange} error={errors.confirm} />
        </div>
        <PasswordRules value={form.password} />
        <div>
          <Checkbox name="terms" checked={form.terms} onChange={onChange}>
            I agree to the <LegalLink to="/terms">Terms of Service</LegalLink> and <LegalLink to="/privacy">Privacy Policy</LegalLink>.
          </Checkbox>
          {errors.terms && <p className="mt-1.5 text-xs font-medium text-rose-600">{errors.terms}</p>}
        </div>

        <Button type="submit" disabled={busy} className="mt-[var(--label-gap)] !h-[var(--field-h)] w-full">
          {busy ? 'Please wait…' : <>Create Account <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></>}
        </Button>
      </form>
      <SocialAuth label="Sign up with Google" />
      </>}
    </AuthLayout>
  )
}
