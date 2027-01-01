import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react'
import { api } from '../lib/api'
import { Alert } from './AuthLayout'
import Button from './ui/Button'
import Input from './ui/Input'

/** State of the "enter the code we emailed you" step. Kept by the page, so going back and forth sends no extra email. */
// eslint-disable-next-line react-refresh/only-export-components
export function useEmailCode(sendCode = api.sendEmailCode) {
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState(null) // { email, resendAt, minutes }

  /** Sends a code. Returns false when the server does not ask for one. */
  async function send(email) {
    const { required, resend_seconds, expires_minutes } = await sendCode(email)
    if (required) setSent({ email, resendAt: Date.now() + resend_seconds * 1000, minutes: expires_minutes })
    return required
  }
  /** Opens the step, sending a code unless this address just got one. */
  async function start(email) {
    const justSent = sent?.email === email && Date.now() < sent.resendAt
    const required = justSent || (await send(email))
    setOpen(required)
    return required
  }
  return { open, sent, send, start, close: () => setOpen(false), reset: () => { setOpen(false); setSent(null) } }
}

/** `onVerify(code)` does what the code is for; what it throws is shown here. */
export default function EmailCode({ flow, onVerify, action = 'Verify and create account', back = 'Change details' }) {
  const { email, resendAt, minutes } = flow.sent
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000))

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  async function run(action) {
    setError('')
    setNotice('')
    setBusy(true)
    try {
      await action()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  function submit(e) {
    e.preventDefault()
    if (code.length !== 6) return setError('Enter the 6 digits from the email.')
    run(() => onVerify(code))
  }

  const resend = () => run(async () => {
    await flow.send(email)
    setCode('')
    setNow(Date.now())
    setNotice('We sent a new code. The old one no longer works.')
  })

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-sm text-ink-soft">
        We sent a 6-digit code to <strong className="break-all text-ink">{email}</strong>. It works for {minutes} minutes.
        If you cannot see it, look in your spam folder.
      </p>
      <Alert>{error}</Alert>
      <Alert tone="info">{notice}</Alert>
      <Input
        label="Verification code" icon={ShieldCheck} name="code" inputMode="numeric" autoComplete="one-time-code" autoFocus required
        placeholder="000000" value={code}
        onChange={(e) => { setError(''); setCode(e.target.value.replace(/\D/g, '').slice(0, 6)) }}
      />
      <Button type="submit" disabled={busy} className="w-full">
        {busy ? 'Please wait…' : <>{action} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></>}
      </Button>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
        <button type="button" onClick={flow.close} disabled={busy} className="inline-flex items-center gap-1.5 text-ink-soft hover:text-brand-700">
          <ArrowLeft className="h-4 w-4" />{back}
        </button>
        <button type="button" onClick={resend} disabled={busy || wait > 0} className="text-brand-700 hover:underline disabled:text-ink-muted disabled:no-underline">
          {wait > 0 ? `Send again in ${wait}s` : 'Send a new code'}
        </button>
      </div>
    </form>
  )
}
