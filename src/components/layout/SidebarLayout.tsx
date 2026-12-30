import { Menu } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useReducedMotion } from 'framer-motion'
import { IconButton, mobileSidebarToggleButtonClassName } from '#nubols/components/ui/button'
import { SidebarDrawerContext } from '#nubols/hooks/sidebarDrawer'
import { usePhone } from '#nubols/hooks/usePhone'
import { screenCorners } from '#nubols/lib/screenCorners'
import { drawerSwipe } from '#nubols/lib/drawerSwipe'

const SLIDE_MS = 340
const ROUND_MS = 100
const EASE = 'cubic-bezier(0.32,0.72,0,1)'
/** How far the sidebar itself drifts while the page uncovers it, as a share of its width. */
const DRIFT = 0.12

/**
 * The sidebar and the page. On a PC they are side by side. On a phone the
 * sidebar waits behind: the page slides to the right, with its button or a
 * swipe, and shows it.
 */
export function SidebarLayout({ sidebar, children }: { sidebar: ReactNode; children: ReactNode }) {
  const phone = usePhone()
  const [wanted, setOpen] = useState(false)
  const open = phone && wanted
  // Back on a phone, it starts closed.
  if (!phone && wanted) setOpen(false)
  const reduceMotion = useReducedMotion()
  const root = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null), content = useRef<HTMLDivElement>(null)
  const page = useRef<HTMLDivElement>(null), shade = useRef<HTMLButtonElement>(null), corners = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null)
  const hiding = useRef(0), opened = useRef(false), placed = useRef(false)

  /**
   * Shows that much of the sidebar. Not through React: it follows a finger. The
   * page may be see-through (it shows the shader), so the sidebar sits in a
   * window that ends exactly at the page's edge, along its round corners.
   */
  const place = useCallback((shown: number, animate: boolean) => {
    if (!root.current || !frame.current || !content.current || !page.current || !shade.current || !corners.current || !button.current) return
    const width = content.current.offsetWidth
    const moved = `${SLIDE_MS}ms ${EASE}`
    window.clearTimeout(hiding.current)
    for (const element of [frame.current, content.current, page.current]) element.style.transition = animate ? `transform ${moved}` : 'none'
    shade.current.style.transition = animate ? `opacity ${moved}` : 'none'
    frame.current.style.visibility = 'visible'
    frame.current.style.transform = `translate3d(${shown - width}px,0,0)`
    content.current.style.transform = `translate3d(${(width - shown) * (1 - DRIFT)}px,0,0)`
    page.current.style.transform = `translate3d(${shown}px,0,0)`
    shade.current.style.opacity = String(shown / width)
    // It would sit across the round corner, and has nothing to do meanwhile.
    button.current.style.transition = animate ? `opacity ${ROUND_MS * 2}ms ease-out ${shown === 0 ? SLIDE_MS - ROUND_MS * 2 : 0}ms` : 'none'
    button.current.style.opacity = String(Math.max(0, 1 - shown / 60))
    // Round from the first pixel until the page is back, where the screen's own corners take over.
    corners.current.style.visibility = 'visible'
    page.current.style.clipPath = 'inset(0 round var(--page-corner) 0 0 var(--page-corner))'
    root.current.style.transition = `--page-corner ${ROUND_MS}ms ease-out ${shown === 0 && animate ? SLIDE_MS - ROUND_MS : 0}ms`
    root.current.style.setProperty('--page-corner', shown === 0 ? '0px' : `${screenCorners(navigator.userAgent, screen.width, screen.height)}px`)
    if (shown > 0) return
    const rest = () => {
      if (frame.current) frame.current.style.visibility = 'hidden'
      if (corners.current) corners.current.style.visibility = 'hidden'
      // At rest it is no layer of its own, so what is fixed in it stays on the screen.
      if (page.current) page.current.style.transform = page.current.style.clipPath = ''
    }
    if (animate) hiding.current = window.setTimeout(rest, SLIDE_MS)
    else rest()
  }, [])

  useLayoutEffect(() => {
    // A swipe has already put it there.
    if (!phone || (placed.current && opened.current === open)) return
    place(open ? content.current!.offsetWidth : 0, !reduceMotion && placed.current)
    opened.current = open
    placed.current = true
  }, [phone, open, place, reduceMotion])
  useEffect(() => {
    if (!phone) return
    const parts = [root.current!, frame.current!, content.current!, page.current!]
    const resize = () => place(opened.current ? content.current!.offsetWidth : 0, false)
    window.addEventListener('resize', resize)
    const stop = drawerSwipe(root.current!, {
      isOpen: () => opened.current, width: () => content.current!.offsetWidth, move: shown => place(shown, false),
      settle: next => {
        opened.current = next
        place(next ? content.current!.offsetWidth : 0, !reduceMotion)
        setOpen(next)
      },
    })
    return () => {
      stop()
      window.removeEventListener('resize', resize)
      window.clearTimeout(hiding.current)
      for (const element of parts) element.removeAttribute('style')
      placed.current = false
    }
  }, [phone, place, reduceMotion])
  useEffect(() => {
    if (!open) return
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [open])

  // A tap outside an open menu (a session's options) only closes the menu: it
  // goes on pointer-down, before the click lands.
  const closesMenu = useRef(false)
  return <SidebarDrawerContext.Provider value={useMemo(() => ({ phone, open, setOpen }), [phone, open])}>
    {/* The same elements in both layouts, so turning a phone keeps the chat as it is. */}
    <div ref={root} className={phone ? 'relative flex h-full w-full overflow-hidden' : 'contents'}>
      <div ref={frame} inert={phone && !open} className={phone ? 'sidebar-behind-page pointer-events-none absolute inset-y-0 left-0 z-20 overflow-hidden' : 'contents'}>
        <div ref={content} className={phone ? 'pointer-events-auto h-full w-(--drawer-width)' : 'contents'}>{sidebar}</div>
      </div>
      <div ref={page} data-page className={phone ? 'relative z-10 flex h-full w-full min-w-0' : 'contents'}>
        <div inert={open} className="contents">
          {phone && <IconButton ref={button} label="Open sidebar" variant="ghost" onClick={() => setOpen(true)}
            // Its left edge sits on the pages' 16px phone margin.
            className={`${mobileSidebarToggleButtonClassName} absolute left-4 top-3 z-30`}><Menu size={18} /></IconButton>}
          {children}
        </div>
        {phone && <div className={`absolute inset-0 z-[75] overflow-hidden ${open ? '' : 'pointer-events-none'}`}>
          <button ref={shade} type="button" aria-label="Close sidebar" tabIndex={open ? 0 : -1} aria-hidden={!open} style={{ opacity: 0 }} className="absolute inset-0 h-full w-full cursor-default bg-black/45"
            onPointerDown={() => { closesMenu.current = Boolean(document.querySelector('[data-radix-popper-content-wrapper]')) }}
            onClick={() => { if (closesMenu.current) closesMenu.current = false; else setOpen(false) }} />
          <div ref={corners} aria-hidden="true" style={{ visibility: 'hidden' }} className="pointer-events-none absolute -right-20 inset-y-0 left-0 rounded-l-(--page-corner) border border-[var(--color-border-default)]" />
        </div>}
      </div>
    </div>
  </SidebarDrawerContext.Provider>
}
