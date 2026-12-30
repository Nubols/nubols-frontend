import { useEffect, useState } from 'react'

/** The part of the page a phone's keyboard covers, in pixels, for a field kept above it. 0 without one. */
export function useKeyboardHeight(active: boolean): number {
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const viewport = window.visualViewport
    if (!active || !viewport) return
    const update = () => {
      const covered = viewport.scale === 1 ? Math.round(window.innerHeight - viewport.height) : 0
      // Less is the browser's own bar.
      setHeight(covered > 120 ? covered : 0)
      // An iPhone also shifts the page up to show the field, which is already in sight.
      if (covered > 120 && viewport.offsetTop > 0) window.scrollTo(0, 0)
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => { viewport.removeEventListener('resize', update); viewport.removeEventListener('scroll', update) }
  }, [active])
  return active ? height : 0
}
