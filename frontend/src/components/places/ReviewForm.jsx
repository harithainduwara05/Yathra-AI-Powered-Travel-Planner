import { useState } from 'react'
import { api } from '../../lib/api'
import { Alert } from '../AuthLayout'
import Button from '../ui/Button'
import { Textarea } from '../ui/Field'
import { StarInput } from './Stars'

/** Rate a past booking. Saving again changes the earlier rating. */
export default function ReviewForm({ bookingId, review, onSaved }) {
  const [rating, setRating] = useState(review?.rating ?? 0)
  const [comment, setComment] = useState(review?.comment ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const out = await api.reviewBooking(bookingId, { rating, comment })
      setSaved(true)
      onSaved?.(out)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <StarInput value={rating} onChange={(v) => { setRating(v); setSaved(false) }} disabled={busy} />
      <Textarea
        label="What should other travellers know? (optional)" maxLength={1000} value={comment}
        onChange={(e) => { setComment(e.target.value); setSaved(false) }} placeholder="The room, the food, the welcome…"
      />
      {error && <Alert>{error}</Alert>}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={busy || !rating}>{busy ? 'Saving…' : review ? 'Update review' : 'Post review'}</Button>
        {saved && <span role="status" className="text-sm font-semibold text-brand-700">Thank you. Your review is live.</span>}
      </div>
    </form>
  )
}
