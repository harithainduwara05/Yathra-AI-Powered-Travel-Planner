import { ArrowRight, MapPin, Star } from 'lucide-react'
import { Link } from 'react-router-dom'
import Photo from './ui/Photo'

export default function DestinationCard({ name, location, image, description, rating }) {
  return (
    <article className="glass group flex h-full flex-col overflow-hidden rounded-3xl p-2.5 transition duration-500 hover:-translate-y-1.5 hover:shadow-glass-lg">
      <div className="relative aspect-[4/3] overflow-hidden rounded-[1.15rem]">
        <Photo
          src={image}
          sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
          alt={`${name}, Sri Lanka`}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-110"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/70 via-ink/5 to-transparent" />
        <span className="glass-dark absolute right-3 top-3 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold">
          <Star className="h-3.5 w-3.5 fill-amber-300 text-amber-300" />
          {rating.toFixed(1)}
        </span>
        <div className="absolute bottom-3 left-4 right-4 text-white">
          <h3 className="text-xl font-bold drop-shadow">{name}</h3>
          <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-white/85">
            <MapPin className="h-3.5 w-3.5" />
            {location}
          </p>
        </div>
      </div>
      <div className="flex flex-1 flex-col px-3 pb-3 pt-4">
        <p className="flex-1 text-sm leading-relaxed text-ink-soft">{description}</p>
        <Link
          to="/signup"
          className="mt-4 inline-flex items-center gap-1.5 self-start rounded-full text-sm font-semibold text-brand-700 transition hover:gap-2.5"
          aria-label={`Explore ${name}`}
        >
          Explore
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </article>
  )
}
