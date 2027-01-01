import { useState } from 'react'
import { mediaUrl } from '../../lib/api'
import { initials } from '../../lib/travel'

/** Someone's profile picture, or their initials when there is none (or it does not load). `className` sets the size. */
export default function Avatar({ name, photo, className = 'h-10 w-10 text-sm' }) {
  const [broken, setBroken] = useState('')
  const shape = `shrink-0 rounded-full ${className}`
  if (photo && photo !== broken) {
    return <img src={mediaUrl(photo)} alt="" onError={() => setBroken(photo)} className={`bg-white object-cover ${shape}`} />
  }
  return (
    <span aria-hidden className={`grid place-items-center bg-gradient-to-br from-brand-500 to-teal-600 font-bold text-white ${shape}`}>
      {initials(name)}
    </span>
  )
}
