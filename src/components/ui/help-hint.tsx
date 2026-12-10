import type { ReactNode } from 'react'
import { CircleHelp } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './tooltip'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import { useMediaQuery } from '#nubols/hooks/useMediaQuery'
import { cn } from '#nubols/lib/utils'

const contentClassName = 'max-w-xs whitespace-normal text-left text-[12px] font-normal leading-5 max-sm:text-sm'

/**
 * A "?" beside a heading that explains it: on hover or keyboard focus, and on
 * touch screens, which have no hover, on a tap.
 */
export function HelpHint({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  const touch = useMediaQuery('(hover: none)')
  const button = (
    <button
      type="button"
      aria-label={label}
      className={cn(
        'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--color-text-muted)] outline-none transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)]',
        className,
      )}
    >
      <CircleHelp size={15} strokeWidth={1.75} aria-hidden="true" />
    </button>
  )
  if (touch) {
    return (
      <Popover>
        <PopoverTrigger asChild>{button}</PopoverTrigger>
        <PopoverContent side="bottom" align="start" collisionPadding={12} sticky="always" className={cn('w-auto p-3 text-[var(--color-text-secondary)]', contentClassName)}>
          {children}
        </PopoverContent>
      </Popover>
    )
  }
  return (
    <TooltipProvider delayDuration={120}>
      <Tooltip>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent side="bottom" align="start" className={contentClassName}>
          {children}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
