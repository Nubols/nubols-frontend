import { useEffect, useRef, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useEdgeFade } from '#nubols/hooks/useEdgeFade'
import { cn } from '#nubols/lib/utils'

/**
 * A row of attached images that scrolls sideways, with its scrollbar between
 * the images and the text below. An edge with more images past it fades out;
 * the fade is a mask, so it blends with whatever surface holds the row.
 * Shift and the wheel scroll it too.
 */
export function ImageStrip({ className, children }: { className?: string; children: ReactNode }) {
  const row = useRef<HTMLDivElement | null>(null)
  const fade = useEdgeFade<HTMLDivElement>()
  useEffect(() => {
    const node = row.current
    if (!node) return
    const scroll = (event: WheelEvent) => {
      if (!event.shiftKey || node.scrollWidth <= node.clientWidth) return
      event.preventDefault()
      const delta = event.deltaX || event.deltaY
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? node.clientWidth : 1
      node.scrollLeft += delta * unit
    }
    node.addEventListener('wheel', scroll, { passive: false })
    return () => node.removeEventListener('wheel', scroll)
  }, [])
  return (
    <div
      ref={element => { row.current = element; fade(element) }}
      className={cn('image-strip edge-fade flex items-start gap-2', className)}
    >
      <AnimatePresence initial={false}>{children}</AnimatePresence>
    </div>
  )
}

/**
 * One item in an ImageStrip, keyed by something stable (never its index).
 * Removing it fades it out while its width closes, together with the gap
 * after it, so the items to its right slide over instead of jumping.
 */
export function StripItem({ children }: { children: ReactNode }) {
  const reducedMotion = useReducedMotion()
  return (
    <motion.div
      className="shrink-0"
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92, width: 0, marginRight: -8 /* the row's gap-2 */ }}
      transition={{ duration: reducedMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1], opacity: { duration: reducedMotion ? 0 : 0.14 } }}
    >
      {children}
    </motion.div>
  )
}
