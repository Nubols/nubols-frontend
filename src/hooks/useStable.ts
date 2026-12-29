import { useCallback, useLayoutEffect, useRef } from 'react'

/**
 * The same function on every render, calling the latest one: a memoized child
 * is not drawn again because a handler was written anew. For event handlers,
 * not for what is called while rendering. Undefined stays undefined.
 */
export function useStable<A extends unknown[], R>(handler: (...args: A) => R): (...args: A) => R
export function useStable<A extends unknown[], R>(handler: ((...args: A) => R) | undefined): ((...args: A) => R) | undefined
export function useStable<A extends unknown[], R>(handler: ((...args: A) => R) | undefined) {
  const latest = useRef(handler)
  useLayoutEffect(() => { latest.current = handler })
  const stable = useCallback((...args: A) => latest.current!(...args), [])
  return handler && stable
}
