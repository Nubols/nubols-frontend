import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { WifiOff } from 'lucide-react'
import { RunSpinner } from '#nubols/components/ui/run-spinner'
import type { Connection } from '#nubols/hooks/useConnection'
import { cn } from '#nubols/lib/utils'

/** In the middle of the pill, not of the capitals: a circle beside the round end shows even 1px. */
const icon = 'lead-icon mt-0 translate-none self-center'

/** What the pill can say. In 'opening-wsl' a session's WSL is still starting. */
export type ConnectionState = Connection | 'opening-wsl'

/** Reconnecting usually takes less than this; a notice for it would only blink. */
const CONNECTING_AFTER_MS = 350

/**
 * A small pill while the app has no connection or is getting it back.
 */
export function ConnectionNotice({ connection, className }: { connection: ConnectionState; className?: string }) {
  const reduceMotion = useReducedMotion()
  const [slow, setSlow] = useState(false)
  const [previous, setPrevious] = useState(connection)
  if (previous !== connection) { setPrevious(connection); setSlow(false) }
  useEffect(() => {
    if (connection !== 'connecting' && connection !== 'opening-wsl') return
    const timer = window.setTimeout(() => setSlow(true), CONNECTING_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [connection])
  const shown = connection === 'offline' || (connection !== 'online' && slow)
  return (
    <div role="status" className={cn('pointer-events-none flex justify-center', className)}>
      <AnimatePresence initial={false}>
        {shown && (
          <motion.div
            key="connection"
            initial={reduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: 6 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="control ui-border-floating flex bg-[var(--color-surface-overlay)] text-ui-sm leading-[1.5] text-[var(--color-text-secondary)] shadow-[var(--shadow-surface)]"
          >
            {connection === 'offline'
              ? <><span className={cn(icon, 'text-[var(--color-status-warning)]')} aria-hidden><WifiOff /></span>No connection. Retrying…</>
              : <><span className={cn(icon, 'grid place-items-center text-white/45')}><RunSpinner /></span>{connection === 'opening-wsl' ? 'Opening WSL…' : 'Connecting…'}</>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
