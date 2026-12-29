import { useState, type ComponentPropsWithoutRef, type ReactElement, type ReactNode } from 'react'
import { cn } from '#nubols/lib/utils'
import { Button } from './button'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip'

/** The question a small delete popup asks. It brings its own margin: the popup around it has none (p-0). */
export function ConfirmMessage({ title, children, confirmLabel = 'Delete', onCancel, onConfirm }: {
  title: ReactNode
  children: ReactNode
  confirmLabel?: string
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <div className="space-y-3 p-2" onClick={event => event.stopPropagation()}>
      <div>
        <p className="text-ui-sm font-semibold text-white/90">{title}</p>
        <p className="mt-1 text-ui-xs leading-relaxed text-white/45">{children}</p>
      </div>
      <div className="flex gap-2">
        <Button variant="ghost" size="compact" onClick={onCancel} className="flex-1 text-ui-xs">Cancel</Button>
        <Button variant="danger" size="compact" onClick={onConfirm} className="flex-1 bg-[var(--color-status-danger-surface)] text-ui-xs">{confirmLabel}</Button>
      </div>
    </div>
  )
}

/** A button that asks in a small popup beside it before it deletes. */
export function ConfirmPopover({ trigger, tooltip, title, description, confirmLabel, onConfirm, className, ...position }: {
  trigger: ReactElement
  tooltip?: string
  title: ReactNode
  description: ReactNode
  confirmLabel?: string
  onConfirm: () => void
} & Pick<ComponentPropsWithoutRef<typeof PopoverContent>, 'side' | 'align' | 'className'>) {
  const [open, setOpen] = useState(false)
  const button = <PopoverTrigger asChild>{trigger}</PopoverTrigger>
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {tooltip
        ? <Tooltip open={open ? false : undefined}><TooltipTrigger asChild>{button}</TooltipTrigger><TooltipContent>{tooltip}</TooltipContent></Tooltip>
        : button}
      <PopoverContent collisionPadding={8} className={cn('w-52 min-w-0 p-0', className)} onOpenAutoFocus={event => event.preventDefault()} {...position}>
        <ConfirmMessage title={title} confirmLabel={confirmLabel} onCancel={() => setOpen(false)} onConfirm={() => { setOpen(false); onConfirm() }}>{description}</ConfirmMessage>
      </PopoverContent>
    </Popover>
  )
}
