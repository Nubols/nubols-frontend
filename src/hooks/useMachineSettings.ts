import { useCallback, useEffect, useState } from 'react'
import { fetchAgents, fetchModels, fetchRuntimeDefaults, fetchWorkspaceRoot, saveRuntimeDefaults, type AgentInfo, type ModelCatalog, type ModelInfo, type RuntimeDefaults } from '#nubols/lib/api'
import { fetchPhoneAccess } from '#nubols/lib/phoneAccess'
import { configuredModels, unavailableProviders } from '#nubols/lib/providerConfigurationContext'
import type { RuntimeTransport } from '#nubols/runtime/transport'

const POLL_MS = 3000

/**
 * This computer's own remote controls, while Settings is open: whether its
 * runtime has them (an older one does not), and whether a device waits for an
 * answer. Their page asks by itself, so nothing is asked `paused` for it.
 */
export function useRemoteControls(transport: RuntimeTransport | null, paused: boolean) {
  const [state, setState] = useState<{ of: RuntimeTransport; waiting: boolean } | null>(null)
  useEffect(() => {
    if (!transport || paused) return
    let live = true
    let timer = 0
    const ask = () => void fetchPhoneAccess(transport).then(access => {
      if (!live) return
      setState({ of: transport, waiting: Boolean(access.request) })
      // While it is off nobody can ask, and it is turned on in its page.
      if (access.on) timer = window.setTimeout(ask, POLL_MS)
    }).catch(() => { /* offline or older: its page is not offered */ })
    ask()
    return () => { live = false; window.clearTimeout(timer) }
  }, [transport, paused])
  const known = state !== null && state.of === transport
  return { available: known, waiting: known && state.waiting && !paused }
}

/** What General and Models show of a machine that is not the one in use. */
export function useMachineSettings(transport: RuntimeTransport) {
  const [models, setModels] = useState<ModelInfo[]>([])
  const [unavailable, setUnavailable] = useState<ReadonlyMap<string, string>>(() => new Map())
  const [agents, setAgents] = useState<AgentInfo[]>([])
  const [defaults, setDefaults] = useState<RuntimeDefaults | null>(null)
  const [folder, setFolder] = useState<string>()
  const [error, setError] = useState('')
  const showModels = useCallback((catalog: ModelCatalog) => {
    setModels(configuredModels(catalog))
    setUnavailable(unavailableProviders(catalog))
  }, [])
  const refreshModels = useCallback(async () => showModels(await fetchModels(transport)), [transport, showModels])
  useEffect(() => {
    let live = true
    void fetchModels(transport).then(catalog => { if (live) showModels(catalog) }).catch(() => { /* offline: said in place of the page */ })
    void fetchAgents(transport).then(next => { if (live) setAgents(next) }).catch(() => {})
    void fetchRuntimeDefaults(transport).then(next => { if (live) setDefaults(next) }).catch(() => {})
    void fetchWorkspaceRoot(transport).then(next => { if (live) setFolder(next) }).catch(() => {})
    return () => { live = false }
  }, [transport, showModels])
  const save = useCallback(async (changes: RuntimeDefaults) => {
    setError('')
    try {
      const saved = await saveRuntimeDefaults(changes, transport)
      setDefaults(before => ({ ...before, ...saved }))
      if (changes.model || changes.reasoning_effort) setAgents(await fetchAgents(transport))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save this setting.')
    }
  }, [transport])
  return { models, unavailable, refreshModels, agents, defaults, folder, save, error }
}
