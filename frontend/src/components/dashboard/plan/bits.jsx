/** Small coloured label used across the trip plan. */
export function Pill({ children, className = '' }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${className}`}>{children}</span>
}
