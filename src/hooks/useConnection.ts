import { useCallback, useEffect, useMemo, useState } from 'react'
import { onAppResume } from '#nubols/runtime/appResume'

/** 'connecting' while the app reconnects after coming back; 'offline' when that failed. */
export type Connection = 'online' | 'connecting' | 'offline'

/** A stream that drops and comes back within this time (a few tries, over a slow network) is not worth a notice. */
const OFFLINE_AFTER_MS = 4000

/**
 * Whether the runtime can be reached, from the status stream that is always
 * open: the runtime answers it at once with a snapshot, and it reconnects by
 * itself. The browser's own offline signal counts immediately.
 */
export function useConnection() {
  const [connection, setConnection] = useState<Connection>('online')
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
  useEffect(() => onAppResume(() => setConnection('connecting')), [])
  const connected = useCallback(() => { setFailing(false); setConnection('online') }, [])
  const disconnected = useCallback(() => setFailing(true), [])
  return useMemo(() => ({ connection, connected, disconnected }), [connection, connected, disconnected])
}
