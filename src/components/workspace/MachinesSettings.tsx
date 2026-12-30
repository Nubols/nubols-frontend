import type { ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '#nubols/components/ui/button'
import { SettingsPage } from '#nubols/components/ui/settings-layout'
import { ConnectionDot } from '#nubols/components/layout/RuntimeSessions'
import { useListedConnection } from '#nubols/hooks/useConnection'
import { cn } from '#nubols/lib/utils'

/** The settings group of Machines and Remote controls, in every app. */
export const CONNECT_GROUP = 'Connect'

export interface MachineItem {
  id: string
  label: string
  icon: ReactNode
  /** Said beside its name: "This machine", "Not connected". */
  note?: string
  /** Its id in the sidebar, whose dot it shows too; null while not connected: a red one. */
  runtime?: string | null
}

function MachineDot({ runtime }: { runtime: string | null }) {
  const connection = useListedConnection(runtime)
  return runtime === null ? <ConnectionDot connection="offline" label="Not connected" /> : <ConnectionDot connection={connection} />
}

/**
 * Settings, Machines: where Nubols runs, on the left; the chosen one's details,
 * or the way to add another, on the right (below, on a phone). Each host fills
 * in the details, since each one reaches machines its own way.
 */
export function MachinesSettings({ machines, selected, onSelect, disabled, notice, children }: {
  machines: MachineItem[]
  /** A machine's id, or 'add'. */
  selected: string
  onSelect: (id: string) => void
  disabled?: boolean
  /** Below the list: why it is not complete. */
  notice?: ReactNode
  children: ReactNode
}) {
  // On a phone the rows sit 6px inside a card with 24px corners, so theirs are 18px.
  const row = (item: MachineItem) => (
    <Button key={item.id} variant="ghost" aria-pressed={selected === item.id} onClick={() => onSelect(item.id)}
      className={cn('mobile-list-control w-full max-sm:rounded-[1.125rem] justify-start gap-2 [&_svg]:size-[15px] max-sm:[&_svg]:size-[18px]', selected === item.id && 'bg-[var(--color-surface-selected)] text-[var(--color-text-primary)]')}>
      {item.icon}<span className="flex min-w-0 items-center gap-1"><span className="truncate">{item.label}</span>{item.runtime !== undefined && <MachineDot runtime={item.runtime} />}</span>
      {item.note && <span className="ml-auto shrink-0 text-ui-xs text-[var(--color-text-muted)]">{item.note}</span>}
    </Button>
  )
  return (
    <SettingsPage title="Machines" description="Where Nubols runs. Each session stays on the machine it was started on.">
      <fieldset disabled={disabled} className="grid min-w-0 gap-4 pt-1 disabled:opacity-60 sm:grid-cols-[38%_1fr] sm:gap-3">
        <nav aria-label="Machines" className="settings-group -m-1 space-y-1 overflow-y-auto p-1 max-sm:m-0 max-sm:!p-1.5 sm:max-h-96">
          {machines.map(row)}
          {row({ id: 'add', label: 'Add machine', icon: <Plus /> })}
          {notice}
        </nav>
        <div className="settings-group min-w-0 space-y-4 border-[var(--color-border-subtle)] text-ui-sm max-sm:py-4 leading-5 text-[var(--color-text-muted)] sm:border-l sm:pl-5">
          {children}
        </div>
      </fieldset>
    </SettingsPage>
  )
}
