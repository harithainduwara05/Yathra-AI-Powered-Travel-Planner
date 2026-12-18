import { Link } from 'react-router-dom'

const base =
  'group inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-all duration-300 ease-out ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ' +
  'disabled:pointer-events-none disabled:opacity-60 active:scale-[0.98]'

const variants = {
  primary:
    'bg-gradient-to-r from-brand-600 to-teal-500 text-white shadow-btn hover:-translate-y-0.5 hover:shadow-[0_14px_28px_-10px_rgb(5_150_105_/_0.75)] hover:brightness-105',
  glass:
    'glass text-ink hover:-translate-y-0.5 hover:bg-white/80',
  outline:
    'border border-ink/15 bg-white/40 text-ink backdrop-blur hover:border-brand-500 hover:text-brand-700',
  light:
    'bg-white text-ink shadow-glass hover:-translate-y-0.5 hover:text-brand-700',
}

const sizes = {
  sm: 'h-10 px-4 text-sm',
  md: 'h-12 px-6 text-[15px]',
  lg: 'h-14 px-7 text-base',
}

/**
 * Renders a <Link> when `to` is given, an <a> when `href` is given, otherwise a <button>.
 */
export default function Button({ variant = 'primary', size = 'md', to, href, className = '', children, ...props }) {
  const cls = `${base} ${variants[variant]} ${sizes[size]} ${className}`
  if (to) return <Link to={to} className={cls} {...props}>{children}</Link>
  if (href) return <a href={href} className={cls} {...props}>{children}</a>
  return <button className={cls} {...props}>{children}</button>
}
