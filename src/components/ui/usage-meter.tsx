/** A plan-limit bar, drawn like the /context one, in the color of its models. */
export function UsageMeter({ percent, label, color = 'var(--color-meter-fill)', className = 'w-28' }: { percent: number; label: string; color?: string; className?: string }) {
  const used = Math.min(100, Math.max(0, percent))
  return (
    <span
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(used)}
      className={`relative inline-block h-3.5 shrink-0 overflow-hidden rounded-[4px] ${className}`}
      style={{ background: `color-mix(in srgb, ${color} 18%, transparent)` }}
    >
      <span className="absolute inset-y-0 left-0 rounded-[4px] transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: `${used}%`, background: color }} />
    </span>
  )
}
