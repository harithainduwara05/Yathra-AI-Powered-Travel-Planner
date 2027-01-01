import { useState } from 'react'
import { ChevronDown, ShieldCheck } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useProfile } from '../../context/ProfileContext'
import { api } from '../../lib/api'
import { formatTime } from '../../lib/travel'
import { Alert } from '../AuthLayout'
import EmailCode, { useEmailCode } from '../EmailCode'
import Button from '../ui/Button'
import GlassCard from '../ui/GlassCard'

const WHAT_HAPPENS = [
  'For 10 days nothing changes. You can log in and keep your account with a code from your email.',
  'After 10 days it closes by itself. Nobody can log in to it, and that cannot be undone.',
  'Bookings that a business accepted stay in place. Cancel them first if you do not need them.',
]

/** Closing the account, folded away at the end of the security settings; or keeping it while it is being closed. */
export default function CloseAccount() {
  const { user } = useAuth()
  const { closesAt, setClosesAt } = useProfile()
  const flow = useEmailCode(api.sendCloseCode)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function finish(code) {
    const { closes_at } = await (closesAt ? api.keepAccount(code) : api.closeAccount(code))
    flow.reset()
    setClosesAt(closes_at)
  }

  async function begin() {
    setBusy(true)
    setError('')
    try {
      if (!(await flow.start(user.email))) await finish() // this server sends no codes
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const verify = flow.open && (
    <div className="mt-4 max-w-md">
      <EmailCode flow={flow} onVerify={finish} action={closesAt ? 'Keep my account' : 'Close my account'} back="Go back" />
    </div>
  )

  if (closesAt) {
    return (
      <GlassCard strong className="border-amber-200 p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><ShieldCheck className="h-4 w-4 text-brand-600" />Your account is being closed</h2>
        <p className="mt-2 text-sm text-ink-soft">It closes on <b className="text-ink">{formatTime(closesAt)}</b>. Until then you can keep it: we email you a code to check that it is you.</p>
        {verify || <Button size="sm" className="mt-4" onClick={begin} disabled={busy}>{busy ? 'Please wait…' : 'Keep my account'}</Button>}
        {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      </GlassCard>
    )
  }

  return (
    <details className="group px-1">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-ink [&::-webkit-details-marker]:hidden">
        Close my account<ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
      </summary>
      <GlassCard strong className="mt-3 p-5 sm:p-6">
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-soft">
          {WHAT_HAPPENS.map((line) => <li key={line}>{line}</li>)}
        </ul>
        {verify || <Button size="sm" variant="outline" className="mt-4 !text-rose-600" onClick={begin} disabled={busy}>{busy ? 'Please wait…' : 'Email me a code to close it'}</Button>}
        {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      </GlassCard>
    </details>
  )
}
