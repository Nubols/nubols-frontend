import { startTransition, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useReducedMotion } from 'framer-motion'
import { FileDiff, Folder, List, PanelLeft, Terminal } from 'lucide-react'
import { useKeyboardHeight } from '#nubols/hooks/useKeyboardHeight'
import { cn } from '#nubols/lib/utils'
import { IconButton, mobileSidebarToggleButtonClassName } from '#nubols/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '#nubols/components/ui/tooltip'
import { SidePanel } from '#nubols/components/ui/side-panel'
import { glide } from '#nubols/lib/glide'
import { NARROW_QUERY } from '#nubols/hooks/usePhone'
import { SidebarDrawerContext } from '#nubols/hooks/sidebarDrawer'
import { useStable } from '#nubols/hooks/useStable'

export type WorkbenchView = 'system-prompt' | 'terminal' | 'review' | 'files'

const workbenchItems: Array<{
  id: WorkbenchView
  label: string
  icon: typeof List
}> = [
  { id: 'system-prompt', label: 'System prompt', icon: List },
  { id: 'terminal', label: 'Terminal', icon: Terminal },
  { id: 'review', label: 'Review', icon: FileDiff },
  { id: 'files', label: 'Files', icon: Folder },
]

const SLIDE_MS = 260
const EASE = 'cubic-bezier(0.4,0,0.2,1)'

function isMobile() {
  return typeof window !== 'undefined' && window.matchMedia?.(NARROW_QUERY).matches
}

export function WorkbenchMenu({
  open,
  onOpenChange,
  tabs,
  activeView,
  onSelect,
  onSelectTab,
  overShader,
  hideToggle = false,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  tabs: WorkbenchView[]
  activeView: WorkbenchView | null
  onSelect: (view: WorkbenchView) => void
  onSelectTab: (view: WorkbenchView | null) => void
  overShader: boolean
  hideToggle?: boolean
  children?: ReactNode
}) {
  const [mobile, setMobile] = useState(isMobile)
  const panelRef = useRef<HTMLDivElement>(null)
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    const media = window.matchMedia(NARROW_QUERY)
    const update = (event: MediaQueryListEvent | MediaQueryList) => setMobile(event.matches)
    update(media)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (!mobile || !open) return
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onOpenChange(false)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [mobile, open, onOpenChange])

  // On a phone a swipe to the left opens it, over the whole screen.
  const { phone, rightRef } = useContext(SidebarDrawerContext)
  const change = useStable(onOpenChange)
  const drawer = phone && !hideToggle
  // What is typed in a tool, such as the terminal's last line, stays above a phone's keyboard.
  const keyboard = useKeyboardHeight(drawer && open, panelRef)
  const opened = useRef(open), at = useRef(0)
  /** Not through React: it follows a finger. It moves as a whole; a width would lay it all out again at each step. */
  const place = useCallback((shown: number, motion: boolean | number) => {
    const panel = panelRef.current
    if (!panel) return
    const { ms, ease } = motion === false ? { ms: 0, ease: 'linear' } : motion === true ? { ms: SLIDE_MS, ease: EASE } : glide(shown - at.current, motion)
    panel.style.transition = `transform ${ms}ms ${ease}, visibility 0s ${shown === 0 ? ms : 0}ms`
    panel.style.transform = `translate3d(${100 - shown / window.innerWidth * 100}%,0,0)`
    panel.style.visibility = shown === 0 ? 'hidden' : 'visible'
    at.current = shown
  }, [])
  const placed = useRef(false)
  useLayoutEffect(() => {
    // Elsewhere its width shows or hides it, with the transition SidePanel gives it: leave that one.
    if (!drawer && panelRef.current) panelRef.current.style.transform = panelRef.current.style.visibility = ''
    // A swipe has already put it there.
    if (drawer && !(placed.current && opened.current === open)) place(open ? window.innerWidth : 0, !reduceMotion && placed.current)
    opened.current = open
    placed.current = drawer
  }, [drawer, open, place, reduceMotion])
  useEffect(() => {
    if (!drawer) return
    const swiped = rightRef.current = {
      isOpen: () => opened.current, width: () => window.innerWidth, move: (shown: number) => place(shown, false),
      settle: (next: boolean, speed: number) => {
        place(next ? window.innerWidth : 0, reduceMotion ? false : speed)
        if (next === opened.current) return
        opened.current = next
        // The redraw waits: it would hold back the first frames.
        startTransition(() => change(next))
      },
    }
    return () => { if (rightRef.current === swiped) rightRef.current = null }
  }, [drawer, rightRef, change, place, reduceMotion])

  return (
    <>
      {!hideToggle && <TooltipProvider delayDuration={400}>
        <Tooltip>
          <TooltipTrigger asChild>
            <IconButton
              label={open ? 'Close workspace tools' : 'Open workspace tools'}
              aria-expanded={open}
              aria-controls="workspace-tools-sidebar"
              variant="ghost"
              size={mobile ? 'default' : 'small'}
              onClick={() => onOpenChange(!open)}
              className={cn(
                'absolute z-[70]',
                // On phones it matches the left sidebar button. On desktop it
                // mirrors the sidebar's collapse button: 32px, centred in the
                // 64px header, as far from the right edge as from the top.
                mobile
                  ? ['right-4 top-[calc(var(--desktop-titlebar-height,0px)+var(--page-top))]', mobileSidebarToggleButtonClassName]
                  : 'right-4 top-[calc(var(--desktop-titlebar-height,0px)+1rem)] border-0 bg-[var(--color-surface-sidebar)] text-[var(--color-text-muted)] hover:!bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]',
              )}
            >
              <PanelLeft size={mobile ? 20 : 14} className="rotate-180" />
            </IconButton>
          </TooltipTrigger>
          <TooltipContent side="bottom">{open ? 'Close workspace tools' : 'Workspace tools'}</TooltipContent>
        </Tooltip>
      </TooltipProvider>}

      <SidePanel panelRef={panelRef} id="workspace-tools-sidebar" label="Workspace tools" open={open} mobile={mobile} drawer={drawer} overShader={overShader}>
        <div className={cn('relative shrink-0 bg-[var(--color-surface-sidebar)]', hideToggle
          // Over the whole window, macOS draws its buttons on this corner.
          ? mobile && 'pt-[var(--desktop-sidebar-top-inset,0px)]' : 'pt-[var(--desktop-titlebar-height,0px)]')}>
          <div data-tauri-drag-region aria-hidden="true" className="absolute inset-x-0 top-0 h-[var(--desktop-titlebar-height,0px)]" />
          {/* On desktop the header matches the left sidebar's: 64px tall, 32px
              buttons centred in it, the first one as far from the left edge as from the top. */}
          {/* Where the host draws the window buttons, the tools share their row.
              The lines stack upwards: when both do not fit, the space for the
              window buttons keeps the top line and the tools drop below it. */}
          <div className={cn('flex min-w-0', hideToggle
            ? ['flex-wrap-reverse pl-1 [--strip:var(--desktop-titlebar-height,2.25rem)]',
              // A line under the row; drawn inside it, so it adds no height.
              activeView !== null && 'after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-[var(--color-border-subtle)]']
            : ['items-center gap-1', // Its icons are level with the button at the right.
              mobile ? 'h-[calc(var(--page-top)+var(--page-button)+0.75rem)] px-3 pr-20 pt-(--page-top) pb-3' : 'h-16 px-4 pr-16'])}>
          {/* One icon per tool. Clicking opens it; clicking the open one
              returns to the tool list, keeping its state (terminals). The
              list itself shows the same tools, so the icons wait until one is open. */}
          <TooltipProvider delayDuration={400}>
            <div role="toolbar" hidden={activeView === null} aria-label="Workspace tools" className={cn('relative flex items-center', hideToggle ? 'h-(--strip) shrink-0 gap-1' : 'h-full min-w-0 flex-1 gap-0.5')}>
              {workbenchItems.map(({ id, label, icon: Icon }) => {
                const selected = id === activeView
                return (
                  <Tooltip key={id}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label={label}
                        aria-pressed={selected}
                        onClick={() => (selected ? onSelectTab(null) : onSelect(id))}
                        className={cn(
                          'workbench-tab-focus grid shrink-0 place-items-center rounded-lg transition-colors',
                          // In the window buttons' row: 28px in 36px, the same 4px above, below and at the panel's edge.
                          hideToggle ? 'size-(--control-height-xs)' : mobile ? 'size-(--page-button)' : 'size-(--control-height-sm)',
                          selected
                            ? 'bg-[var(--color-surface-tab-selected)] text-[var(--color-text-primary)]'
                            : 'text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]',
                        )}
                      >
                        <Icon size={mobile && !hideToggle ? 20 : 15} />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">{label}</TooltipContent>
                  </Tooltip>
                )
              })}
            </div>
          </TooltipProvider>
          {hideToggle && <div aria-hidden="true" className="pointer-events-none h-(--strip) shrink-0 grow basis-[calc(var(--desktop-window-controls-width,0px)+0.5rem)]" />}
          </div>
        </div>
        <div style={{ marginBottom: keyboard || undefined }} className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
          <div className={cn('absolute inset-0', activeView === null && 'invisible pointer-events-none')}>
            {children}
          </div>
          {activeView === null && (
            <nav aria-label="Workspace tools" className="m-auto w-[min(30rem,calc(100%-2rem))] space-y-1">
              {workbenchItems.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-current={tabs.includes(id) ? 'page' : undefined}
                  onClick={() => onSelect(id)}
                  // A `control` row: padding and icon follow the text, which on
                  // phones grows to the 16px, 44px touch size (`mobile-control`).
                  // The icon is never smaller than the sidebar's 15px.
                  className="control mobile-control hit-gap flex w-full bg-[var(--color-surface-panel)] text-left text-ui-sm leading-[1.5] text-[var(--color-text-secondary)] transition-colors [--gap:0.25rem] [--icon:max(15px,calc(var(--cap)*1.5))] [--pad:calc(10/12)] [--round:0.5] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]"
                >
                  <Icon className="text-[var(--color-text-muted)]" />
                  <span>{label}</span>
                </button>
              ))}
            </nav>
          )}
        </div>
      </SidePanel>
    </>
  )
}
