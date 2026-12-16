import { useCallback, useState } from 'react'
import { recall, remember } from '#nubols/lib/remembered'
import type { RuntimeTransport } from '#nubols/runtime/transport'

/**
 * State that starts from the last value known for this runtime, so a view
 * opened again shows it at once while it refreshes. `known` (a stable
 * function) says which values are worth keeping: not "checking" or an error.
 */
export function useRemembered<T, K extends T>(
  transport: RuntimeTransport, key: string, initial: T, known: (value: unknown) => value is K, persist = false,
): [T, (value: T) => void] {
  const [state, setState] = useState<{ transport: RuntimeTransport; key: string; value: T } | null>(null)
  const [first] = useState(() => ({ transport, key, value: recall(transport, key, known) ?? initial }))
  const current = [state, first].find(entry => entry?.transport === transport && entry.key === key)
  const set = useCallback((value: T) => {
    if (known(value)) remember(transport, key, value, persist)
    setState({ transport, key, value })
  }, [transport, key, known, persist])
  return [current ? current.value : recall(transport, key, known) ?? initial, set]
}
