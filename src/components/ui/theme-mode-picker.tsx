import { Monitor, Moon, Sun } from 'lucide-react'
import type { ThemePreference } from '#nubols/theme/theme'

const modes = [
  { value: 'system', label: 'System', Icon: Monitor },
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
] as const

export function ThemeModePicker({ value, onChange, ariaLabel = 'Color mode' }: {
  value: ThemePreference
  onChange: (value: ThemePreference) => void
  ariaLabel?: string
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="flex items-center gap-0.5 rounded-[var(--radius-control)] bg-[var(--color-surface-control)] p-0.5">
      {modes.map(({ value: mode, label, Icon }) => {
        const selected = mode === value
        return (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={label}
            title={label}
            onClick={() => onChange(mode)}
            className={'flex h-(--control-height-xs) w-8 max-sm:h-10 max-sm:w-11 items-center justify-center rounded-[calc(var(--radius-control)-2px)] transition-colors '
              + (selected
                ? 'bg-[var(--color-surface-selected)] text-[var(--color-text-primary)]'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]')}
          >
            <Icon size={14} aria-hidden="true" className="max-sm:size-[18px]" />
          </button>
        )
      })}
    </div>
  )
}
