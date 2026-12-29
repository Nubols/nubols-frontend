import type { ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '#nubols/components/ui/button'
import { SettingsPage } from '#nubols/components/ui/settings-layout'
import { cn } from '#nubols/lib/utils'

/** The settings group of Machines and Remote controls, in every app. */
export const CONNECT_GROUP = 'Connect'

export interface MachineItem {
  id: string
  label: string
  icon: ReactNode
  /** Said beside its name: "Current", "Not connected". */
  note?: string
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
  const row = (item: MachineItem) => (
    <Button key={item.id} variant="ghost" aria-pressed={selected === item.id} onClick={() => onSelect(item.id)}
      className={cn('w-full justify-start gap-2 [&_svg]:size-[15px]', selected === item.id && 'bg-[var(--color-surface-selected)] text-[var(--color-text-primary)]')}>
      {item.icon}<span className="truncate">{item.label}</span>
      {item.note && <span className="ml-auto shrink-0 text-ui-xs text-[var(--color-text-muted)]">{item.note}</span>}
    </Button>
  )
  return (
    <SettingsPage title="Machines" description="Where Nubols runs. Each session stays on the machine it was started on.">
      <fieldset disabled={disabled} className="grid min-w-0 gap-4 pt-1 disabled:opacity-60 sm:grid-cols-[38%_1fr] sm:gap-3">
        <nav aria-label="Machines" className="space-y-1 overflow-y-auto sm:max-h-96">
          {machines.map(row)}
          {row({ id: 'add', label: 'Add machine', icon: <Plus /> })}
          {notice}
        </nav>
        <div className="min-w-0 space-y-4 border-t border-[var(--color-border-subtle)] pt-4 text-ui-sm leading-5 text-[var(--color-text-muted)] sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0">
          {children}
        </div>
      </fieldset>
    </SettingsPage>
  )
}
