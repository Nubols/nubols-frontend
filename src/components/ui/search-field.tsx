import type { KeyboardEvent } from 'react'
import { Search } from 'lucide-react'
import { cn } from '#nubols/lib/utils'

/**
 * The app's search box (settings, model picker, changed files). Escape first
 * clears the query, then lets the surrounding popover or panel handle it.
 */
export function SearchField({ value, onChange, onSubmit, placeholder = 'Search', label, className }: {
  value: string
  onChange: (value: string) => void
  onSubmit?: () => void
  placeholder?: string
  /** Accessible name; defaults to the placeholder. */
  label?: string
  className?: string
}) {
  return (
    <label className={cn('mobile-control ui-border-control flex h-8 shrink-0 items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-surface-input)] px-2.5 text-[var(--color-text-muted)] focus-within:bg-[var(--color-surface-overlay-field-focus)]', className)}>
      <Search size={13} aria-hidden="true" className="shrink-0" />
      <input
        type="search"
        value={value}
        onChange={event => onChange(event.target.value)}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          if (event.key === 'Enter' && onSubmit) {
            event.preventDefault()
            onSubmit()
          } else if (event.key === 'Escape' && value) {
            event.preventDefault()
            event.stopPropagation()
            onChange('')
          }
        }}
        placeholder={placeholder}
        aria-label={label ?? placeholder}
        className="mobile-body min-w-0 flex-1 bg-transparent text-[12px] text-[var(--color-text-primary)] outline-none placeholder:text-[var(--color-text-disabled)] [&::-webkit-search-cancel-button]:hidden"
      />
    </label>
  )
}
