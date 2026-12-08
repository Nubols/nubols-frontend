import type { ReactNode } from 'react'
import { cn } from '#nubols/lib/utils'
import { Tooltip, TooltipContent, TooltipTrigger } from '#nubols/components/ui/tooltip'

/*
 * The panel above the composer (running terminals, the queue, an approval)
 * shares one set of styles so its parts read as one surface:
 *   heading  11px, muted, medium
 *   row      32px tall, text 13px secondary; a 14px muted icon first
 *   meta     11px muted, tabular (times, "Next")
 *   actions  28px icon buttons with a tooltip
 * Rows sit 16px from the left edge; actions end 8px from the right, so an
 * action's glyph is as far from the side as the first row's is from the top.
 */

export const panelIconSize = 14

export function PanelHeading({ children }: { children: ReactNode }) {
  return <p className="px-4 pb-0.5 pt-1 text-[11px] font-medium text-[var(--color-text-muted)]">{children}</p>
}

/** One line of the panel. With `onClick` the whole row is a button (a choice). */
export function PanelRow({ icon, children, meta, actions, className, onClick }: {
  icon?: ReactNode
  children: ReactNode
  meta?: ReactNode
  actions?: ReactNode
  className?: string
  onClick?: () => void
}) {
  const content = (
    <>
      {icon && <span className="grid size-[14px] shrink-0 place-items-center text-[var(--color-text-muted)]" aria-hidden>{icon}</span>}
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      {meta && <span className="shrink-0 text-[11px] tabular-nums text-[var(--color-text-muted)]">{meta}</span>}
      {actions && <span className="flex shrink-0 items-center">{actions}</span>}
    </>
  )
  const classes = cn('flex min-h-8 min-w-0 items-center gap-2.5 pl-4 pr-2 text-[13px] text-[var(--color-text-secondary)]', className)
  return onClick
    ? <button type="button" onClick={onClick} className={cn(classes, 'w-full text-left transition-colors hover:bg-white/[0.05] hover:text-[var(--color-text-primary)]')}>{content}</button>
    : <div className={classes}>{content}</div>
}

/** Text that truncates inside a row. */
export function PanelText({ children, title, mono = false, muted = false }: {
  children: ReactNode
  title?: string
  mono?: boolean
  muted?: boolean
}) {
  return (
    <span title={title} className={cn('min-w-0 truncate', mono && 'font-mono text-[12px]',
      muted ? 'shrink-0 text-[var(--color-text-muted)]' : 'flex-1')}>
      {children}
    </span>
  )
}

/** A row action: an icon with its name in a tooltip. Needs a TooltipProvider above it. */
export function PanelIconButton({ label, onClick, disabled, children }: {
  label: string
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" onClick={onClick} disabled={disabled} aria-label={label}
          className="grid size-7 place-items-center rounded-md text-[var(--color-text-muted)] transition-colors hover:bg-white/[0.07] hover:text-[var(--color-text-primary)] disabled:pointer-events-none disabled:opacity-50">
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/** A labelled panel button: `primary` is the expected answer, the rest are quiet. */
export function PanelButton({ tone = 'quiet', onClick, children }: {
  tone?: 'primary' | 'quiet' | 'danger'
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button type="button" onClick={onClick}
      className={cn('flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[12px] font-medium transition-colors',
        tone === 'primary'
          ? 'bg-[var(--color-text-primary)] text-[var(--color-surface-page)] hover:opacity-90'
          : 'text-[var(--color-text-secondary)] hover:bg-white/[0.07] hover:text-[var(--color-text-primary)]',
        tone === 'danger' && 'hover:bg-[var(--color-status-danger-surface)] hover:text-[var(--color-status-danger)]')}>
      {children}
    </button>
  )
}
