import { ArrowLeft, Info } from 'lucide-react'
import { Link } from 'react-router-dom'
import Logo from './Logo'
import { GoogleIcon } from './BrandIcons'
import Photo, { BLURRED } from './ui/Photo'
import { LegalLink } from './ui/AuthBits'
import { continueWithGoogle } from '../lib/api'

/**
 * Split-screen auth layout: a destination photo with a handwritten caption on one side,
 * a frosted glass form on the other. The photo panel shows on desktop only.
 *
 * Sizing lives in index.css (.auth-shell / .auth-card): on desktop the card's height follows
 * the screen height and its width follows its height, and the form spacing is fluid, so the
 * card fills the screen nicely without ever needing to scroll.
 */
export default function AuthLayout({
  image,
  imageAlt,
  imagePosition = 'center',
  caption,
  place,
  title,
  subtitle,
  children,
  footer,
  dense = false,
  exiting = false,
  backTo = '/',
  backLabel = 'Back to home',
  mobileBackLabel = 'Home',
  logoProps = {},
  className = '',
}) {
  return (
    <div className={`auth-shell ${dense ? 'auth-dense' : ''} ${exiting ? 'auth-exit' : ''} ${className} relative isolate flex min-h-[100svh] animate-page items-center justify-center overflow-hidden`}>
      {/* Blurred photo fills the whole screen behind the card */}
      <Photo src={image} sizes={BLURRED} aria-hidden className="absolute inset-0 -z-20 h-full w-full scale-110 object-cover blur-2xl" style={{ objectPosition: imagePosition }} />
      <div className="absolute inset-0 -z-10 bg-[#eef6f5]/55" />

      <div className="auth-card glass-strong grid overflow-hidden rounded-[2rem] lg:grid-cols-[1fr_1fr]">
        {/* Photo panel: desktop only */}
        <div className="relative hidden overflow-hidden lg:block">
          {/* lazy: phones hide this panel, so they never load it */}
          <Photo src={image} alt={imageAlt} sizes="50vw" loading="lazy" className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: imagePosition }} />
          <div className="absolute inset-0 bg-gradient-to-t from-ink/70 via-ink/10 to-ink/25" />
          <Link
            to={backTo}
            className="glass-dark absolute left-6 top-6 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition hover:bg-ink/50"
          >
            <ArrowLeft className="h-4 w-4" />
            {backLabel}
          </Link>
          <div className="absolute inset-x-8 bottom-[var(--block-gap)] text-white">
            <p className="-rotate-3 font-script text-[length:var(--caption-size)] leading-none [text-shadow:0_2px_18px_rgb(0_0_0_/_0.45)]">{caption}</p>
            <p className="mt-3 text-sm font-medium text-white/80">{place}</p>
          </div>
        </div>

        {/* Form panel */}
        <div className="flex flex-col justify-center overflow-y-auto px-5 py-[var(--block-gap)] sm:px-10 lg:px-[clamp(2rem,4vw,4rem)]">
          <div className="mx-auto w-full max-w-[26rem]">
            <div className="auth-logo-row flex items-center justify-between">
              <Logo {...logoProps} />
              <Link to={backTo} className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-ink-soft transition hover:text-brand-700 lg:hidden">
                <ArrowLeft className="h-4 w-4" />
                {mobileBackLabel}
              </Link>
            </div>
            <h1 className="auth-title mt-[var(--block-gap)] text-[length:var(--title-size)] font-extrabold leading-tight tracking-tight text-ink">{title}</h1>
            <p className="auth-subtitle mt-1.5 text-sm text-ink-soft sm:text-[15px]">{subtitle}</p>
            <div className="auth-body mt-[var(--block-gap)]">{children}</div>
            {footer && <p className="auth-footer mt-[var(--gap)] text-center text-sm text-ink-soft">{footer}</p>}
          </div>
        </div>
      </div>
    </div>
  )
}

export function Alert({ tone = 'error', children }) {
  if (!children) return null
  const styles = tone === 'error'
    ? 'border-rose-200 bg-rose-50/90 text-rose-700'
    : 'border-sky-200 bg-sky-50/90 text-sky-800'
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`flex gap-2.5 rounded-2xl border px-4 py-3 text-sm ${styles}`}>
      <Info className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </div>
  )
}

/** "or" divider plus a Google button. Google makes an account for new people, so the terms are named here too. */
export function SocialAuth({ label, role = 'traveller', page }) {
  return (
    <div>
      <div className="auth-divider my-[var(--gap,0.8rem)] flex items-center gap-4 text-xs font-medium uppercase tracking-wider text-ink-muted">
        <span className="h-px flex-1 bg-ink/10" />
        or
        <span className="h-px flex-1 bg-ink/10" />
      </div>
      <button
        type="button"
        onClick={() => continueWithGoogle(role, page)}
        className="flex h-[var(--field-h,3rem)] w-full items-center justify-center gap-3 rounded-full border border-white/80 bg-white/80 text-[15px] font-semibold text-ink shadow-[0_1px_2px_rgb(12_42_47_/_0.06)] transition hover:-translate-y-0.5 hover:bg-white hover:shadow-glass"
      >
        <GoogleIcon />
        {label}
      </button>
      <p className="mt-[var(--label-gap,0.375rem)] text-center text-[11px] text-ink-muted">
        With Google you agree to the <LegalLink to="/terms">Terms</LegalLink> and <LegalLink to="/privacy">Privacy Policy</LegalLink>.
      </p>
    </div>
  )
}
