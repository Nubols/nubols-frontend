import { useEffect, useState } from 'react'
import { fetchModels, type ModelInfo } from '#nubols/lib/api'
import { configuredModels } from '#nubols/lib/providerConfigurationContext'
import type { RuntimeTransport } from '#nubols/runtime/transport'

export interface WslSetup { models: ModelInfo[]; defaultModel: string }

/**
 * The models a WSL distribution can use, as Claude Code signs in there on its own;
 * nothing until they are read. Asking starts WSL: `opening` until it answers.
 */
export function useWslSetup(transport: RuntimeTransport, distro: string | undefined): { setup?: WslSetup; opening: boolean } {
  const [read, setRead] = useState<{ distro: string; setup?: WslSetup }>()
  useEffect(() => {
    if (!distro) return
    let live = true
    void fetchModels(transport, distro).then(catalog => {
      if (live) setRead({ distro, setup: { models: configuredModels(catalog), defaultModel: catalog.default_model ?? '' } })
    }).catch(() => {
      // The session's own request says why.
      if (live) setRead({ distro })
    })
    return () => { live = false }
  }, [transport, distro])
  const known = distro && read?.distro === distro ? read : undefined
  return { setup: known?.setup, opening: Boolean(distro) && !known }
}
