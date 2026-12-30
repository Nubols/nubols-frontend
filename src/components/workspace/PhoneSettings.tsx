import { useCallback, useLayoutEffect, useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useReducedMotion } from 'framer-motion'
import { cn } from '#nubols/lib/utils'
import { Button, IconButton } from '#nubols/components/ui/button'
import { ScrollArea } from '#nubols/components/ui/scroll-area'
import { drawerSwipe } from '#nubols/lib/drawerSwipe'
import { sheetPull } from '#nubols/lib/sheetPull'
import { glide } from '#nubols/lib/glide'
import { SHEET_EASE, SHEET_MS } from '#nubols/lib/sheet'
import type { SettingsSection } from './SettingsShell'

/** The title's strip, which always pulls the sheet. */
const TITLE_HEIGHT = 72
/** Never `none`: in a list with other properties the browser would drop it all and keep the last animation. */
const moved = (ms: number, ease = `cubic-bezier(${SHEET_EASE.join(',')})`) => `transform ${ms}ms ${ease}`

/**
 * Settings on a phone: a sheet from the bottom with a list of its sections,
 * each on a screen of its own that comes from the right. A swipe to the right
 * goes back to the list; a pull down closes it all, by its title or from the top
 * of a screen.
 */
export function PhoneSettings({ title, groups, active, listed, onSection, onList, onClose, children }: {
  title: string
  groups: Record<string, SettingsSection[]>
  active: SettingsSection | undefined
  /** The list shows, not the active section. */
  listed: boolean
  onSection: (section: string) => void
  onList: () => void
  onClose: () => void
  children: ReactNode
}) {
  const sheet = useRef<HTMLElement>(null), list = useRef<HTMLDivElement>(null), page = useRef<HTMLDivElement>(null)
  const listScroll = useRef<HTMLDivElement>(null), pageScroll = useRef<HTMLDivElement>(null)
  const reduceMotion = useReducedMotion() ?? false
  const at = useRef(0), leaving = useRef(0)
  useEffect(() => () => window.clearTimeout(leaving.current), [])

  /**
   * From 0, the list, to 1, the section, which comes from the right over the
   * list while the list moves a little aside. The button stays in its place and
   * changes; the section's title appears once there is room for it.
   * `motion`: at once, as a tap does, or from a finger's speed.
   */
  const place = useCallback((shown: number, motion: boolean | number) => {
    const element = sheet.current
    if (!element || !list.current || !page.current) return
    const animated = motion !== false && !reduceMotion
    const { ms, ease } = animated && typeof motion === 'number' ? glide((shown - at.current) * element.clientWidth, motion) : { ms: animated ? SHEET_MS : 0, ease: undefined }
    at.current = shown
    page.current.style.transition = `${moved(ms, ease)}, visibility 0s ${shown === 0 ? ms : 0}ms`
    page.current.style.transform = `translateX(${(1 - shown) * 100}%)`
    page.current.style.visibility = shown === 0 ? 'hidden' : 'visible'
    list.current.style.transition = moved(ms, ease)
    list.current.style.transform = `translateX(${shown * -30}%)`
    const fade = (part: HTMLElement | null, opacity: number) => {
      if (!part) return
      part.style.transition = animated ? `opacity ${ms * 0.6}ms ease-out` : 'none'
      part.style.opacity = String(Math.min(1, Math.max(0, opacity)))
    }
    fade(element.querySelector('[data-settings-close]'), 1 - shown)
    fade(element.querySelector('[data-settings-back]'), shown)
    fade(page.current.querySelector('h2'), (shown - 0.4) * 2)
  }, [reduceMotion])

  const placed = useRef(false)
  useLayoutEffect(() => {
    place(listed ? 0 : 1, placed.current)
    placed.current = true
  }, [listed, place])
  // Each section starts at its top.
  useLayoutEffect(() => { if (!listed) pageScroll.current?.scrollTo({ top: 0 }) }, [listed, active?.id])

  useEffect(() => {
    const element = sheet.current!
    const width = () => element.clientWidth
    const back = {
      isOpen: () => false, width, move: (shown: number) => place(1 - shown / width(), false),
      // Moves at once: React draws the change a little later.
      settle: (back: boolean, speed: number) => { place(back ? 0 : 1, speed); if (back) onList() },
    }
    const stopSwipe = drawerSwipe(element, () => listed ? null : back, () => null)
    let pulled = 0
    const stopPull = sheetPull(element, {
      byTitle: y => y - element.getBoundingClientRect().top < TITLE_HEIGHT,
      atTop: () => ((listed ? listScroll : pageScroll).current?.scrollTop ?? 0) <= 0,
      move: down => { pulled = down; element.style.transition = 'none'; element.style.transform = `translateY(${down}px)` },
      settle: (close, speed) => {
        if (reduceMotion) { element.style.transform = ''; if (close) onClose(); return }
        const { ms, ease } = glide(close ? element.offsetHeight - pulled : pulled, speed)
        element.style.transition = moved(ms, ease)
        element.style.transform = close ? `translateY(${element.offsetHeight}px)` : ''
        if (!close) return
        // Gone from sight, it closes; what is behind can be used from then on.
        const around = element.closest<HTMLElement>('.modal-backdrop')
        const taps = around?.style.pointerEvents ?? '' // the dialog's own
        if (around) around.style.pointerEvents = 'none'
        leaving.current = window.setTimeout(() => {
          onClose()
          // Opened again before it was gone, it is the same sheet.
          leaving.current = window.setTimeout(() => { element.style.transform = ''; if (around) around.style.pointerEvents = taps }, SHEET_MS)
        }, ms)
      },
    })
    return () => { stopSwipe(); stopPull() }
  }, [listed, onList, onClose, place, reduceMotion])

  return (
    <section ref={sheet} aria-label={title}
      className="settings-shell settings-sheet relative h-[calc(100dvh-env(safe-area-inset-top,0px)-0.75rem)] w-full rounded-t-[2rem] text-[var(--color-text-primary)]">
      {/* The one rounded clip, for whatever slides inside: with another inside it,
          Chrome loses a corner. */}
      <div className="absolute inset-0 isolate overflow-hidden rounded-[inherit]">
      <Screen ref={list} scrollRef={listScroll} title={title} inert={!listed}>
        <nav aria-label="Settings sections" className="space-y-6">
          {Object.entries(groups).map(([group, items]) => <div key={group}>
            <p className="mb-2 px-4 text-ui-sm font-medium text-[var(--color-text-muted)]">{group}</p>
            <div className="settings-group !px-0">
              {items.map(section => (
                <Button key={section.id} variant="ghost" data-settings-section={section.id} onClick={() => onSection(section.id)}
                  className="group/row h-[3.25rem] w-full items-center justify-start gap-3.5 rounded-none border-0 py-0 pl-4 pr-0 text-left text-ui-md font-normal text-[var(--color-text-primary)] [&_svg]:!size-[19px]">
                  <span aria-hidden="true" className="flex shrink-0">{section.icon}</span>
                  <span className="flex h-full min-w-0 flex-1 items-center gap-2 border-t border-[var(--color-border-subtle)] pr-3.5 group-first/row:border-transparent">
                    <span className="min-w-0 flex-1 truncate">{section.label}</span>
                    {section.notice && <span className="flex shrink-0 items-center gap-1.5 text-ui-sm text-[var(--color-text-muted)]">
                      <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--color-status-info)]" />{section.notice}
                    </span>}
                    <ChevronRight aria-hidden="true" className="shrink-0 text-[var(--color-text-disabled)]" />
                  </span>
                </Button>
              ))}
            </div>
          </div>)}
        </nav>
      </Screen>
      <Screen ref={page} scrollRef={pageScroll} title={active?.label ?? title} inert={listed} className="rounded-l-[2rem]">
        {children}
      </Screen>
      </div>
      {/* The button's round ground stays while what it holds changes. */}
      <span aria-hidden="true" className="absolute left-4 top-4 z-10 size-10 rounded-full border border-[var(--color-border-default)] bg-[var(--settings-card)]" />
      <IconButton data-settings-close label="Close settings" variant="ghost" className={roundClassName} inert={!listed} onClick={onClose}><X size={20} /></IconButton>
      <IconButton data-settings-back label="Back to settings" variant="ghost" className={roundClassName} inert={listed} onClick={onList}><ChevronLeft size={22} className="-ml-0.5" /></IconButton>
    </section>
  )
}

const roundClassName = 'absolute left-4 top-4 z-10 flex size-10 items-center justify-center rounded-full border-0 text-[var(--color-text-primary)]'

/** One screen of the sheet: its title, and what scrolls below it. */
function Screen({ ref, scrollRef, title, inert, className, children }: {
  ref: RefObject<HTMLDivElement | null>
  scrollRef: RefObject<HTMLDivElement | null>
  title: string
  inert: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div ref={ref} inert={inert} className={cn('absolute inset-0 bg-[var(--settings-sheet)] will-change-transform', className)}>
      <ScrollArea className="h-full" viewportRef={scrollRef} viewportClassName="overscroll-contain" scrollbarClassName="!top-[4.5rem] !bottom-0 mr-0.5">
        <div className="w-full px-4 pt-20 pb-[calc(var(--page-edge)+env(safe-area-inset-bottom,0px)+1.5rem)]">{children}</div>
      </ScrollArea>
      {/* What scrolls below it stays in sight, fainter towards the top. */}
      <header className="pointer-events-none absolute inset-x-0 top-0 h-24 rounded-tl-[inherit] bg-[linear-gradient(color-mix(in_srgb,var(--settings-sheet)_92%,transparent),color-mix(in_srgb,var(--settings-sheet)_82%,transparent)_45%,color-mix(in_srgb,var(--settings-sheet)_40%,transparent)_75%,transparent)]">
        <h2 className="absolute inset-x-16 top-4 flex h-10 items-center justify-center text-ui-lg font-semibold"><span className="truncate">{title}</span></h2>
      </header>
    </div>
  )
}
