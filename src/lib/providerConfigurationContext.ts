import { createContext } from 'react'
import type { ModelCatalog, ModelInfo } from './api'

export const ProviderConfigurationContext = createContext<(() => void) | null>(null)

/**
 * True until the runtime's model catalog has answered once. An empty model
 * list then means "not known yet", not "no provider configured".
 */
export const ModelCatalogPendingContext = createContext(false)

/** Providers whose models cannot be used now, by ID, each with why. */
export const UnavailableProvidersContext = createContext<{ reasons: ReadonlyMap<string, string>; refresh: () => void }>({ reasons: new Map(), refresh: () => {} })

/** The catalog's models that can be chosen: those of the providers set up there. */
export function configuredModels({ providers, models }: Pick<ModelCatalog, 'providers' | 'models'>): ModelInfo[] {
  const configured = providers && new Set(providers.filter(provider => provider.configured).map(provider => provider.id))
  return models.filter(model => !configured || !model.provider || configured.has(model.provider))
}

/** Why a catalog's providers offer no models: a local server that is off, or no account. */
export function unavailableProviders({ providers = [], models }: Pick<ModelCatalog, 'providers' | 'models'>): Map<string, string> {
  const listed = new Set(models.map(model => model.provider))
  return new Map(providers.flatMap(({ id, display_name, type, configured }) => {
    const name = display_name || id
    if (!configured) return [[id, id === 'ollama' ? 'Ollama is not running' : `${name} is not connected`] as const]
    return type === 'custom' && !listed.has(id) ? [[id, `${name} is not answering`] as const] : []
  }))
}

/**
 * The runtime's model catalog, for views (the usage dashboard) that show
 * catalog names (Claude Opus 5.5) instead of model IDs. Empty outside a
 * workspace; callers then fall back to a tidied ID.
 */
export const ModelCatalogContext = createContext<readonly ModelInfo[]>([])
