import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { api } from '../../lib/api'
import { formatTime } from '../../lib/travel'
import { Alert } from '../AuthLayout'
import EmailCode, { useEmailCode } from '../EmailCode'
import Button from '../ui/Button'
import GlassCard from '../ui/GlassCard'
import Popup from '../ui/Popup'

const WHAT_HAPPENS = [
  'You are logged out everywhere now.',
  'Your account is deleted for good after 10 days. That cannot be undone.',
  'Changed your mind before then? Log in and choose to keep your account.',
  'Bookings that a business accepted stay in place. Cancel them first if you do not need them.',
]

/** Folded away at the end of the security settings: a code from the email, then one last question. */
export default function DeleteAccount() {
  const { user, logout } = useAuth()
  const flow = useEmailCode(api.sendDeleteCode)
  const [token, setToken] = useState('') // they proved it is them, so the question can be asked
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run(action) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function verify(code) {
    const { delete_token } = await api.verifyDeleteCode(code)
    flow.reset()
    setToken(delete_token)
  }

  const begin = () => run(async () => {
    if (!(await flow.start(user.email))) await verify() // this server sends no codes
  })
  const remove = () => run(async () => {
    const { closes_at } = await api.deleteAccount(token)
    logout(`Your account will be deleted on ${formatTime(closes_at)}. Log in before then if you want to keep it.`)
  })
  const keep = () => { setToken(''); setError('') }

  return (
    <details className="group px-1">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-ink [&::-webkit-details-marker]:hidden">
        Delete my account<ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
      </summary>
      <GlassCard strong className="mt-3 p-5 sm:p-6">
        {flow.open ? (
          <div className="max-w-md"><EmailCode flow={flow} onVerify={verify} action="Continue" back="Go back" /></div>
        ) : (
          <>
            <p className="text-sm text-ink-soft">First we email you a code to check that it is you. Nothing is deleted until you confirm it after that.</p>
            <Button size="sm" variant="outline" className="mt-4 !text-rose-600" onClick={begin} disabled={busy}>{busy ? 'Please wait…' : 'Delete my account'}</Button>
          </>
        )}
        {error && !token && <div className="mt-4"><Alert>{error}</Alert></div>}
      </GlassCard>

      {token && (
        <Popup title="Delete your account?" onClose={keep}>
          <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-soft">
            {WHAT_HAPPENS.map((line) => <li key={line}>{line}</li>)}
          </ul>
          {error && <div className="mt-4"><Alert>{error}</Alert></div>}
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <Button size="sm" onClick={keep} disabled={busy} autoFocus>Keep my account</Button>
            <Button size="sm" onClick={remove} disabled={busy} className="!from-rose-600 !to-rose-500 !shadow-none">{busy ? 'Deleting…' : 'Delete my account'}</Button>
          </div>
        </Popup>
      )}
    </details>
  )
}
