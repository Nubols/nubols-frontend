import type { RuntimeTransport } from '#nubols/runtime/transport'

type Store = Pick<Storage, 'getItem' | 'setItem'>

// Per runtime, so one runtime's values never show for another.
const values = new WeakMap<RuntimeTransport, Map<string, unknown>>()
const stores = new WeakMap<RuntimeTransport, Store>()
const sameRuntime = new WeakMap<RuntimeTransport, RuntimeTransport>()
const owner = (transport: RuntimeTransport): RuntimeTransport => sameRuntime.get(transport) ?? transport
const storageKey = (key: string) => `nubols.remembered.${key}`

/**
 * Also keeps this runtime's `persist` values across page loads. Only for
 * storage that belongs to this one runtime and user.
 */
export function persistRemembered(transport: RuntimeTransport, store: Store): void {
  stores.set(transport, store)
}

/** `transport` reaches the same runtime as `target`: what is known of one is known of the other. */
export function shareRemembered(transport: RuntimeTransport, target: RuntimeTransport): void {
  const to = owner(target)
  if (to === transport || owner(transport) === to) return
  const kept = values.get(transport)
  if (kept) values.set(to, new Map([...values.get(to) ?? [], ...kept]))
  values.delete(transport)
  sameRuntime.set(transport, to)
}

/** The last known value, or undefined when there is none that `known` accepts. */
export function recall<T>(transport: RuntimeTransport, key: string, known: (value: unknown) => value is T): T | undefined {
  const kept = values.get(owner(transport))?.get(key)
  if (kept !== undefined) return known(kept) ? kept : undefined
  try {
    const stored: unknown = JSON.parse(stores.get(transport)?.getItem(storageKey(key)) ?? 'null')
    return known(stored) ? stored : undefined
  } catch {
    return undefined
  }
}

export function remember(transport: RuntimeTransport, key: string, value: unknown, persist = false): void {
  const kept = values.get(owner(transport)) ?? new Map<string, unknown>()
  values.set(owner(transport), kept.set(key, value))
  if (!persist) return
  try { stores.get(transport)?.setItem(storageKey(key), JSON.stringify(value)) } catch { /* full or blocked: keep it for this visit */ }
}
