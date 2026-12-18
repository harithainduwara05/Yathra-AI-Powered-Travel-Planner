/** Frosted glass surface. `strong` raises opacity for panels that sit over busy photos. */
export default function GlassCard({ as: Tag = 'div', strong = false, className = '', children, ...props }) {
  return (
    <Tag className={`${strong ? 'glass-strong' : 'glass'} rounded-3xl ${className}`} {...props}>
      {children}
    </Tag>
  )
}
