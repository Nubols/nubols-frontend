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

/** The WSL distributions whose folders this runtime can also use, the chosen one first. */
export function runtimeDistributions(capabilities: unknown): string[] {
  const names = (capabilities as { host?: { distributions?: unknown } } | null)?.host?.distributions
  return Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string' && name !== '') : NONE
}

/** Which sessions go to WSL: those in its folders, none, or all. */
export type RuntimeMode = 'folder' | 'windows' | 'wsl'
export function runtimeMode(capabilities: unknown): RuntimeMode {
  const mode = (capabilities as { host?: { mode?: unknown } } | null)?.host?.mode
  return mode === 'windows' || mode === 'wsl' ? mode : 'folder'
}

/** Why Sandbox cannot be chosen there; nothing when it can. Older runtimes only say the system. */
export function sandboxProblem(capabilities: unknown): string | undefined {
  const { host, features } = (capabilities ?? {}) as { host?: { os?: unknown }; features?: { sandbox?: unknown } }
  if (host?.os === 'windows') return runtimeMode(capabilities) === 'folder' && runtimeDistributions(capabilities).length
    ? 'Not available on Windows. Choose a folder in WSL to use it.' : 'Not available on Windows.'
  if (host?.os === 'macos') return 'Not available on macOS.'
  return features?.sandbox === false ? 'Not available on this system.' : undefined
}

export interface RuntimeHost { place?: string; distributions: string[]; mode?: RuntimeMode; sandboxProblem?: string }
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
      known.set(transport, { place: runtimePlace(capabilities), distributions: runtimeDistributions(capabilities), mode: runtimeMode(capabilities), sandboxProblem: sandboxProblem(capabilities) })
      if (active) setRead(value => value + 1)
    }).catch(() => { /* asked again when it is reached again */ })
    return () => { active = false }
  }, [transport, reachable])
  return (transport && known.get(transport)) ?? UNKNOWN
}
