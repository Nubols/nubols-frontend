import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Loader2, WifiOff } from 'lucide-react'
import type { Connection } from '#nubols/hooks/useConnection'

/** Reconnecting usually takes less than this; a notice for it would only blink. */
const CONNECTING_AFTER_MS = 350

/** A small pill at the top of the chat while the app has no connection or is getting it back. */
export function ConnectionNotice({ connection }: { connection: Connection }) {
  const reduceMotion = useReducedMotion()
  const [slow, setSlow] = useState(false)
  const [previous, setPrevious] = useState(connection)
  if (previous !== connection) { setPrevious(connection); setSlow(false) }
  useEffect(() => {
    if (connection !== 'connecting') return
    const timer = window.setTimeout(() => setSlow(true), CONNECTING_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [connection])
  const shown = connection === 'offline' || (connection === 'connecting' && slow)
  return (
    <div role="status" className="pointer-events-none absolute inset-x-0 top-[calc(var(--caption-scroll-inset,0px)+env(safe-area-inset-top)+0.75rem)] z-30 flex justify-center">
      <AnimatePresence initial={false}>
        {shown && (
          <motion.div
            key="connection"
            initial={reduceMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="ui-border-floating flex h-(--control-height-sm) items-center gap-2 rounded-full bg-[var(--color-surface-overlay)] px-3 text-ui-sm text-[var(--color-text-secondary)] shadow-[var(--shadow-surface)]"
          >
            {connection === 'offline'
              ? <><WifiOff size={13} aria-hidden="true" className="text-[var(--color-status-warning)]" />No connection. Retrying…</>
              : <><Loader2 size={13} aria-hidden="true" className="animate-spin text-[var(--color-text-muted)]" />Connecting…</>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
