import { useCallback, useState, type SetStateAction } from 'react'

/** State kept in this browser's storage under `key`, so it survives reloads. */
export function useStoredState<T>(key: string, initial: T, parse: (value: unknown) => T | undefined = value => value as T): [T, (next: SetStateAction<T>) => void] {
  const read = () => {
    try {
      const stored = window.localStorage.getItem(key)
      return stored === null ? initial : parse(JSON.parse(stored)) ?? initial
    } catch {
      return initial
    }
  }
  const [state, setState] = useState<{ key: string; value: T }>(() => ({ key, value: read() }))
  // A new key (another runtime) reads its own stored value.
  const current = state.key === key ? state.value : read()
  if (state.key !== key) setState({ key, value: current })
  const update = useCallback((next: SetStateAction<T>) => {
    setState(previous => {
      const base = previous.key === key ? previous.value : read()
      const value = typeof next === 'function' ? (next as (value: T) => T)(base) : next
      try { window.localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage full or blocked: keep it for this visit */ }
      return { key, value }
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return [current, update]
}

export const parseStrings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : undefined
