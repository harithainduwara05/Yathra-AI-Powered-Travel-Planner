import { useEffect, useRef } from 'react'
import { useAuth } from '../context/AuthContext'
import { PIN_D, ROUTE_D } from '../lib/logo'

/**
 * The "start your journey" animation after a successful login.
 *
 *   0    – 900 ms  the logo hops off the card and drops to the middle (the form breaks apart: CSS .auth-exit)
 *   900  – 1900 ms it grows and spins in 3D, the route dashes travel, the pin lands; green fills the screen
 *   1900 ms        play() resolves (the spin ends): the caller navigates, the overview loads underneath
 *   2000 – 2950 ms the logo zooms "into" the pin and everything fades to show the overview
 *
 * It lives above the router (in App), so it keeps playing while the page changes.
 */

const SIZE = 160 // drawn size of the big tile; scaled down to start exactly over the small logo
const DEPTH_LAYERS = 8 // stacked layers behind the face give the tile thickness when it spins

function Glyph({ routeRef, pinRef }) {
  return (
    <svg
      viewBox="0 0 64 64" className="h-[78%] w-[78%]" aria-hidden
      fill="none" stroke="currentColor" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round"
    >
      <circle cx="15" cy="47" r="4.5" />
      <path ref={routeRef} d={ROUTE_D} strokeDasharray="4 5" />
      <g ref={pinRef} style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
        <path d={PIN_D} />
        <circle cx="42" cy="18.5" r="3.6" />
      </g>
    </svg>
  )
}

export default function LoginIntro({ rect, greeting, onNavigate, onDone }) {
  const { user } = useAuth()
  const backdrop = useRef(null)
  const mover = useRef(null)
  const tile = useRef(null)
  const route = useRef(null)
  const pin = useRef(null)
  const text = useRef(null)

  useEffect(() => {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const s0 = rect.width / SIZE
    // translate() moves the tile's top-left corner; scaling is from the top-left too
    const at = (x, y, s) => `translate(${x}px, ${y}px) scale(${s})`
    const cx = vw / 2
    const cy = vh / 2
    const centre = (s) => at(cx - (SIZE * s) / 2, cy - (SIZE * s) / 2, s)
    const sMid = Math.min(0.55, (Math.min(vw, vh) * 0.22) / SIZE)
    const sBig = Math.min(1.7, (Math.min(vw, vh) * 0.5) / SIZE)

    const anims = [
      // 1. hop up, fall to the middle, bounce
      mover.current.animate([
        { transform: at(rect.left, rect.top, s0), easing: 'cubic-bezier(0.3, 0, 0.5, 1)' },
        { transform: at(rect.left, rect.top - 26, s0 * 1.15), offset: 0.18, easing: 'cubic-bezier(0.55, 0, 0.85, 0.35)' },
        { transform: centre(sMid), offset: 0.72, easing: 'cubic-bezier(0.2, 0.8, 0.4, 1)' },
        { transform: `translateY(-16px) ${centre(sMid)}`, offset: 0.86, easing: 'ease-in' },
        { transform: centre(sMid) },
      ], { duration: 900, fill: 'forwards' }),
      // 2. grow, then 3. zoom into the pin and fade
      mover.current.animate([
        { transform: centre(sMid), opacity: 1 },
        { transform: centre(sBig), opacity: 1, offset: 0.48, easing: 'cubic-bezier(0.6, 0, 0.9, 0.3)' },
        { transform: centre(sBig * 1.08), opacity: 1, offset: 0.55 },
        { transform: centre(sBig * 7), opacity: 0 },
      ], { duration: 2050, delay: 900, fill: 'forwards' }),
      // 3D spin with a tilt while it grows
      tile.current.animate([
        { transform: 'rotateX(0deg) rotateY(0deg)' },
        { transform: 'rotateX(18deg) rotateY(200deg)', offset: 0.55 },
        { transform: 'rotateX(0deg) rotateY(360deg)' },
      ], { duration: 1000, delay: 900, easing: 'cubic-bezier(0.45, 0, 0.2, 1)', fill: 'forwards' }),
      // the route "travels"
      route.current.animate(
        [{ strokeDashoffset: 0 }, { strokeDashoffset: -27 }],
        { duration: 450, delay: 900, iterations: 3, easing: 'linear' },
      ),
      // the pin lands at the destination
      pin.current.animate([
        { transform: 'translateY(0) scale(1)' },
        { transform: 'translateY(-9px) scale(1.08)', offset: 0.35, easing: 'ease-in' },
        { transform: 'translateY(0) scale(0.94, 1.05)', offset: 0.6 },
        { transform: 'translateY(-2px) scale(1)', offset: 0.8 },
        { transform: 'translateY(0) scale(1)' },
      ], { duration: 650, delay: 1500, easing: 'ease-out' }),
      // green floods out from the middle, then fades to reveal the overview
      backdrop.current.animate([
        { clipPath: `circle(0px at ${cx}px ${cy}px)`, opacity: 1 },
        { clipPath: `circle(${Math.hypot(vw, vh)}px at ${cx}px ${cy}px)`, opacity: 1 },
      ], { duration: 750, delay: 1000, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'forwards' }),
      backdrop.current.animate(
        [{ opacity: 1 }, { opacity: 0 }],
        { duration: 650, delay: 2300, easing: 'ease-in', fill: 'forwards', composite: 'replace' },
      ),
      text.current.animate([
        { opacity: 0, transform: 'translate(-50%, 14px)' },
        { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.3 },
        { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.75 },
        { opacity: 0, transform: 'translate(-50%, -10px)' },
      ], { duration: 1150, delay: 1150, easing: 'ease-out', fill: 'both' }),
    ]

    // Driven by the animations themselves (not timers), so the steps always stay in sync
    let live = true
    const after = (anim, fn) => anim.finished.then(() => live && fn(), () => {})
    after(anims[2], onNavigate) // the 3D spin ends: load the overview underneath
    after(anims[1], onDone) // the zoom ends: remove the overlay
    return () => {
      live = false
      anims.forEach((a) => a.cancel())
    }
  }, [rect, onNavigate, onDone])

  const first = user?.full_name?.split(' ')[0]
  const layer = 'absolute inset-0 rounded-[64px]'

  return (
    <div className="pointer-events-none fixed inset-0 z-[100]" aria-hidden>
      <div
        ref={backdrop}
        className="absolute inset-0 bg-[radial-gradient(circle_at_center,#10b981_0%,#0d9488_42%,#082f2c_100%)]"
        style={{ clipPath: 'circle(0px at 50% 50%)' }}
      />

      <div ref={mover} className="absolute left-0 top-0 origin-top-left [perspective:900px]" style={{ width: SIZE, height: SIZE }}>
        <div ref={tile} className="relative h-full w-full [transform-style:preserve-3d]">
          {Array.from({ length: DEPTH_LAYERS }, (_, i) => (
            <div key={i} className={`${layer} bg-[#0b7a6a]`} style={{ transform: `translateZ(${-(i + 1) * 2.5}px)` }} />
          ))}
          {/* back face, so the logo also shows half-way round */}
          <div
            className={`${layer} grid place-items-center bg-gradient-to-br from-teal-600 to-brand-500 text-white [backface-visibility:hidden]`}
            style={{ transform: `translateZ(${-(DEPTH_LAYERS + 1) * 2.5}px) rotateY(180deg)` }}
          >
            <Glyph />
          </div>
          {/* front face */}
          <div className={`${layer} grid place-items-center bg-gradient-to-br from-brand-500 to-teal-600 text-white shadow-[0_30px_60px_-20px_rgba(8,47,44,0.6)] [backface-visibility:hidden]`}>
            <Glyph routeRef={route} pinRef={pin} />
          </div>
        </div>
      </div>

      <div ref={text} className="absolute left-1/2 top-[calc(50%+min(25vmin,9rem)+1.5rem)] w-max text-center text-white opacity-0">
        <p className="text-2xl font-extrabold tracking-tight sm:text-3xl">{greeting}{first ? `, ${first}` : ''}!</p>
        <p className="mt-1 text-sm font-semibold tracking-[0.2em] text-white/75 uppercase">Your journey begins…</p>
      </div>
    </div>
  )
}

