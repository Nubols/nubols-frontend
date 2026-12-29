import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { onAppResume } from '#nubols/runtime/appResume'
import { RuntimeSilentError } from '#nubols/runtime/transport'

/** 'connecting' while the app reconnects after coming back; 'offline' when that failed. */
export type Connection = 'online' | 'connecting' | 'offline'

/** A stream that drops and comes back within this time (a few tries, over a slow network) is not worth a notice. */
const OFFLINE_AFTER_MS = 4000

// Each runtime's last known state, by runtime id: a runtime switch remounts
// the workspace, and what was known a moment ago still holds.
const known = new Map<string, Connection>()
const watchers = new Set<() => void>()
const watch = (changed: () => void) => { watchers.add(changed); return () => { watchers.delete(changed) } }

/** The state of a runtime the sidebar lists, as its dot there shows it, without another connection. */
export function useListedConnection(runtime: string | null | undefined): Connection {
  return useSyncExternalStore(watch, () => (runtime ? known.get(runtime) : undefined) ?? 'connecting')
}

/** Which of these listed runtimes are known to be off, as one text that only changes when that does. */
export function useOffline(runtimes: readonly string[]): string {
  return useSyncExternalStore(watch, () => runtimes.filter(id => known.get(id) === 'offline').join('\n'))
}

/** And which are known to be on. */
export function useOnline(runtimes: readonly string[]): string {
  return useSyncExternalStore(watch, () => runtimes.filter(id => known.get(id) === 'online').join('\n'))
}

/**
 * Whether the runtime can be reached, from the status stream that is always
 * open: the runtime answers it at once with a snapshot, and it reconnects by
 * itself. The browser's own offline signal counts immediately, and so does a
 * runtime that went silent: that already took a while to tell.
 *
 * `connection` assumes the best until something fails, for the notice in a
 * chat. `status` never says online before the runtime has answered.
 */
export function useConnection(cacheKey?: string) {
  const [connection, setConnection] = useState<Connection>(() => (cacheKey !== undefined && known.get(cacheKey)) || 'online')
  const [reached, setReached] = useState(() => cacheKey !== undefined && known.has(cacheKey))
  const [failing, setFailing] = useState(false)
  useEffect(() => {
    if (!failing) return
    const timer = window.setTimeout(() => setConnection('offline'), OFFLINE_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [failing])
  useEffect(() => {
    const offline = () => { setFailing(true); setConnection('offline') }
    if (navigator.onLine === false) offline()
    window.addEventListener('offline', offline)
    return () => window.removeEventListener('offline', offline)
  }, [])
  // Failing starts over too: the wait for 'offline' must run again.
  useEffect(() => onAppResume(() => { setFailing(false); setConnection('connecting') }), [])
  const connected = useCallback(() => { setFailing(false); setReached(true); setConnection('online') }, [])
  const disconnected = useCallback((error?: Error) => {
    setFailing(true)
    if (error instanceof RuntimeSilentError) setConnection('offline')
  }, [])
  const status: Connection = connection === 'online' && !reached ? 'connecting' : connection
  useEffect(() => {
    if (cacheKey === undefined || !(reached || status === 'offline') || known.get(cacheKey) === status) return
    known.set(cacheKey, status)
    for (const changed of watchers) changed()
  }, [cacheKey, reached, status])
  return useMemo(() => ({ connection, status, connected, disconnected }), [connection, status, connected, disconnected])
}
