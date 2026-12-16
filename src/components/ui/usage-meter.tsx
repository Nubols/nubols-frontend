/** A plan-limit bar: yellow on a faint yellow track while there is room, red from 90 %. */
export function UsageMeter({ percent, label, className = 'w-28' }: { percent: number; label: string; className?: string }) {
  const used = Math.min(100, Math.max(0, percent))
  const tone = used >= 90 ? 'var(--color-status-danger)' : 'var(--color-status-warning)'
  return (
    <span
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(used)}
      className={`relative inline-block h-1.5 shrink-0 overflow-hidden rounded-full ${className}`}
      style={{ background: `color-mix(in srgb, ${tone} 18%, transparent)` }}
    >
      <span className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-300" style={{ width: `${used}%`, background: tone }} />
    </span>
  )
}
