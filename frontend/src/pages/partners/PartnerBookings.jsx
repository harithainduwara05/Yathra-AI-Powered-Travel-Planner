import { useState } from 'react'
import { Inbox } from 'lucide-react'
import BookingCard from '../../components/partners/BookingCard'
import { ChipGroup } from '../../components/ui/Field'
import GlassCard from '../../components/ui/GlassCard'
import { ErrorState, PageHeader, Spinner } from '../../components/ui/States'
import { usePartner } from '../../context/PartnerContext'
import { needsAnswer } from '../../lib/partners'
import { todayISO } from '../../lib/travel'

export default function PartnerBookings() {
  const { bookings, bookingsError } = usePartner()
  const [tab, setTab] = useState('pending')
  if (bookingsError) return <ErrorState message={bookingsError} />
  if (!bookings) return <Spinner full />

  const today = todayISO()
  const groups = {
    pending: bookings.filter(needsAnswer),
    upcoming: bookings.filter((b) => b.status === 'accepted' && !needsAnswer(b) && b.end_date >= today).sort((a, b) => a.start_date.localeCompare(b.start_date)),
    history: bookings.filter((b) => ['declined', 'cancelled', 'expired'].includes(b.status) || (b.status === 'accepted' && !needsAnswer(b) && b.end_date < today)),
  }
  const tabs = [['pending', 'To answer'], ['upcoming', 'Upcoming'], ['history', 'History']]
    .map(([value, label]) => ({ value, label: `${label} (${groups[value].length})` }))
  const empty = {
    pending: 'No requests are waiting. New ones show up here by themselves.',
    upcoming: 'No accepted bookings ahead.',
    history: 'Past, declined, cancelled and unanswered bookings will be listed here.',
  }

  return (
    <>
      <PageHeader eyebrow="Bookings" title="Booking requests" subtitle="Accept a request to hold the place. Travellers pay you directly." />
      <ChipGroup className="booking-tabs" options={tabs} value={tab} onChange={setTab} />
      {groups[tab].length ? (
        <ul className="mt-5 grid items-start gap-4 lg:grid-cols-2">{groups[tab].map((b) => <BookingCard key={b.id} booking={b} />)}</ul>
      ) : (
        <GlassCard strong className="mt-5 flex flex-col items-center gap-3 p-10 text-center">
          <Inbox className="h-9 w-9 text-brand-600" />
          <p className="text-sm text-ink-soft">{empty[tab]}</p>
        </GlassCard>
      )}
    </>
  )
}
