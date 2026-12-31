import { useEffect, useState } from 'react'
import { fetchRuntimeCapabilities } from '#nubols/lib/api'
import { wslPlace } from '#nubols/lib/wslFolder'
import type { RuntimeTransport } from '#nubols/runtime/transport'

/**
 * Where a runtime's commands run, for Windows computers, on which that is not
 * plain: "Windows", or the WSL distribution. Nothing elsewhere.
 */
export function runtimePlace(capabilities: unknown): string | undefined {
  const host = (capabilities as { host?: { os?: unknown; wsl?: unknown } } | null)?.host
  if (host?.os === 'windows') return 'Windows'
  return typeof host?.wsl === 'string' && host.wsl ? wslPlace(host.wsl) : undefined
}

/** The WSL distributions whose folders this runtime can also use, the default one first. */
export function runtimeDistributions(capabilities: unknown): string[] {
  const names = (capabilities as { host?: { distributions?: unknown } } | null)?.host?.distributions
  return Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string' && name !== '') : NONE
}

export interface RuntimeHost { place?: string; distributions: string[] }
const NONE: string[] = []
const UNKNOWN: RuntimeHost = { distributions: NONE }

// It never changes while a runtime runs, and every transport is for one.
const known = new WeakMap<RuntimeTransport, RuntimeHost>()

/** Asks once the runtime can be reached. */
export function useRuntimeHost(transport: RuntimeTransport | undefined, reachable: boolean): RuntimeHost {
  const [, setRead] = useState(0)
  useEffect(() => {
    if (!transport || !reachable || known.has(transport)) return
    let active = true
    void fetchRuntimeCapabilities(transport).then(capabilities => {
      known.set(transport, { place: runtimePlace(capabilities), distributions: runtimeDistributions(capabilities) })
      if (active) setRead(value => value + 1)
    }).catch(() => { /* asked again when it is reached again */ })
    return () => { active = false }
  }, [transport, reachable])
  return (transport && known.get(transport)) ?? UNKNOWN
}

export const useRuntimePlace = (transport: RuntimeTransport | undefined, reachable: boolean) => useRuntimeHost(transport, reachable).place
