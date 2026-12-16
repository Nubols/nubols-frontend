import { useEffect, useRef, useState } from 'react'
import { cn } from '#nubols/lib/utils'

/** A bounded label with an edge fade and a looping copy when its row is hovered. */
export function OverflowText({ text, className }: { text: string; className?: string }) {
  const viewportRef = useRef<HTMLSpanElement>(null)
  const contentRef = useRef<HTMLSpanElement>(null)
  const [overflowing, setOverflowing] = useState(false)
  useEffect(() => {
    const viewport = viewportRef.current
    const content = contentRef.current
    if (!viewport || !content) return
    const update = () => {
      setOverflowing(content.scrollWidth > viewport.clientWidth + 1)
      const distance = content.scrollWidth + 20
      viewport.style.setProperty('--overflow-text-loop-offset', `${-distance}px`)
      viewport.style.setProperty('--overflow-text-scroll-duration', `${Math.max(4.2, distance / 28).toFixed(2)}s`)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(viewport)
    observer.observe(content)
    return () => observer.disconnect()
  }, [text])
  return <span ref={viewportRef} className={cn('overflow-text-viewport min-w-0 flex-1 overflow-hidden', className)} data-overflow={overflowing ? 'true' : 'false'}>
    <span className="overflow-text-track">
      <span ref={contentRef} className="overflow-text-copy">{text}</span>
      {overflowing && <span aria-hidden="true" className="overflow-text-copy">{text}</span>}
    </span>
  </span>
}
