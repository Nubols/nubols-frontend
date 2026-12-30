import { ChevronLeft, Menu } from 'lucide-react'
import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type ReactNode } from 'react'
import { useReducedMotion } from 'framer-motion'
import { IconButton, mobileSidebarToggleButtonClassName } from '#nubols/components/ui/button'
import { SearchOverSidebar } from './SearchOverSidebar'
import { SidebarDrawerContext, type PageBack } from '#nubols/hooks/sidebarDrawer'
import { NARROW_QUERY, usePhone } from '#nubols/hooks/usePhone'
import { useMediaQuery } from '#nubols/hooks/useMediaQuery'
import { screenCorners } from '#nubols/lib/screenCorners'
import { drawerSwipe, type SwipedDrawer } from '#nubols/lib/drawerSwipe'
import { glide } from '#nubols/lib/glide'

const SLIDE_MS = 340
const EASE = 'cubic-bezier(0.32,0.72,0,1)'
/** How far the sidebar itself drifts while the page uncovers it, as a share of its width. */
const DRIFT = 0.12
/** A button over all of the round ground. */
const ROUND = 'absolute inset-0 size-full !rounded-full border-0 text-[var(--color-text-primary)]'
/** What a host paints behind everything, seen through the page: it goes with it. */
const BACKGROUND = '[data-shader-mode], .page-shader-vignette'

/**
 * The sidebar and the page. On a PC they are side by side; in a narrow desktop
 * window the sidebar is icons and opens over the page. On a phone the
 * sidebar waits behind: the page slides to the right, with its button or a
 * swipe, and shows it.
 */
export function SidebarLayout({ sidebar, desktop, search, onSearchClosed, children }: {
  sidebar: ReactNode
  /** In a desktop app's window. A browser goes from the PC's layout to the phone's. */
  desktop: boolean
  /** On a phone, Search over the sidebar while it is wanted. Its callback leaves for the page. */
  search: ((leave: () => void) => ReactNode) | null
  onSearchClosed: () => void
  children: ReactNode
}) {
  const phone = usePhone()
  const narrow = useMediaQuery(NARROW_QUERY) && desktop && !phone
  const [wanted, setWanted] = useState(false)
  const still = useRef(false)
  const setOpen = useCallback((next: boolean, atOnce = false) => { still.current = atOnce; setWanted(next) }, [])
  const rightRef = useRef<SwipedDrawer | null>(null), searchRef = useRef<SwipedDrawer | null>(null)
  const backRef = useRef<PageBack | null>(null), [back, showBack] = useState<PageBack | null>(null)
  const setBack = useCallback((next: PageBack | null) => { backRef.current = next; showBack(next) }, [])
  const searching = phone && search !== null
  const open = (phone || narrow) && wanted
  // Back in a narrow window, it starts closed.
  if (!phone && !narrow && wanted) setWanted(false)
  const reduceMotion = useReducedMotion()
  const root = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null), content = useRef<HTMLDivElement>(null)
  const page = useRef<HTMLDivElement>(null), shade = useRef<HTMLButtonElement>(null), corners = useRef<HTMLDivElement>(null)
  const background = useRef<HTMLElement[]>([]), at = useRef(0), following = useRef(false)
  const hiding = useRef(0), opened = useRef(false), placed = useRef(false)

  /**
   * Shows that much of the sidebar. Not through React: it follows a finger. The
   * page may be see-through (it shows the shader), so the sidebar sits in a
   * window that ends exactly at the page's edge, along its round corners.
   * `motion`: at once, as a button does, or from a finger's speed.
   */
  const place = useCallback((shown: number, motion: boolean | number) => {
    if (!root.current || !frame.current || !content.current || !page.current || !shade.current || !corners.current) return
    const width = content.current.offsetWidth
    const animate = motion !== false
    const { ms, ease } = typeof motion === 'number' ? glide(shown - at.current, motion) : { ms: SLIDE_MS, ease: EASE }
    const moved = `${ms}ms ${ease}`
    const put = () => {
      frame.current!.style.transform = `translate3d(${shown - width}px,0,0)`
      content.current!.style.transform = `translate3d(${(width - shown) * (1 - DRIFT)}px,0,0)`
      page.current!.style.transform = `translate3d(${shown}px,0,0)`
      for (const element of background.current) element.style.transform = `translate3d(${shown}px,0,0)`
      shade.current!.style.opacity = String(shown / width)
      at.current = shown
    }
    // Under a finger only that changes, many times a second.
    if (!animate && following.current && shown > 0) return put()
    following.current = !animate && shown > 0
    window.clearTimeout(hiding.current)
    background.current = [...document.querySelectorAll<HTMLElement>(BACKGROUND)].filter(element => !root.current!.contains(element))
    // It may be new since the page moved: it starts where the page is.
    for (const element of background.current) if (animate && !element.style.transform && at.current) {
      element.style.transform = `translate3d(${at.current}px,0,0)`
      void element.offsetWidth
    }
    for (const element of [frame.current, content.current, page.current, ...background.current]) element.style.transition = animate ? `transform ${moved}` : 'none'
    shade.current.style.transition = animate ? `opacity ${moved}` : 'none'
    frame.current.style.visibility = 'visible'
    put()
    // As round as the screen until the page is back, where the screen's own corners take over.
    corners.current.style.visibility = 'visible'
    page.current.style.clipPath = 'inset(0 round var(--screen-corner) 0 0 var(--screen-corner))'
    if (shown > 0) return
    const rest = () => {
      if (frame.current) frame.current.style.visibility = 'hidden'
      if (corners.current) corners.current.style.visibility = 'hidden'
      // At rest it is no layer of its own, so what is fixed in it stays on the screen.
      if (page.current) page.current.style.transform = page.current.style.clipPath = ''
      for (const element of background.current) element.style.transform = element.style.transition = ''
    }
    if (animate) hiding.current = window.setTimeout(rest, ms)
    else rest()
  }, [])

  useLayoutEffect(() => {
    // A swipe has already put it there.
    if (!phone || (placed.current && opened.current === open)) return
    place(open ? content.current!.offsetWidth : 0, !reduceMotion && !still.current && placed.current)
    still.current = false
    opened.current = open
    placed.current = true
  }, [phone, open, place, reduceMotion])
  useEffect(() => {
    if (!phone) return
    const parts = [root.current!, frame.current!, content.current!, page.current!]
    const resize = () => place(opened.current ? content.current!.offsetWidth : 0, false)
    window.addEventListener('resize', resize)
    const sidebarDrawer: SwipedDrawer = {
      isOpen: () => opened.current, width: () => content.current!.offsetWidth, move: shown => place(shown, false),
      settle: (next, speed) => {
        opened.current = next
        place(next ? content.current!.offsetWidth : 0, reduceMotion ? false : speed)
        // The redraw waits: it would hold back the first frames.
        startTransition(() => setOpen(next))
      },
    }
    const stop = drawerSwipe(root.current!, () => searchRef.current ?? backRef.current?.drawer ?? sidebarDrawer, () => searchRef.current || backRef.current ? null : rightRef.current)
    return () => {
      stop()
      window.removeEventListener('resize', resize)
      window.clearTimeout(hiding.current)
      for (const element of parts) element.removeAttribute('style')
      for (const element of background.current) element.style.transform = element.style.transition = ''
      at.current = 0
      following.current = false
      placed.current = false
    }
  }, [phone, place, reduceMotion, setOpen])
  useEffect(() => {
    if (!open || searching) return
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented) setOpen(false) }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [open, searching, setOpen])
  // The page behind the sidebar: `inert` would restyle all of a long chat just as
  // it starts to move. The shade takes the taps, and this the keyboard.
  useEffect(() => {
    if (phone && open && page.current?.contains(document.activeElement) && document.activeElement !== shade.current) (document.activeElement as HTMLElement).blur()
  }, [phone, open])
  const keepOut = (event: FocusEvent<HTMLElement>) => {
    const target = event.relatedTarget === shade.current ? content.current?.querySelector<HTMLElement>('a[href], button, input') : shade.current
    target?.focus()
  }
  // What is at the page's edges keeps clear of the screen's round corners.
  useLayoutEffect(() => {
    if (!phone) return
    const { style } = document.documentElement
    style.setProperty('--screen-corner', `${screenCorners(navigator.userAgent, screen.width, screen.height)}px`)
    return () => { style.removeProperty('--screen-corner') }
  }, [phone])

  const leaveSearch = useCallback(() => setOpen(false, true), [setOpen])
  // A tap outside an open menu (a session's options) only closes the menu: it
  // goes on pointer-down, before the click lands.
  const closesMenu = useRef(false)
  return <SidebarDrawerContext.Provider value={useMemo(() => ({ phone, narrow, open, setOpen, rightRef, setBack }), [phone, narrow, open, setOpen, setBack])}>
    {/* The same elements in both layouts, so turning a phone keeps the chat as it is. */}
    <div ref={root} data-page-layout data-searching={searching || undefined} className={phone ? 'relative flex h-full w-full overflow-hidden' : 'contents'}>
      <div ref={frame} inert={phone && (!open || searching)} className={phone ? 'sidebar-behind-page pointer-events-none absolute inset-y-0 left-0 z-20 overflow-hidden will-change-transform' : 'contents'}>
        <div ref={content} className={phone ? 'pointer-events-auto h-full w-(--drawer-width) will-change-transform' : 'contents'}>{sidebar}</div>
      </div>
      <div ref={page} data-page className={phone ? 'relative z-10 flex h-full w-full min-w-0 will-change-transform' : 'contents'}>
        <div aria-hidden={phone && open || undefined} onFocus={phone && open ? keepOut : undefined} className="contents">
          {/* Its left edge sits on the pages' 16px phone margin. The round ground
              stays while what it holds changes, to go back from a page (PhonePage). */}
          {phone && <div className={`${mobileSidebarToggleButtonClassName} absolute left-4 top-(--page-top) z-30 transition-colors duration-200 ${back ? '!bg-[var(--color-surface-selected)]' : ''}`}>
            <IconButton data-page-menu label="Open sidebar" variant="ghost" inert={back !== null} onClick={() => setOpen(true)} className={ROUND}><Menu size={20} /></IconButton>
            <IconButton data-page-back label={back?.label ?? 'Back'} variant="ghost" inert={back === null} onClick={() => back?.go()} className={`${ROUND} opacity-0`}><ChevronLeft size={24} className="-ml-0.5" /></IconButton>
          </div>}
          {children}
          {/* What scrolls behind the clock, in a web app, fades out under it. */}
          {phone && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[env(safe-area-inset-top,0px)] bg-[linear-gradient(var(--color-surface-page)_35%,transparent)]" />}
        </div>
        {phone && <div className={`absolute inset-0 z-[75] overflow-hidden ${open ? '' : 'pointer-events-none'}`}>
          <button ref={shade} type="button" aria-label="Close sidebar" tabIndex={open ? 0 : -1} aria-hidden={!open} style={{ opacity: 0 }} className="absolute inset-0 h-full w-full cursor-default bg-black/45 will-change-[opacity]"
            onPointerDown={() => { closesMenu.current = Boolean(document.querySelector('[data-radix-popper-content-wrapper]')) }}
            onClick={() => { if (closesMenu.current) closesMenu.current = false; else setOpen(false) }} />
          <div ref={corners} aria-hidden="true" style={{ visibility: 'hidden' }} className="pointer-events-none absolute -right-20 inset-y-0 left-0 rounded-l-(--screen-corner) border border-[var(--color-border-default)]" />
        </div>}
      </div>
      {searching && <SearchOverSidebar swipeRef={searchRef} onClosed={onSearchClosed} onLeave={leaveSearch}>{search}</SearchOverSidebar>}
    </div>
  </SidebarDrawerContext.Provider>
}
