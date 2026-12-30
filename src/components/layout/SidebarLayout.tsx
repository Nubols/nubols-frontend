import { Menu } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useReducedMotion } from 'framer-motion'
import { IconButton, mobileSidebarToggleButtonClassName } from '#nubols/components/ui/button'
import { SidebarDrawerContext } from '#nubols/hooks/sidebarDrawer'
import { usePhone } from '#nubols/hooks/usePhone'
import { drawerSwipe } from '#nubols/lib/drawerSwipe'

const SLIDE_MS = 340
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
  const page = useRef<HTMLDivElement>(null), cover = useRef<HTMLDivElement>(null)
  const hiding = useRef(0), opened = useRef(false), placed = useRef(false)

  /**
   * Shows that much of the sidebar. Not through React: it follows a finger. The
   * page may be see-through (it shows the shader), so the sidebar sits in a
   * window that ends exactly where the page starts.
   */
  const place = useCallback((shown: number, animate: boolean) => {
    if (!frame.current || !content.current || !page.current || !cover.current) return
    const width = frame.current.offsetWidth
    const moved = `${SLIDE_MS}ms ${EASE}`
    window.clearTimeout(hiding.current)
    for (const element of [frame.current, content.current, page.current]) element.style.transition = animate ? `transform ${moved}` : 'none'
    cover.current.style.transition = animate ? `opacity ${moved}` : 'none'
    frame.current.style.visibility = 'visible'
    frame.current.style.transform = `translate3d(${shown - width}px,0,0)`
    content.current.style.transform = `translate3d(${(width - shown) * (1 - DRIFT)}px,0,0)`
    page.current.style.transform = `translate3d(${shown}px,0,0)`
    cover.current.style.opacity = String(shown / width)
    if (shown > 0) return
    const rest = () => {
      if (frame.current) frame.current.style.visibility = 'hidden'
      // At rest it is no layer of its own, so what is fixed in it stays on the screen.
      if (page.current) page.current.style.transform = ''
    }
    if (animate) hiding.current = window.setTimeout(rest, SLIDE_MS)
    else rest()
  }, [])

  useLayoutEffect(() => {
    // A swipe has already put it there.
    if (!phone || (placed.current && opened.current === open)) return
    place(open ? frame.current!.offsetWidth : 0, !reduceMotion && placed.current)
    opened.current = open
    placed.current = true
  }, [phone, open, place, reduceMotion])
  useEffect(() => {
    if (!phone) return
    const parts = [frame.current!, content.current!, page.current!]
    const resize = () => place(opened.current ? frame.current!.offsetWidth : 0, false)
    window.addEventListener('resize', resize)
    const stop = drawerSwipe(root.current!, {
      isOpen: () => opened.current, width: () => frame.current!.offsetWidth, move: shown => place(shown, false),
      settle: next => {
        opened.current = next
        place(next ? frame.current!.offsetWidth : 0, !reduceMotion)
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
      <div ref={frame} inert={phone && !open} className={phone ? 'absolute inset-y-0 left-0 z-20 w-[min(88vw,24rem)] overflow-hidden' : 'contents'}>
        <div ref={content} className={phone ? 'h-full w-full' : 'contents'}>{sidebar}</div>
      </div>
      <div ref={page} data-page className={phone ? 'relative z-10 flex h-full w-full min-w-0' : 'contents'}>
        <div inert={open} className="contents">
          {phone && <IconButton label="Open sidebar" variant="ghost" onClick={() => setOpen(true)}
            // Its left edge sits on the pages' 16px phone margin.
            className={`${mobileSidebarToggleButtonClassName} absolute left-4 top-3 z-30`}><Menu size={18} /></IconButton>}
          {children}
        </div>
        {phone && <div ref={cover} style={{ opacity: 0 }} className={`absolute inset-0 z-[75] overflow-hidden ${open ? '' : 'pointer-events-none'}`}>
          <button type="button" aria-label="Close sidebar" tabIndex={open ? 0 : -1} aria-hidden={!open} className="absolute inset-0 h-full w-full cursor-default bg-black/45"
            onPointerDown={() => { closesMenu.current = Boolean(document.querySelector('[data-radix-popper-content-wrapper]')) }}
            onClick={() => { if (closesMenu.current) closesMenu.current = false; else setOpen(false) }} />
          {/* Rounds the page's corners: its shadow paints what is outside them as the sidebar. */}
          <div aria-hidden="true" className="pointer-events-none absolute -right-10 inset-y-0 left-0 rounded-[2.5rem] border border-[var(--color-border-default)] shadow-[0_0_0_2.5rem_var(--color-surface-sidebar)]" />
        </div>}
      </div>
    </div>
  </SidebarDrawerContext.Provider>
}
