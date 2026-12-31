import { useEffect, useRef, useState } from 'react'
import { createGlass } from './glass'
import { STILL_TIME, World } from './world'

const MAX_PIXELS = 1280 * 720 // drawn at most this large and scaled up: rain hides the difference

let quality = 1 // kept for the next error page: this computer will not be faster then

/** Someone walking home in a thunderstorm, seen through a wet window. Decoration only: the page says it in text. */
export default function RainScene({ big, small, failing = false }) {
  const ref = useRef(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    // A canvas of its own for each run, because a graphics context cannot be reused once it is given back
    const canvas = document.createElement('canvas')
    canvas.className = 'h-full w-full'
    ref.current.append(canvas)
    const world = new World({ thought: [big, small], failing })
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches // one picture, no movement
    let average = 16 // milliseconds per frame
    let judgeFrom = 0 // the first moments after a start or a change are always slow
    let last = 0
    let id = 0
    let watch
    let stopped = false
    let draw

    const render = (dt) => {
      world.frame(dt)
      draw(world, quality)
    }
    const setQuality = (value) => {
      quality = value
      average = 16
      judgeFrom = performance.now() + 1500
      canvas.width = Math.round(world.w * quality)
      canvas.height = Math.round(world.h * quality)
    }
    const resize = () => {
      const { clientWidth: w, clientHeight: h } = canvas
      if (!w || !h) return
      const scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (w * h)))
      world.resize(w * scale, h * scale)
      setQuality(quality)
      if (!world.time) world.time = STILL_TIME // start with the picture complete
      render(0)
    }
    const loop = (now) => {
      id = 0
      if (document.hidden) return
      const took = now - last
      last = now
      // A graphics chip that cannot keep up stalls now and then, which looks like the walker jumping.
      // Sharpness goes down a step until it has room to spare; the blur is hidden by the rain.
      if (now > judgeFrom && took < 500) average += (took - average) * 0.06
      if (average > 27 && quality > 0.55) setQuality(quality * 0.85)
      render(Math.min(0.05, took / 1000))
      id = requestAnimationFrame(loop)
    }
    const start = () => {
      if (still || !draw || id || document.hidden) return
      last = performance.now()
      id = requestAnimationFrame(loop)
    }

    // The thought is drawn with the site's font, so wait for it too
    Promise.all([createGlass(canvas), document.fonts?.ready]).then(([made]) => {
      if (stopped || !made) return // no WebGL2: the page keeps its plain dark background
      draw = made
      resize() // draws the first picture
      watch = new ResizeObserver(resize)
      watch.observe(canvas)
      document.addEventListener('visibilitychange', start)
      start()
      setTimeout(() => { if (!stopped) setReady(true) }, still ? 0 : 900) // the still picture covers the first uneven moments
    })
    return () => {
      stopped = true
      cancelAnimationFrame(id)
      watch?.disconnect()
      document.removeEventListener('visibilitychange', start)
      canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
      canvas.remove()
    }
  }, [big, small, failing])

  return <div ref={ref} aria-hidden className={`absolute inset-0 transition-opacity duration-1000 ${ready ? 'opacity-100' : 'opacity-0'}`} />
}
