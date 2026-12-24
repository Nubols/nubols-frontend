import { Trash2 } from 'lucide-react'
import { cn } from '#nubols/lib/utils'
import { ConfirmPopover } from '../ui/confirm-popover'
import { IconButton } from '../ui/button'
import { formatName } from './formatName'

const quiet = 'hover:bg-[var(--color-status-danger-surface-muted)] hover:text-[var(--color-status-danger)] aria-expanded:bg-[var(--color-status-danger-surface-muted)] aria-expanded:text-[var(--color-status-danger)]'
// Solid like the Close button it stands beside, in red. The light theme darkens text-white.
const solid = 'bg-[#dc2626] text-[#fff] hover:bg-[#b91c1c] hover:text-[#fff] aria-expanded:bg-[#b91c1c]'

/** The bin on an agent's card (compact) and in its editor. It asks before it deletes. */
export function AgentDeleteButton({ name, onDelete, size, className }: { name: string; onDelete: () => void; size?: 'compact'; className?: string }) {
  return (
    <ConfirmPopover tooltip="Delete agent" title={`Delete ${formatName(name)}?`} onConfirm={onDelete} side="bottom" align="end"
      description="Removes its instructions and settings. Chats that use it are kept and change to Default."
      trigger={<IconButton variant="ghost" size={size} label={`Delete ${formatName(name)}`}
        className={cn(size === 'compact' ? quiet : solid, className)}>
        <Trash2 size={size === 'compact' ? 14 : 16} />
      </IconButton>} />
  )
}
