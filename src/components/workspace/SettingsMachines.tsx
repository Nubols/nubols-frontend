import { useState, type ReactNode } from 'react'
import { Check, ChevronDown, Server } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '#nubols/components/ui/popover'
import { TooltipProvider } from '#nubols/components/ui/tooltip'
import { menuItemVariants } from '../ui/floating-variants'
import { chooseOption } from '../ui/selection'
import { ConnectionDot } from '#nubols/components/layout/RuntimeSessions'
import { useListedConnection } from '#nubols/hooks/useConnection'
import { cn } from '#nubols/lib/utils'
import type { UsageDataSource } from '../../dashboard/usage'
import type { MachineLook } from '#nubols/lib/machineLook'
import type { RuntimeTransport } from '#nubols/runtime/transport'
import type { ProviderSettingsProps } from './ProviderSettings'

/** A machine whose settings can be seen here, whichever one is in use. */
export interface SettingsMachine {
  /** As in the sidebar. */
  id: string
  label: string
  icon: ReactNode
  transport: RuntimeTransport
  /** local: Nubols runs on this computer, which has its own remote controls. */
  environment: 'local' | 'remote'
  /** Where this device keeps its choices for that machine. */
  preferences?: Pick<Storage, 'getItem' | 'setItem'>
  providerHostServices?: ProviderSettingsProps['providerHostServices']
  /** Its icon, and how to change it from here. */
  look?: MachineLook
  onLook?: (look: MachineLook) => Promise<void> | void
  /** Why its providers and models cannot be changed from this device. */
  locked?: string
  /** More rows of its General page. */
  general?: ReactNode
  /** Its Remote controls page, unless it is the one built in for a local machine. */
  remoteControls?: ReactNode
  /** Its usage, when that is not kept by its own runtime. */
  usage?: UsageDataSource
  /** Loads what its Remote controls page shows, before it is opened. */
  preload?: (onlyMissing: boolean) => void
}

function MachineRow({ machine, selected, onSelect }: { machine: SettingsMachine; selected: boolean; onSelect: () => void }) {
  const connection = useListedConnection(machine.id)
  return <button type="button" role="option" aria-selected={selected} onClick={onSelect} className={cn(menuItemVariants({ selected }), 'justify-between gap-3')}>
    <span className="flex min-w-0 items-center gap-2">
      <span aria-hidden="true" className="shrink-0 text-[var(--color-text-muted)] [&>svg]:size-[15px]">{machine.icon}</span>
      <span className="flex min-w-0 items-center gap-1"><span className="truncate">{machine.label}</span><ConnectionDot connection={connection} /></span>
    </span>
    <Check size={13} className={cn('shrink-0 text-[var(--color-text-primary)]', !selected && 'opacity-0')} />
  </button>
}

/**
 * Beside a page's title: whose settings, agents or chats it shows, and the way
 * to another machine's. `all` offers every machine together, and is shown while
 * there is no `value`.
 */
export function MachineMenu({ machines, value, onChange, of = 'Settings', all }: {
  machines: SettingsMachine[]
  value: SettingsMachine | null
  onChange: (id: string) => void
  of?: string
  all?: () => void
}) {
  const [open, setOpen] = useState(false)
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <button type="button" aria-label={`${of} of ${value?.label ?? 'all machines'}. Choose a machine`} aria-haspopup="listbox" aria-expanded={open}
        className="-my-2 flex h-(--control-height-sm) min-w-0 cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] px-2 text-ui-md font-medium text-[var(--color-status-info)] outline-none transition-colors hover:bg-[var(--color-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--color-status-info)]">
        <span aria-hidden="true" className="shrink-0 [&>svg]:size-[15px]">{value?.icon ?? <Server />}</span>
        <span className="truncate">{value?.label ?? 'All machines'}</span>
        <ChevronDown size={13} aria-hidden="true" className={cn('shrink-0 transition-transform duration-[var(--motion-duration-fast)]', open && 'rotate-180')} />
      </button>
    </PopoverTrigger>
    <PopoverContent side="bottom" align="start" className="w-56">
      <TooltipProvider delayDuration={350}><div role="listbox" aria-label="Machine">
        {all && <button type="button" role="option" aria-selected={!value} className={cn(menuItemVariants({ selected: !value }), 'justify-between gap-3')}
          onClick={() => chooseOption({ selected: !value, select: all, close: () => setOpen(false) })}>
          <span className="flex min-w-0 items-center gap-2"><Server size={15} aria-hidden="true" className="shrink-0 text-[var(--color-text-muted)]" /><span className="truncate">All machines</span></span>
          <Check size={13} className={cn('shrink-0 text-[var(--color-text-primary)]', value && 'opacity-0')} />
        </button>}
        {machines.map(machine => <MachineRow key={machine.id} machine={machine} selected={machine.id === value?.id}
          onSelect={() => chooseOption({ selected: machine.id === value?.id, select: () => onChange(machine.id), close: () => setOpen(false) })} />)}
      </div></TooltipProvider>
    </PopoverContent>
  </Popover>
}
