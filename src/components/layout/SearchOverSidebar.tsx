import { ChevronLeft } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useReducedMotion } from 'framer-motion'
import { IconButton, mobileSidebarToggleButtonClassName } from '#nubols/components/ui/button'
import type { SwipedDrawer } from '#nubols/lib/drawerSwipe'

const FADE_MS = 300
/** Even from start to end, so that the field is seen to grow and shrink. */
const EASE = 'cubic-bezier(0.4,0,0.2,1)'

/**
 * Search on a phone: a screen that appears over the open sidebar, around its
 * search field, which stays where it was. A swipe to the right or the arrow
 * go back to the sidebar; `leave` goes on to the page instead.
 */
export function SearchOverSidebar({ swipeRef, onClosed, onLeave, children }: {
  /** The swipe that closes it, while it shows. */
  swipeRef: RefObject<SwipedDrawer | null>
  onClosed: () => void
  /** The sidebar can close: this still covers it. */
  onLeave: () => void
  children: (leave: () => void) => ReactNode
}) {
  const button = useRef<HTMLButtonElement>(null), screenRef = useRef<HTMLDivElement>(null), ground = useRef<HTMLDivElement>(null)
  const [closing, close] = useState<'to sidebar' | 'to page' | null>(null)
  const reduceMotion = useReducedMotion()

  /**
   * From 0, the sidebar, to 1, this screen. First its ground covers the sidebar
   * and then its content appears, so that no text shows over other text. Its
   * field is there all along and grows out of the sidebar's own.
   */
  const place = useCallback((shown: number, animate: boolean, fromSidebar = true) => {
    const element = screenRef.current, field = element?.querySelector<HTMLElement>('[data-search-field]')
    if (!element || !ground.current || !field) return
    const half = animate && !reduceMotion ? FADE_MS / 2 : 0
    const fade = (part: HTMLElement, opacity: number, after: boolean) => {
      part.style.transition = `opacity ${half}ms ease-out ${after ? half : 0}ms`
      part.style.opacity = String(Math.min(1, Math.max(0, opacity)))
    }
    const around = field.parentElement!
    fade(ground.current, shown * 2, shown === 0)
    // Inherited, so that results that arrive meanwhile appear with the rest.
    element.style.transition = `--search-content ${half}ms ease-out ${shown === 1 ? half : 0}ms`
    element.style.setProperty('--search-content', String(Math.max(0, shown * 2 - 1)))
    // The sidebar's own field hides behind it; to the page, it goes with the rest.
    if (!fromSidebar) fade(field, shown * 2, true)
    else field.style.transition = field.style.opacity = ''
    const before = document.querySelector('[data-sidebar-search]')?.getBoundingClientRect()
    if (!before || !fromSidebar) return
    const style = getComputedStyle(around), box = around.getBoundingClientRect()
    field.style.transition = `margin ${half * 2}ms ${EASE}`
    field.style.marginLeft = `${(1 - shown) * (before.left - box.left - parseFloat(style.paddingLeft))}px`
    field.style.marginRight = `${(1 - shown) * (box.right - parseFloat(style.paddingRight) - before.right)}px`
  }, [reduceMotion])

  useLayoutEffect(() => {
    place(0, false)
    void screenRef.current?.offsetWidth // it starts from there
    place(1, true)
  }, [place])
  useLayoutEffect(() => {
    if (!closing) return
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    if (closing === 'to page') onLeave()
    place(0, true, closing === 'to sidebar')
    const timer = window.setTimeout(onClosed, reduceMotion ? 0 : FADE_MS)
    return () => window.clearTimeout(timer)
  }, [closing, onClosed, onLeave, place, reduceMotion])

  useEffect(() => {
    const width = () => window.innerWidth * 0.8
    swipeRef.current = {
      isOpen: () => false, width, move: moved => place(1 - moved / width(), false),
      settle: back => { if (back) close('to sidebar'); else place(1, true) },
    }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') close('to sidebar') }
    window.addEventListener('keydown', escape)
    return () => { swipeRef.current = null; window.removeEventListener('keydown', escape) }
  }, [swipeRef, place])

  return <div ref={screenRef} role="dialog" aria-label="Search" inert={closing !== null} data-closing={closing ?? undefined}
    // The arrow is part of the top of the screen, which scrolls away.
    onScrollCapture={event => { const screen = event.target as HTMLElement; if (screen.parentElement === screenRef.current && button.current) button.current.style.translate = `0 ${-Math.max(0, screen.scrollTop)}px` }}
    className="search-over-sidebar absolute inset-0 z-40 flex">
    <div ref={ground} aria-hidden="true" className="absolute inset-0 bg-[var(--color-surface-page)]" />
    <IconButton ref={button} data-search-back label="Back to the sidebar" variant="ghost" onClick={() => close('to sidebar')} className={`${mobileSidebarToggleButtonClassName} absolute left-4 top-(--page-top) z-30 !bg-[var(--color-surface-raised)]`}><ChevronLeft size={24} className="-ml-0.5" /></IconButton>
    {children(() => close('to page'))}
    {/* With the keyboard the results start right below the clock; the line over them hides behind this.
        It comes and goes with them: over the sidebar it would be a dark strip. */}
    <div aria-hidden="true" className="opacity-(--search-content) pointer-events-none absolute inset-x-0 top-0 z-20 h-[env(safe-area-inset-top,0px)] bg-[linear-gradient(var(--color-surface-page)_85%,transparent)]" />
  </div>
}
