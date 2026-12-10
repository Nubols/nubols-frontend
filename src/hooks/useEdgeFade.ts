import { useCallback, useEffect, useRef } from 'react'

/**
 * Marks a scrolling element (sideways by default, or `'y'`) with `data-fade-start` / `data-fade-end`
 * while there is more to scroll past that edge, for the `edge-fade` style to
 * fade it out there. Returns a callback ref; it sets the attributes directly,
 * so scrolling does not re-render.
 */
export function useEdgeFade<T extends HTMLElement>(axis: 'x' | 'y' = 'x') {
  const node = useRef<T | null>(null)
  const cleanup = useRef<(() => void) | null>(null)
  const measure = useCallback(() => {
    const element = node.current
    if (!element) return
    const [position, size, total] = axis === 'x'
      ? [element.scrollLeft, element.clientWidth, element.scrollWidth]
      : [element.scrollTop, element.clientHeight, element.scrollHeight]
    const start = position > 1
    const end = position + size < total - 1
    element.toggleAttribute('data-fade-start', start)
    element.toggleAttribute('data-fade-end', end)
  }, [axis])
  // Its children change (images added and removed), so they are watched too.
  useEffect(() => {
    const element = node.current
    if (!element) return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    for (const child of element.children) observer.observe(child)
    measure()
    return () => observer.disconnect()
  })
  return useCallback((element: T | null) => {
    cleanup.current?.()
    cleanup.current = null
    node.current = element
    if (!element) return
    element.addEventListener('scroll', measure, { passive: true })
    cleanup.current = () => element.removeEventListener('scroll', measure)
    measure()
  }, [measure])
}
