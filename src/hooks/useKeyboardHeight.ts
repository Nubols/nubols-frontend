import { useLayoutEffect, useState, type RefObject } from 'react'

/** How long an iPhone may still move things after the keyboard starts to open or close. */
const SETTLES_MS = 900

/**
 * The part at the bottom of `screenRef` that a phone's keyboard covers, in pixels,
 * for a field kept above it. 0 without one. It is measured on the screen itself:
 * in a web app on an iPhone the page can be taller than the window says it is.
 */
export function useKeyboardHeight(active: boolean, screenRef: RefObject<HTMLElement | null>): number {
  const [height, setHeight] = useState(0)
  useLayoutEffect(() => {
    const viewport = window.visualViewport
    if (!active || !viewport) return
    let frame = 0, until = 0
    const update = () => {
      const screen = screenRef.current
      if (!screen) return
      const open = viewport.scale === 1 && window.innerHeight - viewport.height > 120 // less is the browser's own bar
      // An iPhone also shifts the page up to show the field, which is already in sight.
      if (open && (viewport.offsetTop > 0 || window.scrollY > 0)) window.scrollTo(0, 0)
      setHeight(open ? Math.max(0, Math.round(screen.getBoundingClientRect().bottom - viewport.offsetTop - viewport.height)) : 0)
    }
    // It does not always tell where the keyboard ended up.
    const follow = () => { update(); frame = performance.now() < until ? requestAnimationFrame(follow) : 0 }
    const changed = () => {
      until = performance.now() + SETTLES_MS
      if (!frame) follow()
    }
    changed()
    viewport.addEventListener('resize', changed)
    viewport.addEventListener('scroll', changed)
    document.addEventListener('focusin', changed)
    return () => {
      cancelAnimationFrame(frame)
      setHeight(0) // the next time starts from what is there then
      viewport.removeEventListener('resize', changed)
      viewport.removeEventListener('scroll', changed)
      document.removeEventListener('focusin', changed)
    }
  }, [active, screenRef])
  return active ? height : 0
}
