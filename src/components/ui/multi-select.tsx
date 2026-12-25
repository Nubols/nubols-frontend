import { Check, ChevronsUpDown } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '#nubols/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '#nubols/components/ui/popover'
import { cn } from '#nubols/lib/utils'
import { menuItemVariants } from './floating-variants'

export interface MultiSelectOption {
  value: string
  label: string
  description?: string
}

interface MultiSelectProps {
  options: MultiSelectOption[]
  value: string[]
  onChange: (value: string[]) => void
  placeholder?: string
  /** Shown in the list when there is nothing to choose from. */
  empty?: string
  disabled?: boolean
  appearance?: 'field' | 'row'
  icon?: ReactNode
}

export function MultiSelect({ options, value, onChange, placeholder = 'Select options', empty = 'No options available.', disabled, appearance = 'field', icon }: MultiSelectProps) {
  const selectedLabels = options.filter(option => value.includes(option.value)).map(option => option.label)
  const label = selectedLabels.length === 0
    ? placeholder
    : selectedLabels.length <= 2
      ? selectedLabels.join(', ')
      : `${selectedLabels.slice(0, 2).join(', ')} +${selectedLabels.length - 2}`

  const toggle = (option: string) => {
    onChange(value.includes(option)
      ? value.filter(item => item !== option)
      : [...value, option])
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          disabled={disabled}
          aria-haspopup="listbox"
          className={cn(
            // Styled as a field (the inputs' 34px height), not a `control` button.
            'mobile-control ui-border-control h-[var(--control-height-field)] min-w-0 items-center justify-between rounded-[var(--radius-control)] px-3 py-0 text-ui-sm font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]',
            appearance === 'field'
              ? 'w-full bg-[var(--color-surface-field)] hover:bg-[var(--color-surface-field-focus)]'
              : 'w-full bg-[var(--color-surface-field)] sm:w-52 hover:bg-[var(--color-surface-field-focus)]',
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            {icon && <span aria-hidden="true" className="shrink-0 text-[var(--color-text-muted)]">{icon}</span>}
            <span className={cn('truncate', selectedLabels.length === 0 && 'text-[var(--color-text-disabled)]')}>{label}</span>
          </span>
          <ChevronsUpDown size={13} className="shrink-0 text-[var(--color-text-disabled)]" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        style={{ width: 'var(--radix-popover-trigger-width)' }}
      >
        <div role="listbox" aria-multiselectable="true" className="max-h-52 overflow-y-auto">
          {options.length === 0 ? (
            <p className="px-2 py-2 text-ui-sm text-[var(--color-text-disabled)]">{empty}</p>
          ) : options.map(option => {
            const selected = value.includes(option.value)
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => toggle(option.value)}
                className={cn(menuItemVariants({ selected }), 'gap-2 py-2')}
              >
                <span className={cn(
                  'flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                  selected ? 'border-[var(--color-border-focus)] bg-[var(--color-surface-selected)] text-[var(--color-text-primary)]' : 'border-[var(--color-border-strong)] text-transparent',
                )}>
                  <Check size={11} strokeWidth={2.5} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{option.label}</span>
                  {option.description && <span className="block truncate text-ui-2xs text-[var(--color-text-disabled)]">{option.description}</span>}
                </span>
              </button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
