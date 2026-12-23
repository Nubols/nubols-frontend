import { useEffect, useState, type RefObject } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowDown } from 'lucide-react'
import { cn } from '#nubols/lib/utils'

/** MessageList listens for this on its scroll viewport and follows the bottom again. */
/** Sent to the viewport when something else scrolls the chat, so it stops following its end. */
export const DETACH_BOTTOM_EVENT = 'nubols:detach-bottom'
export const FOLLOW_BOTTOM_EVENT = 'nubols:follow-bottom'

/** Shown once the reader is this far above the latest message. */
const SHOW_DISTANCE_PX = 320

/**
 * A round button over the composer while the chat is scrolled up: three
 * pulsing dots while the agent works, an arrow otherwise or on hover. It
 * scrolls to the latest message and keeps following it.
 */
export function ScrollToBottomButton({ viewportRef, working, panelHeight = 0 }: {
  viewportRef: RefObject<HTMLElement | null>
  working: boolean
  /** Height of the panel over the composer (queue, terminals, approval); the button sits above it. */
  panelHeight?: number
}) {
  const reduceMotion = useReducedMotion()
  const [away, setAway] = useState(false)
  const [hovered, setHovered] = useState(false)

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    const update = () => setAway(viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop > SHOW_DISTANCE_PX)
    update()
    viewport.addEventListener('scroll', update, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(viewport)
    if (viewport.firstElementChild) observer?.observe(viewport.firstElementChild)
    return () => {
      viewport.removeEventListener('scroll', update)
      observer?.disconnect()
    }
  }, [viewportRef])

  const showDots = working && !hovered
  return (
    <AnimatePresence>
      {away && (
        <motion.button
          key="scroll-to-bottom"
          type="button"
          aria-label={working ? 'Scroll to the latest message (agent is working)' : 'Scroll to the latest message'}
          initial={reduceMotion ? false : { opacity: 0, y: 6, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: 6, scale: 0.92 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          // The panel's last 0.5rem sits behind the composer.
          style={{ bottom: panelHeight > 0 ? `calc(100% + ${panelHeight}px - 0.5rem)` : '100%' }}
          onPointerEnter={() => setHovered(true)}
          onPointerLeave={() => setHovered(false)}
          onClick={() => {
            setHovered(false)
            viewportRef.current?.dispatchEvent(new CustomEvent(FOLLOW_BOTTOM_EVENT))
          }}
          className={cn(
            'ui-border-floating pointer-events-auto absolute left-1/2 mb-3 flex size-(--control-height-md) -translate-x-1/2 items-center justify-center rounded-full',
            'bg-[var(--color-surface-overlay)] text-[var(--color-text-secondary)] shadow-[var(--shadow-surface)] backdrop-blur-[var(--blur-overlay)]',
            'outline-none transition-[color,bottom] duration-[260ms] hover:text-[var(--color-text-primary)] focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)] focus-visible:outline-offset-2',
          )}
        >
          <AnimatePresence initial={false} mode="popLayout">
            {showDots ? (
              <motion.span key="dots" aria-hidden="true" className="scroll-bottom-dots flex items-center gap-[3px]"
                initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ duration: 0.16 }}>
                <span /><span /><span />
              </motion.span>
            ) : (
              <motion.span key="arrow" aria-hidden="true" className="flex"
                initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 3 }} transition={{ duration: 0.16 }}>
                <ArrowDown size={16} strokeWidth={2} />
              </motion.span>
            )}
          </AnimatePresence>
        </motion.button>
      )}
    </AnimatePresence>
  )
}
