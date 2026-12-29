import { useMemo, useState } from 'react'
import { AgentsView } from '#nubols/components/layout/AgentsView'
import { ConnectionsView } from '#nubols/components/layout/ConnectionsView'
import { useListedConnection } from '#nubols/hooks/useConnection'
import { useMachineCatalog } from '#nubols/hooks/useMachineSettings'
import { inheritedEffort } from '#nubols/lib/inheritedDefaults'
import { ModelCatalogContext, ProviderConfigurationContext, UnavailableProvidersContext } from '#nubols/lib/providerConfigurationContext'
import { MachineMenu, type SettingsMachine } from './SettingsMachines'

interface Choice { machines: SettingsMachine[]; current: SettingsMachine }

/** Opens on the machine in use; looking at another one's does not move the chat. */
function useChosenMachine({ machines, current }: Choice, of: string) {
  const [id, setId] = useState(current.id)
  const machine = machines.find(item => item.id === id) ?? current
  const menu = machines.length > 1 ? <MachineMenu of={of} machines={machines} value={machine} onChange={setId} /> : undefined
  return { machine, menu }
}

const lockedText = (machine: SettingsMachine, what: string) =>
  machine.locked && `Change these on ${machine.label} itself, in ${what}. A remote control can use them but not change them.`

/** The Agents page, of the machine in use (`own`) or another one. */
export function MachineAgents({ own, onConfigureProvider, ...choice }: Choice & {
  own: Omit<React.ComponentProps<typeof AgentsView>, 'machineMenu' | 'locked'>
  onConfigureProvider: (machine: string) => void
}) {
  const { machine, menu } = useChosenMachine(choice, 'Agents')
  if (machine === choice.current) return <AgentsView {...own} machineMenu={menu} locked={lockedText(machine, 'Agents')} />
  return <OtherAgents key={machine.id} machine={machine} menu={menu} onConfigureProvider={() => onConfigureProvider(machine.id)} />
}

function OtherAgents({ machine, menu, onConfigureProvider }: { machine: SettingsMachine; menu: React.ReactNode; onConfigureProvider: () => void }) {
  const { agents, models, unavailable, mcps, refreshAgents, refreshModels, failed } = useMachineCatalog(machine.transport)
  const unreachable = useUnreachable(machine, failed && !agents)
  const availability = useMemo(() => ({ reasons: unavailable, refresh: refreshModels }), [unavailable, refreshModels])
  const effort = inheritedEffort(agents ?? [], 'configurer')
  return <ProviderConfigurationContext.Provider value={onConfigureProvider}>
    <ModelCatalogContext.Provider value={models}>
      <UnavailableProvidersContext.Provider value={availability}>
        <AgentsView owner={machine.transport} machineMenu={menu} locked={lockedText(machine, 'Agents')} unreachable={unreachable}
          agents={agents ?? []} agentsLoading={!agents} mcps={mcps} onRefreshAgents={refreshAgents} models={models}
          model="" modelOverride={null} inheritedModel="" onSwitchModel={() => {}}
          reasoningEffort={effort} reasoningEffortOverride={null} inheritedReasoningEffort={effort} onSwitchReasoningEffort={() => {}} />
      </UnavailableProvidersContext.Provider>
    </ModelCatalogContext.Provider>
  </ProviderConfigurationContext.Provider>
}

/** The Capabilities page, of the machine in use (`own`) or another one. */
export function MachineCapabilities({ own, ...choice }: Choice & {
  own: Omit<React.ComponentProps<typeof ConnectionsView>, 'machineMenu' | 'locked'>
}) {
  const { machine, menu } = useChosenMachine(choice, 'Capabilities')
  if (machine === choice.current) return <ConnectionsView {...own} machineMenu={menu} locked={lockedText(machine, 'Capabilities')} />
  return <OtherCapabilities key={machine.id} machine={machine} menu={menu} />
}

function OtherCapabilities({ machine, menu }: { machine: SettingsMachine; menu: React.ReactNode }) {
  const { mcps, refreshMcps, chatFolders, folder, failed } = useMachineCatalog(machine.transport)
  const unreachable = useUnreachable(machine, failed)
  return <ConnectionsView owner={machine.transport} machineMenu={menu} locked={lockedText(machine, 'Capabilities')} unreachable={unreachable}
    mcps={mcps} onRefresh={refreshMcps} chatFolders={chatFolders} runtimeFolder={folder} canBrowse={machine.environment === 'local'} />
}

function useUnreachable(machine: SettingsMachine, failed: boolean) {
  return useListedConnection(machine.id) === 'offline' || failed ? `Can’t reach ${machine.label}. Check that it’s on and awake.` : undefined
}
