import { useCallback, useState } from 'react'
import LoginIntro from '../components/LoginIntro'
import { LoginIntroContext } from './loginIntro'

// Plays the after-login animation (components/LoginIntro.jsx) above the router, so it keeps
// running while Login navigates to the overview.
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function LoginIntroProvider({ children }) {
  const [run, setRun] = useState(null)

  /** Plays the intro from the logo's on-screen box; resolves when it is time to navigate. */
  const play = useCallback((rect, greeting = 'Welcome back') => new Promise((resolve) => {
    if (!rect || reducedMotion()) {
      resolve()
      return
    }
    setRun({ rect, greeting, resolve, key: Date.now() })
  }), [])

  const onNavigate = useCallback(() => run?.resolve(), [run])
  const onDone = useCallback(() => setRun(null), [])

  return (
    <LoginIntroContext.Provider value={play}>
      {children}
      {run && <LoginIntro key={run.key} rect={run.rect} greeting={run.greeting} onNavigate={onNavigate} onDone={onDone} />}
    </LoginIntroContext.Provider>
  )
}
