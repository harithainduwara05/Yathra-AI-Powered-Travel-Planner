// Labels for places near a trip's stops: YATHRA partners and Google Maps places.
// Groups match backend/app/planner/places.py; categories come from lib/partners.js.
import { BedDouble, Compass, Utensils } from 'lucide-react'
import { categoryOf, unitShort } from './partners'
import { addDays, formatDate, formatLKR } from './travel'

export const GROUPS = [
  { value: 'stay', label: 'Stay', icon: BedDouble, empty: 'places to stay' },
  { value: 'food', label: 'Eat', icon: Utensils, empty: 'places to eat' },
  { value: 'experience', label: 'Do', icon: Compass, empty: 'tours and activities' },
]
export const groupOf = (value) => GROUPS.find((g) => g.value === value) ?? GROUPS[0]

/** "Accommodation" for a partner, Google's own type ("Hotel") for a Google place. */
export const placeKind = (place) => (place.verified ? categoryOf(place.category)?.label : place.category) ?? groupOf(place.group).label

export const priceFrom = (p) => (p ? `From ${formatLKR(p.lkr)} ${unitShort(p.unit)}` : '')

// Google's price level, 1 (inexpensive) to 4 (very expensive)
const PRICE_LEVELS = ['', 'Low prices', 'Moderate prices', 'Expensive', 'Very expensive']
export const priceLevel = (n) => PRICE_LEVELS[n] ?? ''

export const reviewCount = (n) => `${n.toLocaleString('en-US')} review${n === 1 ? '' : 's'}`

/** Dates a stop is visited, e.g. "12 – 14 Jan · 2 nights". */
export function stopWhen(dates) {
  if (!dates) return ''
  const days = dates.from === dates.to ? formatDate(dates.from) : `${formatDate(dates.from, { day: 'numeric' })} – ${formatDate(dates.to)}`
  return dates.nights ? `${days} · ${dates.nights} night${dates.nights > 1 ? 's' : ''}` : days
}

/** Dates and group size the place details should price, from when the trip is at this stop. */
export function stopContext(trip, stop, group) {
  const from = stop?.dates?.from ?? trip.start_date
  const nights = stop?.dates?.nights || 1
  return {
    tripId: trip.id, guests: trip.travelers, stopName: stop?.name,
    start: from, end: group === 'stay' ? addDays(from, nights) : from,
  }
}

/** Booking request status, as the traveller sees it (the partner wording is in lib/partners.js). */
export const MY_BOOKING_STATUS = {
  pending: { label: 'Waiting for confirmation', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  accepted: { label: 'Booking confirmed', cls: 'bg-brand-50 text-brand-700 ring-brand-200' },
  declined: { label: 'Not accepted', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
  expired: { label: 'Cancelled: no reply', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
  cancelled: { label: 'Cancelled', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
}

/** wa.me needs the full number without +, spaces or the leading 0 of a local number. */
export const whatsappUrl = (phone) => `https://wa.me/${phone.replace(/\D/g, '').replace(/^0(?=\d{9}$)/, '94')}`
