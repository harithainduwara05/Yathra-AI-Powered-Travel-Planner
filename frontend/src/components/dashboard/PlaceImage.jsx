import { MapPin } from 'lucide-react'

// Places without a photo yet get a soft gradient that is stable per place
const GRADIENTS = [
  'from-brand-400 to-teal-600',
  'from-teal-400 to-cyan-600',
  'from-emerald-500 to-lime-500',
  'from-cyan-500 to-brand-600',
]

export default function PlaceImage({ place, className = '' }) {
  if (place?.image) {
    return <img src={place.image} alt={place.name} loading="lazy" className={`object-cover ${className}`} />
  }
  const g = GRADIENTS[(place?.slug ?? '').length % GRADIENTS.length]
  return (
    <div className={`grid place-items-center bg-gradient-to-br ${g} ${className}`} role="img" aria-label={place?.name}>
      <MapPin className="h-8 w-8 text-white/80" />
    </div>
  )
}
