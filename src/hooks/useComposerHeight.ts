import { useLayoutEffect, useState, type RefObject } from 'react'

/** How high the message box over a page is, with its margin below; 0 without one. `inside`: the page's surface or anything in it. */
export function useComposerHeight(inside: RefObject<HTMLElement | null>, on = true) {
  const [height, setHeight] = useState(0)
  useLayoutEffect(() => {
    const composer = on ? inside.current?.closest('[data-workspace-surface]')?.querySelector('[data-composer]') : null
    if (!composer) return
    const observer = new ResizeObserver(() => setHeight(Math.ceil(composer.getBoundingClientRect().height)))
    observer.observe(composer, { box: 'border-box' })
    return () => observer.disconnect()
  }, [inside, on])
  return on ? height : 0
}
