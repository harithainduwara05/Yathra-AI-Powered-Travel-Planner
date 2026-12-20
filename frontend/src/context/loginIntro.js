import { createContext, useContext } from 'react'

// The after-login animation's "play" function; provided by LoginIntroProvider (LoginIntroContext.jsx)
export const LoginIntroContext = createContext(() => Promise.resolve())

export function useLoginIntro() {
  return useContext(LoginIntroContext)
}
