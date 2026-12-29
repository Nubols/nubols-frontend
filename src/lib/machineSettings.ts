import { fetchAgents, fetchModels, fetchRuntimeDefaults, fetchWorkspaceRoot, type AgentInfo, type ModelCatalog, type RuntimeDefaults } from './api'
import { recall, remember } from './remembered'
import type { RuntimeTransport } from '#nubols/runtime/transport'

/** What the pages of a machine that is not in use start with, as last known. */
export const MODELS_KEY = 'machine-models'
export const AGENTS_KEY = 'machine-agents'
export const DEFAULTS_KEY = 'machine-defaults'
export const FOLDER_KEY = 'workspace-folder'

export const isModelCatalog = (value: unknown): value is ModelCatalog => typeof value === 'object' && value !== null
export const isAgentList = (value: unknown): value is AgentInfo[] => Array.isArray(value)
export const isDefaults = (value: unknown): value is RuntimeDefaults => typeof value === 'object' && value !== null
export const isFolder = (value: unknown): value is string => typeof value === 'string'

/** Loads it before the pages are opened, so that they show at once. A failure is left for the page to say. */
export async function preloadMachineSettings(transport: RuntimeTransport, onlyMissing: boolean): Promise<void> {
  const load = async (key: string, known: (value: unknown) => value is unknown, fetch: () => Promise<unknown>) => {
    if (onlyMissing && recall(transport, key, known) !== undefined) return
    const value = await fetch()
    if (known(value)) remember(transport, key, value)
  }
  await Promise.allSettled([
    load(MODELS_KEY, isModelCatalog, () => fetchModels(transport)),
    load(AGENTS_KEY, isAgentList, () => fetchAgents(transport)),
    load(DEFAULTS_KEY, isDefaults, () => fetchRuntimeDefaults(transport)),
    load(FOLDER_KEY, isFolder, () => fetchWorkspaceRoot(transport)),
  ])
}
