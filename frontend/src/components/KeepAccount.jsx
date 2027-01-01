import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { formatTime } from '../lib/travel'
import { Alert } from './AuthLayout'
import EmailCode, { useEmailCode } from './EmailCode'
import Button from './ui/Button'

/** On the login page, for an account that waits to be deleted. `offer` is {keep_token, email, closes_at}. */
export default function KeepAccount({ offer, onKept, onLeave }) {
  const { keepAccount } = useAuth()
  const flow = useEmailCode(() => api.sendKeepCode(offer.keep_token))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function keep(code) {
    await keepAccount(offer.keep_token, code)
    onKept()
  }

  async function begin() {
    setBusy(true)
    setError('')
    try {
      if (!(await flow.start(offer.email))) await keep() // this server sends no codes
    } catch (err) {
      setError(err.message)
      setBusy(false)
      return
    }
    setBusy(false)
  }

  if (flow.open) return <EmailCode flow={flow} onVerify={keep} action="Keep my account" back="Go back" />

  return (
    <div className="flex flex-col gap-4">
      <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-sm text-amber-900">
        <p>You asked to delete <b className="break-all">{offer.email}</b>.</p>
        <p className="mt-1">It will be deleted on <b>{formatTime(offer.closes_at)}</b>. After that you cannot get it back.</p>
      </div>
      <p className="font-bold text-ink">Do you want to keep your account?</p>
      <p className="-mt-3 text-sm text-ink-soft">We email you a code to check that it is you. Then everything is as it was.</p>
      <Alert>{error}</Alert>
      <Button onClick={begin} disabled={busy} className="w-full">{busy ? 'Please wait…' : 'Yes, keep my account'}</Button>
      <Button variant="glass" onClick={onLeave} disabled={busy} className="w-full">No, let it be deleted</Button>
    </div>
  )
}
