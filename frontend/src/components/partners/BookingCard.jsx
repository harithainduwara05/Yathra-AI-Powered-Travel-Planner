import { useState } from 'react'
import { CalendarDays, Check, MessageCircle, Phone, Users, Wallet, X } from 'lucide-react'
import { usePartner } from '../../context/PartnerContext'
import { BOOKING_STATUS } from '../../lib/partners'
import { formatLKR, formatRange, initials } from '../../lib/travel'
import { Alert } from '../AuthLayout'
import Button from '../ui/Button'
import { Textarea } from '../ui/Field'
import GlassCard from '../ui/GlassCard'

/** wa.me needs the full number without +, spaces or the leading 0 of a local number. */
const whatsappUrl = (phone) => `https://wa.me/${phone.replace(/\D/g, '').replace(/^0(?=\d{9}$)/, '94')}`

// The traveller gets the reason by email and on their bookings page
const REASONS = ['We are full on those dates', 'We are closed on those dates', 'Your group is too big for us']

export default function BookingCard({ booking: b }) {
  const { reply } = usePartner()
  const [answer, setAnswer] = useState(null) // 'accepted' | 'declined' while writing the reply
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const status = BOOKING_STATUS[b.status]

  async function send() {
    setBusy(true)
    setError('')
    try {
      await reply(b.id, { status: answer, reply: text })
      setAnswer(null)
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
        <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${status.cls}`}>{status.label}</span>
      </div>

      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-sm font-semibold text-ink-soft">
        <span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-brand-600" />{formatRange(b.start_date, b.end_date)}</span>
        <span className="flex items-center gap-1.5"><Users className="h-4 w-4 text-brand-600" />{b.guests} guest{b.guests > 1 ? 's' : ''}</span>
        <span className="flex items-center gap-1.5 text-ink"><Wallet className="h-4 w-4 text-brand-600" />{formatLKR(b.total_lkr)}</span>
      </div>
      {b.message && <p className="mt-3 whitespace-pre-line rounded-2xl bg-white/60 px-4 py-3 text-sm text-ink-soft">{b.message}</p>}
      {b.reply && <p className="mt-2 whitespace-pre-line rounded-2xl bg-brand-50/80 px-4 py-3 text-sm text-brand-800"><b>You:</b> {b.reply}</p>}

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
            label={answer === 'accepted' ? 'Message with your confirmation (optional)' : 'Reason (the traveller will see it)'} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)}
            placeholder={answer === 'accepted' ? 'How to find you, how to pay, what to bring…' : 'Choose one above or write your own'}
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
        {answer && (
          <>
            <Button size="sm" onClick={send} disabled={busy || (answer === 'declined' && !text.trim())}>{busy ? 'Sending…' : answer === 'accepted' ? 'Confirm booking' : 'Send decline'}</Button>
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
