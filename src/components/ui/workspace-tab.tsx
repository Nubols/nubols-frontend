import { X } from 'lucide-react'
import { TabsTrigger } from '#nubols/components/ui/tabs'
import { cn } from '#nubols/lib/utils'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './tooltip'

export function WorkspaceTab({
  value,
  label,
  fullPath,
  selected,
  onClose,
  className,
  showTooltip = true,
  filePath,
}: {
  value: string
  label: string
  fullPath?: string
  selected: boolean
  onClose?: () => void
  className?: string
  showTooltip?: boolean
  /** The workspace file the tab shows, for the file menu. */
  filePath?: string
}) {
  const trigger = <TabsTrigger
    value={value}
    style={{ cursor: selected ? 'default' : 'pointer' }}
    className={cn(
      'h-full min-w-0 truncate text-xs text-[var(--color-text-muted)] hover:bg-transparent hover:text-[var(--color-text-primary)] group-hover/workspace-tab:text-[var(--color-text-primary)] aria-selected:text-[var(--color-text-primary)] data-[state=active]:!bg-transparent data-[state=active]:!cursor-default',
      onClose ? 'flex-1 pl-3 pr-0' : 'px-4',
    )}
  ><span className="min-w-0 truncate">{label}</span></TabsTrigger>
  return (
    <div
      role="presentation"
      data-file-path={filePath}
      className={cn(
        'group/workspace-tab flex h-full min-w-0 shrink-0 items-stretch border-r border-[var(--color-border-subtle)]',
        selected && 'bg-[var(--color-surface-sidebar)]',
        !selected && 'hover:bg-[var(--color-surface-hover)]',
        className,
      )}
    >
      {showTooltip ? <TooltipProvider delayDuration={300}>
        <Tooltip>
          <TooltipTrigger asChild>
            {trigger}
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-[min(32rem,90vw)] break-all font-mono text-ui-xs">{fullPath ?? value}</TooltipContent>
        </Tooltip>
      </TooltipProvider> : trigger}
      {onClose && (
        <button
          type="button"
          aria-label={`Close ${label}`}
          onClick={onClose}
          className={cn(
            'ml-1.5 mr-2 grid size-5 shrink-0 cursor-pointer place-items-center self-center rounded-full text-[var(--color-text-disabled)] transition-colors hover:text-[var(--color-text-primary)]',
            selected ? 'hover:bg-[var(--color-surface-sidebar)]' : 'hover:bg-[var(--color-surface-hover)]',
          )}
        >
          <X size={12} />
        </button>
      )}
    </div>
  )
}
