import { useState } from 'react'
import { CalendarDays, Check, Hourglass, MessageCircle, Phone, Users, Wallet, X } from 'lucide-react'
import { usePartner } from '../../context/PartnerContext'
import { BOOKING_STATUS, isCancelling } from '../../lib/partners'
import { formatLKR, formatRange, formatTime, initials } from '../../lib/travel'
import { Alert } from '../AuthLayout'
import Button from '../ui/Button'
import { Textarea } from '../ui/Field'
import GlassCard from '../ui/GlassCard'

/** wa.me needs the full number without +, spaces or the leading 0 of a local number. */
const whatsappUrl = (phone) => `https://wa.me/${phone.replace(/\D/g, '').replace(/^0(?=\d{9}$)/, '94')}`

// The traveller gets the reason by email and on their bookings page
const REASONS = ['We are full on those dates', 'We are closed on those dates', 'Your group is too big for us']

export default function BookingCard({ booking: b }) {
  const { reply, answerCancellation } = usePartner()
  const [answer, setAnswer] = useState(null) // while writing the reply: 'accepted' | 'declined', or 'cancel' | 'keep' for a cancellation
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const status = BOOKING_STATUS[b.status]
  const cancelling = isCancelling(b)
  const needsReason = answer === 'declined' || answer === 'keep'

  async function send() {
    setBusy(true)
    setError('')
    try {
      if (cancelling) await answerCancellation(b.id, { approve: answer === 'cancel', reply: text })
      else await reply(b.id, { status: answer, reply: text })
      setAnswer(null)
      setText('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassCard as="li" strong className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-teal-600 text-sm font-bold text-white">{initials(b.traveller_name)}</span>
          <div className="min-w-0">
            <p className="truncate font-bold text-ink">{b.traveller_name}</p>
            <p className="truncate text-sm text-ink-soft">{b.units > 1 && b.unit !== 'person' ? `${b.units} × ` : ''}{b.service_name}</p>
          </div>
        </div>
        <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${cancelling ? 'bg-amber-50 text-amber-700 border-amber-200' : status.cls}`}>{cancelling ? 'Wants to cancel' : status.label}</span>
      </div>

      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-sm font-semibold text-ink-soft">
        <span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-brand-600" />{formatRange(b.start_date, b.end_date)}</span>
        <span className="flex items-center gap-1.5"><Users className="h-4 w-4 text-brand-600" />{b.guests} guest{b.guests > 1 ? 's' : ''}</span>
        <span className="flex items-center gap-1.5 text-ink"><Wallet className="h-4 w-4 text-brand-600" />{formatLKR(b.total_lkr)}</span>
      </div>
      {b.message && <p className="mt-3 whitespace-pre-line rounded-2xl bg-white/60 px-4 py-3 text-sm text-ink-soft">{b.message}</p>}
      {b.reply && <p className="mt-2 whitespace-pre-line rounded-2xl bg-brand-50/80 px-4 py-3 text-sm text-brand-800"><b>You:</b> {b.reply}</p>}

      {b.reply_by && <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-amber-700"><Hourglass className="h-4 w-4" />Answer by {formatTime(b.reply_by)}, or it is cancelled by itself</p>}
      {cancelling && (
        <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-900">
          <p className="font-bold">{b.traveller_name} asks to cancel this booking.</p>
          {b.cancellation.reason && <p className="mt-1 whitespace-pre-line break-words">{b.cancellation.reason}</p>}
          <p className="mt-1">It stays in place until you agree.</p>
        </div>
      )}

      {answer && (
        <div className="mt-4">
          {answer === 'declined' && (
            <div className="mb-3 flex flex-wrap gap-2">
              {REASONS.map((r) => (
                <button key={r} type="button" aria-pressed={text === r} onClick={() => setText(r)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold ring-1 transition ${text === r ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white/80 text-ink-soft ring-ink/10 hover:text-ink'}`}>
                  {r}
                </button>
              ))}
            </div>
          )}
          <Textarea
            label={needsReason ? 'Reason (the traveller will see it)' : answer === 'cancel' ? 'Message to the traveller (optional)' : 'Message with your confirmation (optional)'} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)}
            placeholder={{ accepted: 'How to find you, how to pay, what to bring…', declined: 'Choose one above or write your own' }[answer] ?? ''}
          />
        </div>
      )}
      {error && <div className="mt-3"><Alert>{error}</Alert></div>}

      <div className="mt-4 flex flex-wrap gap-2">
        {b.status === 'pending' && !answer && (
          <>
            <Button size="sm" onClick={() => setAnswer('accepted')}><Check className="h-4 w-4" />Accept</Button>
            <Button size="sm" variant="outline" onClick={() => setAnswer('declined')}><X className="h-4 w-4" />Decline</Button>
          </>
        )}
        {cancelling && !answer && (
          <>
            <Button size="sm" onClick={() => setAnswer('cancel')}><Check className="h-4 w-4" />Agree to cancel</Button>
            <Button size="sm" variant="outline" onClick={() => setAnswer('keep')}><X className="h-4 w-4" />Do not agree</Button>
          </>
        )}
        {answer && (
          <>
            <Button size="sm" onClick={send} disabled={busy || (needsReason && !text.trim())}>{busy ? 'Sending…' : { accepted: 'Confirm booking', declined: 'Send decline', cancel: 'Agree and cancel it', keep: 'Keep the booking' }[answer]}</Button>
            <Button size="sm" variant="glass" onClick={() => { setAnswer(null); setText(''); setError('') }} disabled={busy}>Back</Button>
          </>
        )}
        {!answer && (
          <>
            <Button size="sm" variant="glass" href={`tel:${b.phone.replace(/[^\d+]/g, '')}`}><Phone className="h-4 w-4 text-brand-600" />Call</Button>
            <Button size="sm" variant="glass" href={whatsappUrl(b.phone)} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4 text-brand-600" />WhatsApp</Button>
          </>
        )}
      </div>
    </GlassCard>
  )
}
