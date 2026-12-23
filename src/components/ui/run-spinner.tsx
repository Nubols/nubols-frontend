import { useLayoutEffect, useRef } from 'react'

/**
 * A spinner on the page's shared clock: every one is at the same angle, so
 * running sessions and the connection notice turn together instead of each
 * from its own start.
 */
export function RunSpinner() {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    for (const animation of ref.current?.getAnimations?.() ?? []) animation.startTime = 0
  }, [])
  return <span ref={ref} className="run-spinner" aria-hidden="true" />
}
