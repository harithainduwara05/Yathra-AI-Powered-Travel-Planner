// Labels and helpers of the partner site.
// Categories, units, features and languages must match backend/app/catalog.py.
import { todayISO } from './travel'
import { BedDouble, Camera, Car, Compass, Flower2, Tent, Utensils } from 'lucide-react'

const COMFORT = ['wifi', 'air_conditioning', 'hot_water', 'parking', 'pool', 'breakfast', 'kitchen', 'scenic_view', 'family_friendly', 'wheelchair_access', 'pet_friendly']
const TOUR = ['equipment_included', 'pickup', 'meals_included', 'insurance', 'family_friendly']

/**
 * noun / services: what one service is called. capacity / quantity: field labels.
 * areas: the partner travels, so they can pick destinations beyond the map pin.
 */
export const CATEGORIES = [
  {
    value: 'accommodation', label: 'Accommodation', icon: BedDouble, image: '/images/partner-room.jpg',
    hint: 'Hotels, villas, homestays, hostels, camping', units: ['night'], noun: 'room', services: 'Rooms',
    example: 'e.g. Double room with a view', capacity: 'Guests per room', quantity: 'Rooms of this type',
    hours: ['Check-in from', 'Check-out by'], features: COMFORT,
  },
  {
    value: 'restaurant', label: 'Restaurant & café', icon: Utensils, image: '/images/partner-food.jpg',
    hint: 'Restaurants, cafés, village kitchens', units: ['person'], noun: 'meal', services: 'Meals',
    example: 'e.g. Rice and curry lunch', capacity: 'Guests you can serve a day',
    hours: ['Opens at', 'Closes at'], interests: true, closedDays: true,
    features: ['sri_lankan', 'western', 'seafood', 'vegetarian', 'vegan', 'halal', 'parking', 'family_friendly', 'wheelchair_access'],
  },
  {
    value: 'vehicle', label: 'Vehicle hire', icon: Car, image: '/images/partner-tuktuk.jpg',
    hint: 'Cars, vans, tuk-tuks, with or without a driver', units: ['day'], noun: 'vehicle', services: 'Vehicles',
    example: 'e.g. Toyota KDH van with driver', capacity: 'Passengers per vehicle', quantity: 'Vehicles of this type',
    areas: 'Where can travellers start a hire?', features: ['driver_included', 'fuel_included', 'air_conditioning', 'insurance', 'luggage_space'],
  },
  {
    value: 'guide', label: 'Tour guide', icon: Compass, image: '/images/partner-hike.jpg',
    hint: 'Hiking, culture, wildlife and city guides', units: ['group', 'person'], noun: 'tour', services: 'Tours',
    example: 'e.g. Ella Rock sunrise hike', capacity: 'Largest group', quantity: 'Groups at the same time',
    areas: 'Where do you guide?', interests: true, duration: true, closedDays: true, features: ['licensed_guide', ...TOUR],
  },
  {
    value: 'activity', label: 'Activities & safaris', icon: Tent, image: '/images/partner-safari.jpg',
    hint: 'Safaris, boat rides, surfing, diving, rafting', units: ['person', 'group'], noun: 'activity', services: 'Activities',
    example: 'e.g. Morning jeep safari', capacity: 'Largest group', quantity: 'Groups at the same time',
    areas: 'Where do you run this?', interests: true, duration: true, closedDays: true, features: TOUR,
  },
  {
    value: 'wellness', label: 'Ayurveda & wellness', icon: Flower2, image: '/images/partner-garden.jpg',
    hint: 'Spas, Ayurveda, yoga and massage', units: ['person'], noun: 'treatment', services: 'Treatments',
    example: 'e.g. Full-body Ayurveda massage', capacity: 'Guests you can treat a day',
    hours: ['Opens at', 'Closes at'], interests: true, duration: true, closedDays: true,
    features: ['parking', 'air_conditioning', 'meals_included', 'wheelchair_access'],
  },
  {
    value: 'photography', label: 'Photography', icon: Camera, image: '/images/partner-dance.jpg',
    hint: 'Travel, couple and event photographers', units: ['group'], noun: 'package', services: 'Packages',
    example: 'e.g. Two-hour couple shoot', capacity: 'People per shoot', quantity: 'Shoots at the same time',
    areas: 'Where do you shoot?', interests: true, duration: true, closedDays: true, features: ['equipment_included', 'pickup'],
  },
]
export const categoryOf = (value) => CATEGORIES.find((c) => c.value === value)

export const UNITS = [
  { value: 'night', label: 'Per room, per night', short: 'a night' },
  { value: 'day', label: 'Per vehicle, per day', short: 'a day' },
  { value: 'person', label: 'Per person', short: 'per person' },
  { value: 'group', label: 'Per group', short: 'per group' },
]
export const unitShort = (unit) => UNITS.find((u) => u.value === unit)?.short

const FEATURE_LABELS = { wifi: 'Wi-Fi', sri_lankan: 'Sri Lankan', western: 'Western', halal: 'Halal' }
export const featureLabel = (f) => FEATURE_LABELS[f] ?? f[0].toUpperCase() + f.slice(1).replaceAll('_', ' ')

export const PARTNER_LANGUAGES = [
  ['en', 'English'], ['si', 'Sinhala'], ['ta', 'Tamil'], ['de', 'German'], ['fr', 'French'], ['ru', 'Russian'],
  ['zh', 'Chinese'], ['ja', 'Japanese'], ['hi', 'Hindi'],
].map(([value, label]) => ({ value, label }))

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, value) => ({ value, label }))

/** The traveller asks to cancel a booking that is not over yet. */
export const isCancelling = (b) => b.cancellation?.status === 'open' && b.end_date >= todayISO()
export const needsAnswer = (b) => b.status === 'pending' || isCancelling(b)

export const BOOKING_STATUS = {
  pending: { label: 'Waiting for you', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  accepted: { label: 'Accepted', cls: 'bg-brand-50 text-brand-700 border-brand-200' },
  declined: { label: 'Declined', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  cancelled: { label: 'Cancelled by traveller', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  expired: { label: 'Not answered in time', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
}

// ---- Location ----

export const MATCH_RADIUS_KM = 25 // same as planner/partners.py

function distanceKm(lat1, lon1, lat2, lon2) {
  const rad = (d) => (d * Math.PI) / 180
  const h = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

/** Destinations the planner matches by the map pin alone, nearest first. */
export const placesInRange = (destinations, lat, lon) =>
  destinations
    .map((d) => ({ ...d, km: distanceKm(lat, lon, d.lat, d.lon) }))
    .filter((d) => d.km <= MATCH_RADIUS_KM)
    .sort((a, b) => a.km - b.km)

// ---- Form values ----

export const emptyBusiness = {
  name: '', category: '', description: '', phone: '', whatsapp: '', email: '', website: '', languages: ['en', 'si'],
  address: '', lat: null, lon: null, service_areas: [], open_time: '', close_time: '', closed_days: [], images: [], active: true,
}
export const emptyService = (category) => ({
  name: '', description: '', price_lkr: '', unit: categoryOf(category)?.units[0] ?? 'person', capacity: '', quantity: '1',
  interests: [], features: [], duration_hours: '', km_per_day: '', extra_km_lkr: '', images: [], active: true,
})

const PHONE = /^\+?[0-9][0-9 ()-]{6,22}$/
const numberOrNull = (v) => (v === '' || v == null ? null : Number(v))
const pick = (obj, template) => Object.fromEntries(Object.keys(template).map((k) => [k, obj[k]]))

/** Editable fields of a saved service, with null shown as an empty input. */
export const serviceForm = (s) => Object.fromEntries(Object.entries(pick(s, emptyService())).map(([k, v]) => [k, v ?? '']))
export const businessForm = (b) => pick(b, emptyBusiness)

export const servicePayload = (f) => ({
  ...f,
  price_lkr: Math.round(Number(f.price_lkr)),
  capacity: Number(f.capacity),
  quantity: f.unit === 'person' ? 1 : Number(f.quantity),
  duration_hours: numberOrNull(f.duration_hours),
  km_per_day: numberOrNull(f.km_per_day),
  extra_km_lkr: numberOrNull(f.extra_km_lkr),
})

/** Check the optional business contact address before advancing or saving. */
export function checkBusinessEmail(value) {
  const email = (value ?? '').trim()
  if (!email) return ''
  if (/\s/.test(email)) return 'Remove spaces inside the email address.'
  if (!/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(email)) {
    return 'Enter a valid email address, such as hello@example.com.'
  }
  return ''
}

export function checkDetails(f) {
  if (f.name.trim().length < 2) return 'Enter the name of your business.'
  if (!PHONE.test(f.phone.trim())) return 'Enter a phone number, for example +94 77 123 4567.'
  if (f.whatsapp && !PHONE.test(f.whatsapp.trim())) return 'Check the WhatsApp number.'
  if (checkBusinessEmail(f.email)) return checkBusinessEmail(f.email)
  if (f.website && !/^https?:\/\//.test(f.website.trim())) return 'The website must start with http:// or https://'
  return ''
}
export function checkLocation(f) {
  if (f.lat == null) return 'Tap the map to place your pin.'
  if (f.address.trim().length < 3) return 'Enter your address.'
  return ''
}
export function checkService(f) {
  const whole = (v) => Number.isInteger(Number(v)) && Number(v) >= 1
  if (f.name.trim().length < 2) return 'Give this service a name.'
  if (!(Number(f.price_lkr) >= 1)) return 'Enter the price in LKR.'
  if (!whole(f.capacity) || Number(f.capacity) > 500) return 'Enter how many people it is for (1 to 500).'
  if (f.unit !== 'person' && (!whole(f.quantity) || Number(f.quantity) > 500)) return 'Enter how many you have (1 to 500).'
  return ''
}
