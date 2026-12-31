import { useEffect, useState } from 'react'
import { fetchRuntimeCapabilities } from '#nubols/lib/api'
import type { RuntimeTransport } from '#nubols/runtime/transport'

/**
 * Where a runtime's commands run, for Windows computers, on which that is not
 * plain: "Windows", or the WSL distribution. Nothing elsewhere.
 */
export function runtimePlace(capabilities: unknown): string | undefined {
  const host = (capabilities as { host?: { os?: unknown; wsl?: unknown } } | null)?.host
  if (host?.os === 'windows') return 'Windows'
  return typeof host?.wsl === 'string' && host.wsl ? `${host.wsl} (WSL)` : undefined
}

// It never changes while a runtime runs, and every transport is for one.
const known = new WeakMap<RuntimeTransport, string | undefined>()

/** Asks once the runtime can be reached. */
export function useRuntimePlace(transport: RuntimeTransport | undefined, reachable: boolean): string | undefined {
  const [, setRead] = useState(0)
  useEffect(() => {
    if (!transport || !reachable || known.has(transport)) return
    let active = true
    void fetchRuntimeCapabilities(transport).then(capabilities => {
      known.set(transport, runtimePlace(capabilities))
      if (active) setRead(value => value + 1)
    }).catch(() => { /* asked again when it is reached again */ })
    return () => { active = false }
  }, [transport, reachable])
  return transport && known.get(transport)
}
