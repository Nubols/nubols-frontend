import { createContext } from 'react'
import type { ModelInfo } from './api'

export const ProviderConfigurationContext = createContext<(() => void) | null>(null)

/**
 * True until the runtime's model catalog has answered once. An empty model
 * list then means "not known yet", not "no provider configured".
 */
export const ModelCatalogPendingContext = createContext(false)

/**
 * The runtime's model catalog, for views (the usage dashboard) that show
 * catalog names (Claude Opus 5.5) instead of model IDs. Empty outside a
 * workspace; callers then fall back to a tidied ID.
 */
export const ModelCatalogContext = createContext<readonly ModelInfo[]>([])
