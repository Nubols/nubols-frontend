import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip'
import { menuIconClassName } from './floating-variants'
import { SecurityModeIcon } from './runtime-metadata'
import type { SecurityMode } from '#nubols/lib/api'
import { cn } from '#nubols/lib/utils'
import { chooseOption } from './selection'

const modes: Array<{ mode: SecurityMode; title: string; description: string }> = [
  { mode: 'default', title: 'Default', description: 'Agent permissions apply; approved tools may write anywhere.' },
  { mode: 'sandbox', title: 'Sandbox', description: 'Agent permissions apply; writes stay inside the workspace.' },
  { mode: 'full', title: 'Full access', description: 'No tool approvals; unrestricted filesystem access.' },
]

function modeLabel(mode: SecurityMode) {
  return modes.find(option => option.mode === mode)?.title ?? 'Default'
}

export function SecurityModeSelect({
  mode,
  selectedMode = mode,
  onChange,
  disabled = false,
  appearance = 'composer',
  side = appearance === 'composer' || appearance === 'card' ? 'top' : 'bottom',
}: {
  mode: SecurityMode
  selectedMode?: SecurityMode
  onChange: (mode: SecurityMode) => void
  disabled?: boolean
  /** card: the icon alone, as on the agent cards. */
  appearance?: 'composer' | 'field' | 'row' | 'card'
  side?: 'top' | 'bottom'
}) {
  const [open, setOpen] = useState(false)

  if (disabled && open) setOpen(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip open={open ? false : undefined}>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              type="button"
              disabled={disabled}
              aria-label={`Security mode: ${modeLabel(mode)}`}
              className={cn(
                'mobile-control flex items-center gap-1.5 text-ui-sm font-medium text-white/60 outline-none transition-colors duration-150 hover:text-white/90 disabled:opacity-40',
                appearance === 'composer'
                  ? 'mobile-compact-control h-(--control-height-xs) rounded-lg px-2 hover:bg-white/[0.06] sm:px-2.5'
                  : appearance === 'card'
                    ? 'mobile-compact-control mobile-card-control h-(--control-height-xs) shrink-0 rounded-lg px-2 hover:bg-white/[0.06] focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)]'
                  : appearance === 'field'
                    ? 'ui-border-control h-[var(--control-height-field)] w-full justify-between rounded-[var(--radius-control)] bg-[var(--color-surface-input)] px-3 hover:bg-[var(--color-surface-field-focus)]'
                    : 'ui-border-control h-[var(--control-height-field)] w-full justify-between rounded-[var(--radius-control)] bg-[var(--color-surface-field)] px-3 sm:w-52 hover:bg-[var(--color-surface-field-focus)]',
                open && 'bg-white/[0.06] text-white/90',
              )}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <SecurityModeIcon mode={mode} size={appearance === 'card' ? 13 : undefined} />
                {appearance !== 'card' && <span className={cn(appearance === 'composer' && 'hidden sm:inline')}>{modeLabel(mode)}</span>}
              </span>
              {appearance !== 'card' && <ChevronDown size={11} className={cn('shrink-0 transition-transform duration-150', appearance === 'composer' && 'hidden sm:block', open && 'rotate-180')} />}
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side={side}>{appearance === 'card' ? `Security: ${modeLabel(mode)}${selectedMode === 'default' && mode !== 'default' ? ' (Default)' : ''}` : 'Security mode'}</TooltipContent>
      </Tooltip>

      <PopoverContent side={side} align="start" className="w-72 max-w-[calc(100vw-1rem)]" onOpenAutoFocus={event => event.preventDefault()} onCloseAutoFocus={event => event.preventDefault()}>
        <div role="listbox" aria-label="Security mode">{modes.map(option => (
          <button
            key={option.mode}
            type="button"
            role="option"
            aria-selected={selectedMode === option.mode}
            onClick={() => chooseOption({ selected: selectedMode === option.mode, select: () => onChange(option.mode), close: () => setOpen(false) })}
            className={cn(
              'type-scope callout mobile-menu-type w-full rounded-lg px-[var(--px)] py-[var(--py)] text-ui-sm leading-[1.5] text-left transition-colors duration-100',
              selectedMode === option.mode ? 'bg-white/[0.08]' : 'hover:bg-[var(--color-surface-menu-hover)]',
            )}
          >
            <span className={menuIconClassName}><SecurityModeIcon mode={option.mode} /></span>
            <span className="min-w-0">
              <span className={cn('mobile-menu-label block text-ui-sm font-medium', selectedMode === option.mode ? 'text-white/90' : 'text-white/65')}>{option.title}</span>
              <span className="mobile-menu-description mt-0.5 block text-ui-xs leading-4 text-white/35">{option.description}</span>
            </span>
          </button>
        ))}</div>
      </PopoverContent>
    </Popover>
  )
}
