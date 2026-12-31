import { useLayoutEffect, useRef, type RefObject } from 'react'
import { useReducedMotion } from 'framer-motion'

/** How long Search takes to make room for the keyboard. */
export const KEYBOARD_GLIDE_MS = 320
const EASE = 'cubic-bezier(0.22,1,0.36,1)'

const shiftOf = (element: Element | null | undefined) => {
  const shift = element && getComputedStyle(element).translate
  return shift && shift !== 'none' ? parseFloat(shift.split(' ')[1] ?? '0') : 0
}

/**
 * Search is laid out anew at once when a phone's keyboard opens or closes. This
 * moves its field, and what scrolled, from where they were to where they are now.
 */
export function useKeyboardGlide(active: boolean, screenRef: RefObject<HTMLElement | null>, listRef: RefObject<HTMLElement | null>, keyboard: number, above: number) {
  const reduceMotion = useReducedMotion()
  /** Where things were in the last frame. */
  const last = useRef<{ field: number; scroll: number } | null>(null)
  /** Where they start from: one keyboard can lay the page out more than once in a frame. */
  const start = useRef<{ field: number; content: number } | null>(null)
  const running = useRef<Animation[]>([])

  useLayoutEffect(() => {
    const screen = screenRef.current
    if (!active || !screen) return
    const follow = () => { if (last.current && !start.current) last.current.scroll = screen.scrollTop }
    screen.addEventListener('scroll', follow, { passive: true })
    return () => screen.removeEventListener('scroll', follow)
  }, [active, screenRef])

  useLayoutEffect(() => {
    const screen = screenRef.current, list = listRef.current, field = screen?.querySelector<HTMLElement>('[data-search-field]')
    if (!active || !screen || !list || !field) return
    if (above) screen.scrollTo({ top: above })
    const before = last.current
    if (before) start.current ??= { field: before.field + shiftOf(field), content: shiftOf(list) - before.scroll }
    running.current.forEach(animation => animation.cancel())
    running.current = []
    const now = { field: field.getBoundingClientRect().top, scroll: screen.scrollTop }
    const settled = requestAnimationFrame(() => { last.current = now; start.current = null })
    if (start.current && !reduceMotion) {
      const { field: from, content } = start.current
      const glide = (element: Element | null | undefined, distance: number, rest = 0) => {
        if (element && Math.abs(distance) >= 1) running.current.push(element.animate({ translate: [`0 ${distance + rest}px`, `0 ${rest}px`] }, { duration: KEYBOARD_GLIDE_MS, easing: EASE }))
      }
      const rise = from - now.field, scrolled = content + now.scroll
      const parts = [...field.parentElement!.children], end = parts.indexOf(list)
      for (const part of parts) if (part !== field) glide(part, parts.indexOf(part) <= end ? scrolled : rise)
      glide(field, rise)
      glide(screen.querySelector('[data-page-title]'), scrolled)
      // It is outside what scrolls, and follows it by itself.
      glide(screen.parentElement?.querySelector('[data-search-back]'), scrolled, -now.scroll)
      // What no longer fits is still seen while it fades.
      const last = running.current.at(-1)
      if (last) {
        list.style.overflow = 'visible'
        last.finished.then(() => { list.style.overflow = '' }, () => {})
      }
    }
    return () => cancelAnimationFrame(settled)
  }, [active, screenRef, listRef, keyboard, above, reduceMotion])
}
