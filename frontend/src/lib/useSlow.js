import { useEffect, useState } from 'react'

/** True once `busy` has lasted this long, to tell people that waiting is normal. */
export function useSlow(busy, ms = 10000) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!busy) return
    const timer = setTimeout(() => setSlow(true), ms)
    return () => { clearTimeout(timer); setSlow(false) }
  }, [busy, ms])
  return slow
}
