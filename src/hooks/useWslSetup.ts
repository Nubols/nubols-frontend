import { useEffect, useState } from 'react'
import { fetchAgents, fetchModels, type AgentInfo, type ModelInfo } from '#nubols/lib/api'
import { configuredModels } from '#nubols/lib/providerConfigurationContext'
import type { RuntimeTransport } from '#nubols/runtime/transport'

export interface WslSetup { models: ModelInfo[]; agents: AgentInfo[]; defaultModel: string }

/** The models and agents Nubols has inside a WSL distribution; nothing until they are read. */
export function useWslSetup(transport: RuntimeTransport, distro: string | undefined): WslSetup | undefined {
  const [read, setRead] = useState<{ distro: string; setup: WslSetup }>()
  useEffect(() => {
    if (!distro) return
    let live = true
    void Promise.all([fetchModels(transport, distro), fetchAgents(transport, distro)]).then(([catalog, agents]) => {
      if (live) setRead({ distro, setup: { models: configuredModels(catalog), agents, defaultModel: catalog.default_model ?? '' } })
    }).catch(() => { /* the session's own request says why */ })
    return () => { live = false }
  }, [transport, distro])
  return distro && read?.distro === distro ? read.setup : undefined
}
