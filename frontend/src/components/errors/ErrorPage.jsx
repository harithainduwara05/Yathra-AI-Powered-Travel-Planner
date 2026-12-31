import { lazy, Suspense } from 'react'
import { ArrowLeft, House, RotateCw } from 'lucide-react'
import Logo from '../Logo'
import Button from '../ui/Button'
import { errorInfo } from './codes'
import tall from './rain-tall.webp'
import wide from './rain-wide.webp'

// The page itself must work when everything else is down, so a scene that cannot load is simply left out
const RainScene = lazy(() => import('./RainScene').catch(() => ({ default: () => null })))

/**
 * Full-screen page for a missing page (404), a server error (5xx) or no connection (0).
 * onRetry: try again without reloading. home: where the main button goes.
 */
export default function ErrorPage({ code = 404, onRetry, home = '/' }) {
  const info = errorInfo(code)
  const link = (
    <Button key="home" href={home} variant={info.retry ? 'outline' : 'primary'} className={info.retry ? '!border-white/30 !bg-white/10 !text-white hover:!border-white/70' : ''}>
      <House className="h-4 w-4" />{home === '/' ? 'Go to the home page' : 'Go to your dashboard'}
    </Button>
  )

  return (
    <main className="fixed inset-0 z-[60] overflow-y-auto bg-[#080d12] text-white">
      <div className="fixed inset-0">
        {/* A still picture until the moving one is ready: preparing it takes some computers several seconds the first time */}
        <picture>
          <source media="(min-aspect-ratio: 21/20)" srcSet={wide} />
          <img src={tall} alt="" className="absolute inset-0 h-full w-full object-cover" />
        </picture>
        <Suspense fallback={null}>
          <RainScene big={info.big} small={info.small} failing={info.retry} />
        </Suspense>
        {/* Keeps the text readable whatever is behind it */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060a0e] via-[#060a0e]/55 via-35% to-transparent to-55% lg:bg-gradient-to-r lg:from-[#060a0e]/90 lg:via-[#060a0e]/45 lg:to-transparent" />
      </div>

      <div className="relative flex min-h-full flex-col px-6 py-6 sm:px-10 lg:px-16 lg:py-10">
        <Logo light />
        <div className="mt-auto max-w-md pb-4 lg:my-auto lg:pb-0" role={info.retry ? 'alert' : undefined}>
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-balance sm:text-4xl lg:text-5xl">{info.title}</h1>
          <p className="mt-4 text-base leading-relaxed text-white/80 sm:text-lg">{info.text}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            {info.retry && (
              <Button onClick={onRetry ?? (() => window.location.reload())}><RotateCw className="h-4 w-4" />Try again</Button>
            )}
            {link}
            {!info.retry && window.history.length > 1 && (
              <Button variant="outline" onClick={() => window.history.back()} className="!border-white/30 !bg-white/10 !text-white hover:!border-white/70">
                <ArrowLeft className="h-4 w-4" />Go back
              </Button>
            )}
          </div>
          {info.code && <p className="mt-6 text-sm text-white/60">Error code {info.code}</p>}
        </div>
      </div>
    </main>
  )
}
