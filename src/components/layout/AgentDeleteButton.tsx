import { Trash2 } from 'lucide-react'
import { cn } from '#nubols/lib/utils'
import { ConfirmPopover } from '../ui/confirm-popover'
import { Button, IconButton } from '../ui/button'
import { formatName } from './formatName'

const quiet = 'hover:bg-[var(--color-status-danger-surface-muted)] hover:text-[var(--color-status-danger)] aria-expanded:bg-[var(--color-status-danger-surface-muted)] aria-expanded:text-[var(--color-status-danger)]'
// Filled like the Close button it stands beside, in the soft red of the app's other delete buttons.
const filled = 'bg-[var(--color-status-danger-surface)] text-[var(--color-status-danger)] hover:bg-[var(--color-status-danger-surface-strong)] hover:text-[var(--color-status-danger-strong)] aria-expanded:bg-[var(--color-status-danger-surface-strong)]'

/** The bin on an agent's card (compact) and in its editor, with words at the end of a phone's. It asks before it deletes. */
export function AgentDeleteButton({ name, onDelete, size, className }: { name: string; onDelete: () => void; size?: 'compact' | 'words'; className?: string }) {
  return (
    <ConfirmPopover tooltip={size === 'words' ? undefined : 'Delete agent'} title={`Delete ${formatName(name)}?`} onConfirm={onDelete} side={size === 'words' ? 'top' : 'bottom'} align={size === 'words' ? 'start' : 'end'}
      description="Removes its instructions and settings. Chats that use it are kept and change to Default."
      trigger={size === 'words' ? <Button variant="danger" className={cn('gap-1.5', className)}><Trash2 size={13} />Delete agent</Button> : <IconButton variant="ghost" size={size} label={`Delete ${formatName(name)}`}
        className={cn(size === 'compact' ? quiet : filled, className)}>
        <Trash2 size={size === 'compact' ? 14 : 16} />
      </IconButton>} />
  )
}
