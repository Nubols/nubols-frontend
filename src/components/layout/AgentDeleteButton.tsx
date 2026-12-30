import { Trash2 } from 'lucide-react'
import { cn } from '#nubols/lib/utils'
import { ConfirmPopover } from '../ui/confirm-popover'
import { IconButton } from '../ui/button'
import { formatName } from './formatName'

const quiet = 'hover:bg-[var(--color-status-danger-surface-muted)] hover:text-[var(--color-status-danger)] aria-expanded:bg-[var(--color-status-danger-surface-muted)] aria-expanded:text-[var(--color-status-danger)]'
// Filled like the Close button it stands beside, in the soft red of the app's other delete buttons.
const filled = 'bg-[var(--color-status-danger-surface)] text-[var(--color-status-danger)] hover:bg-[var(--color-status-danger-surface-strong)] hover:text-[var(--color-status-danger-strong)] aria-expanded:bg-[var(--color-status-danger-surface-strong)]'

export const DELETE_NOTE = 'Removes its instructions and settings. Chats that use it are kept and change to Default.'

/** The bin on an agent's card (compact) and in its editor. It asks before it deletes. */
export function AgentDeleteButton({ name, onDelete, size, className }: { name: string; onDelete: () => void; size?: 'compact'; className?: string }) {
  return (
    <ConfirmPopover tooltip="Delete agent" title={`Delete ${formatName(name)}?`} onConfirm={onDelete} side="bottom" align="end"
      description={DELETE_NOTE}
      trigger={<IconButton variant="ghost" size={size} label={`Delete ${formatName(name)}`}
        className={cn(size === 'compact' ? quiet : filled, className)}>
        <Trash2 size={size === 'compact' ? 14 : 16} />
      </IconButton>} />
  )
}
