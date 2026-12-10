import { useEffect, useRef, type ReactNode } from 'react'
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
      {children}
    </div>
  )
}
