import { Trash2 } from 'lucide-react'
import { cn } from '#nubols/lib/utils'
import { ConfirmPopover } from '../ui/confirm-popover'
import { IconButton } from '../ui/button'
import { formatName } from './formatName'

/** The bin on an agent's card and in its editor. It asks before it deletes. */
export function AgentDeleteButton({ name, onDelete, size, className }: { name: string; onDelete: () => void; size?: 'compact'; className?: string }) {
  return (
    <ConfirmPopover tooltip="Delete agent" title={`Delete ${formatName(name)}?`} onConfirm={onDelete} side="bottom" align="end"
      description="Removes its instructions and settings. Chats that use it are kept and change to Default."
      trigger={<IconButton variant="ghost" size={size} label={`Delete ${formatName(name)}`}
        className={cn('hover:bg-[var(--color-status-danger-surface-muted)] hover:text-[var(--color-status-danger)] aria-expanded:bg-[var(--color-status-danger-surface-muted)] aria-expanded:text-[var(--color-status-danger)]', className)}>
        <Trash2 size={size === 'compact' ? 14 : 16} />
      </IconButton>} />
  )
}
