import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '#nubols/lib/utils'

/**
 * A row of attached images that scrolls sideways, with its scrollbar between
 * the images and the text below. An edge with more images past it fades out;
 * the fade is a mask, so it blends with whatever surface holds the row.
 * Shift and the wheel scroll it too.
 */
export function ImageStrip({ className, children }: { className?: string; children: ReactNode }) {
  const row = useRef<HTMLDivElement | null>(null)
  const [edges, setEdges] = useState({ start: false, end: false })
  const measure = useCallback(() => {
    const node = row.current
    if (!node) return
    const start = node.scrollLeft > 1
    const end = node.scrollLeft + node.clientWidth < node.scrollWidth - 1
    setEdges(current => current.start === start && current.end === end ? current : { start, end })
  }, [])
  useEffect(() => {
    const node = row.current
    if (!node) return
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    for (const child of node.children) observer.observe(child)
    const scroll = (event: WheelEvent) => {
      if (!event.shiftKey || node.scrollWidth <= node.clientWidth) return
      event.preventDefault()
      const delta = event.deltaX || event.deltaY
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? node.clientWidth : 1
      node.scrollLeft += delta * unit
    }
    node.addEventListener('wheel', scroll, { passive: false })
    return () => { observer.disconnect(); node.removeEventListener('wheel', scroll) }
  })
  return (
    <div
      ref={row}
      onScroll={measure}
      data-fade-start={edges.start || undefined}
      data-fade-end={edges.end || undefined}
      className={cn('image-strip flex items-start gap-2', className)}
    >
      {children}
    </div>
  )
}
