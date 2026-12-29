import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchAgents, fetchChats, fetchMcps, fetchModels, fetchRuntimeDefaults, fetchWorkspaceRoot, saveRuntimeDefaults, type AgentInfo, type McpInfo, type ModelCatalog, type RuntimeDefaults } from '#nubols/lib/api'
import { fetchPhoneAccess, lastPhoneAccess } from '#nubols/lib/phoneAccess'
import { configuredModels, unavailableProviders } from '#nubols/lib/providerConfigurationContext'
import { AGENTS_KEY, DEFAULTS_KEY, FOLDER_KEY, isAgentList, isDefaults, isFolder, isModelCatalog, MODELS_KEY, preloadMachineSettings } from '#nubols/lib/machineSettings'
import { preloadProviders } from '#nubols/lib/providerStatus'
import type { SettingsMachine } from '#nubols/components/workspace/SettingsMachines'
import { useOnline } from './useConnection'
import { useListedMachines } from './useListedMachines'
import { useRemembered } from './useRemembered'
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
  return { available: known || Boolean(transport && lastPhoneAccess(transport)), waiting: known && state.waiting && !paused }
}

/** What Agents and Capabilities show of a machine that is not the one in use. */
export function useMachineCatalog(transport: RuntimeTransport) {
  const [catalog, setCatalog] = useRemembered<ModelCatalog | null, ModelCatalog>(transport, MODELS_KEY, null, isModelCatalog)
  const [saved, setAgents] = useRemembered<AgentInfo[] | null, AgentInfo[]>(transport, AGENTS_KEY, null, isAgentList)
  const [mcps, setMcps] = useState<McpInfo[]>([])
  const [chatFolders, setChatFolders] = useState<Array<string | undefined>>([])
  const [folder, setFolder] = useRemembered<string | undefined, string>(transport, FOLDER_KEY, undefined, isFolder)
  const [failed, setFailed] = useState(false)
  const refreshAgents = useCallback(async () => { setAgents(await fetchAgents(transport)) }, [transport, setAgents])
  const refreshMcps = useCallback(async () => { setMcps(await fetchMcps(transport)) }, [transport])
  const refreshModels = useCallback(() => { void fetchModels(transport).then(setCatalog).catch(() => {}) }, [transport, setCatalog])
  useEffect(() => {
    let live = true
    void fetchAgents(transport).then(next => { if (live) { setAgents(next); setFailed(false) } }).catch(() => { if (live) setFailed(true) })
    void fetchModels(transport).then(next => { if (live) setCatalog(next) }).catch(() => {})
    void fetchMcps(transport).then(next => { if (live) setMcps(next) }).catch(() => { /* a remote control only gets them with the capabilities */ })
    void fetchChats(transport).then(next => { if (live) setChatFolders(next.map(chat => chat.cwd)) }).catch(() => {})
    void fetchWorkspaceRoot(transport).then(next => { if (live) setFolder(next) }).catch(() => {})
    return () => { live = false }
  }, [transport, setAgents, setCatalog, setFolder])
  const models = useMemo(() => catalog ? configuredModels(catalog) : [], [catalog])
  const unavailable = useMemo(() => catalog ? unavailableProviders(catalog) : new Map<string, string>(), [catalog])
  const agents = useMemo(() => saved?.map(agent => agent.name === 'Default' && !agent.model
    ? { ...agent, model: catalog?.default_model || undefined } : agent) ?? null, [saved, catalog])
  return { agents, models, unavailable, mcps, chatFolders, folder, failed, refreshAgents, refreshMcps, refreshModels }
}

/** What General and Sessions show of a machine that is not the one in use. */
export function useMachineSettings(transport: RuntimeTransport) {
  const [catalog, setCatalog] = useRemembered<ModelCatalog | null, ModelCatalog>(transport, MODELS_KEY, null, isModelCatalog)
  const [agents, setAgents] = useRemembered<AgentInfo[] | null, AgentInfo[]>(transport, AGENTS_KEY, null, isAgentList)
  const [defaults, setDefaults] = useRemembered<RuntimeDefaults | null, RuntimeDefaults>(transport, DEFAULTS_KEY, null, isDefaults)
  const [folder, setFolder] = useRemembered<string | undefined, string>(transport, FOLDER_KEY, undefined, isFolder)
  /** All answered, also those that failed: nothing more to wait for. */
  const [asked, setAsked] = useState(false)
  const [error, setError] = useState('')
  const refreshModels = useCallback(async () => setCatalog(await fetchModels(transport)), [transport, setCatalog])
  useEffect(() => {
    let live = true
    void Promise.allSettled([
      fetchModels(transport).then(next => { if (live) setCatalog(next) }),
      fetchAgents(transport).then(next => { if (live) setAgents(next) }),
      fetchRuntimeDefaults(transport).then(next => { if (live) setDefaults(next) }),
      fetchWorkspaceRoot(transport).then(next => { if (live) setFolder(next) }),
    ]).then(() => { if (live) setAsked(true) })
    return () => { live = false }
  }, [transport, setCatalog, setAgents, setDefaults, setFolder])
  const save = useCallback(async (changes: RuntimeDefaults) => {
    setError('')
    try {
      const saved = await saveRuntimeDefaults(changes, transport)
      setDefaults({ ...defaults, ...saved })
      if (changes.model || changes.reasoning_effort) setAgents(await fetchAgents(transport))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save this setting.')
    }
  }, [transport, defaults, setDefaults, setAgents])
  const models = useMemo(() => catalog ? configuredModels(catalog) : [], [catalog])
  const unavailable = useMemo(() => catalog ? unavailableProviders(catalog) : new Map<string, string>(), [catalog])
  return { models, unavailable, refreshModels, agents: agents ?? [], defaults, folder, save, error, loading: !asked && !(catalog && agents && defaults) }
}

/**
 * Loads what the other machines' pages show, once each can be reached and
 * again when Settings opens, so that choosing one shows it at once.
 */
export function usePreloadedMachines(listed: SettingsMachine[], current: string | undefined, settingsOpen: boolean) {
  const machines = useListedMachines(listed)
  const online = useOnline(machines.map(machine => machine.id))
  useEffect(() => {
    const reachable = online.split('\n')
    for (const machine of machines) {
      if (machine.id === current || !reachable.includes(machine.id)) continue
      void preloadMachineSettings(machine.transport, !settingsOpen)
      if (!machine.locked) void preloadProviders(machine.transport, !settingsOpen)
      machine.preload?.(!settingsOpen)
    }
  }, [machines, online, current, settingsOpen])
}
