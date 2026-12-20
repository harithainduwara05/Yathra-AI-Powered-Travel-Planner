import { useState } from 'react'
import { Van } from 'lucide-react'

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * The YATHRA AI launcher: a little van in the corner. Clicked, it revs and races off to the left,
 * then the chat opens. When the chat closes it drives back in from the right.
 *
 * phase: idle → leaving → gone (chat open) → arriving → idle
 */
export default function VanLauncher({ chatOpen, onOpen }) {
  const [phase, setPhase] = useState(chatOpen ? 'gone' : 'idle')
  const [wasOpen, setWasOpen] = useState(chatOpen)

  // Chat closed: drive the van back in. Opened some other way (the menu): it is simply away.
  if (chatOpen !== wasOpen) {
    setWasOpen(chatOpen)
    if (!chatOpen) setPhase(reducedMotion() ? 'idle' : 'arriving')
    else if (phase !== 'leaving') setPhase('gone')
  }

  function go() {
    if (phase !== 'idle') return
    if (reducedMotion()) {
      setPhase('gone')
      onOpen()
    } else {
      setPhase('leaving')
    }
  }

  function onAnimationEnd(e) {
    if (e.target !== e.currentTarget) return // ignore the icon's own idle bounce
    if (phase === 'leaving') {
      setPhase('gone')
      onOpen()
    } else if (phase === 'arriving') {
      setPhase('idle')
    }
  }

  const motion = { leaving: 'animate-van-leave', arriving: 'animate-van-arrive' }[phase] ?? ''

  return (
    <button
      type="button"
      onClick={go}
      onAnimationEnd={onAnimationEnd}
      aria-label="Open YATHRA AI chat"
      aria-hidden={phase === 'gone'}
      tabIndex={phase === 'gone' ? -1 : 0}
      className={`group fixed bottom-5 right-5 z-40 ${motion} ${phase === 'gone' ? 'invisible' : ''}`}
    >
      {/* Speed lines trail behind (to the right) while it races off */}
      {phase === 'leaving' && (
        <span aria-hidden className="pointer-events-none absolute left-full top-1/2 flex -translate-y-1/2 flex-col gap-1.5 pl-1">
          {[ 'w-10', 'w-16', 'w-8' ].map((w, i) => (
            <span
              key={i}
              className={`block h-[3px] ${w} origin-left animate-speed-line rounded-full bg-brand-400/80`}
              style={{ animationDelay: `${i * 60}ms` }}
            />
          ))}
        </span>
      )}

      {/* Just the van and its name, no frame; a soft white glow keeps them readable on any background */}
      <span className="relative flex items-center gap-2 transition duration-300 group-hover:scale-105">
        {/* The icon faces right; flipped so the van faces the way it will drive */}
        <Van
          className={`h-12 w-12 -scale-x-100 text-brand-600 drop-shadow-[0_2px_6px_rgba(255,255,255,0.9)] ${phase === 'idle' ? 'motion-safe:animate-van-idle' : ''}`}
          strokeWidth={2}
        />
        <span className="text-left leading-tight [text-shadow:0_0_8px_rgba(255,255,255,0.95)]">
          <span className="block text-sm font-extrabold tracking-wide text-brand-700">YATHRA AI</span>
          <span className="block text-[10.5px] font-semibold text-ink-soft">Plan a trip with me</span>
        </span>
      </span>
    </button>
  )
}
