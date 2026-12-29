import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '#nubols/lib/utils'
import { floatingSurfaceVariants, menuIconClassName } from './floating-variants'
import { chooseOption } from './selection'
import { debugSafePolygon, insideConvex, safePolygon, safePolygonView, type Point } from './safe-polygon'

export interface HoverMenuItem {
  label: string
  icon?: ReactNode
  /** Runs on click. An item with a panel and onSelect shows the panel on
   *  hover and selects on click; without onSelect, click opens the flyout. */
  onSelect?: () => void
  /** The current choice: marked with a check. */
  active?: boolean
  disabled?: boolean
  tone?: 'default' | 'danger'
  /** Shown to the right on hover: more items… */
  submenu?: HoverMenuItem[]
  /** …or any content, such as usage bars. */
  panel?: ReactNode
  /** Right-aligned hint: a version, a shortcut. */
  detail?: ReactNode
  /** Draws a divider above this item. */
  separated?: boolean
  /** Names the group that starts at this item. */
  heading?: string
}

/** A cursor that rests this long on another item inside the safe polygon switches to it. */
const REST_MS = 50
/** Flyouts keep this far from the window edges. */
const VIEWPORT_MARGIN = 8
const DRILL_IN_QUERY = '(max-width: 639px), (hover: none)'

/** Phones and touch screens have no room or hover for side flyouts. */
function useDrillIn(): boolean {
  const [drillIn, setDrillIn] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(DRILL_IN_QUERY).matches === true)
  useEffect(() => {
    const query = window.matchMedia?.(DRILL_IN_QUERY)
    if (!query) return
    const update = () => setDrillIn(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return drillIn
}

/**
 * A menu whose items can open a flyout to the right on hover or click, like
 * desktop app menus. Flyouts can nest. `onDone` runs after an action so the
 * owner can close the whole menu. On phones and touch screens a flyout opens
 * in place of the menu instead, with a row that goes back.
 */
export function HoverMenu({ items, onDone, className, flyoutAlign = 'top', onDrill }: {
  items: HoverMenuItem[]
  onDone: () => void
  className?: string
  /** 'bottom' lines a flyout's bottom up with its item, for menus that open upward. */
  flyoutAlign?: 'top' | 'bottom'
  /** Tells a parent menu this one drilled in or back out, so only the innermost back row shows. */
  onDrill?: (drilled: boolean) => void
}) {
  const [open, setOpen] = useState<number | null>(null)
  const [drilled, setDrilledIndex] = useState<number | null>(null)
  // A drilled-in submenu shows its own back row in place of this one.
  const [nestedDrilled, setNestedDrilled] = useState(false)
  const setDrilled = (index: number | null) => {
    setDrilledIndex(index)
    setNestedDrilled(false)
    onDrill?.(index !== null)
  }
  const drillIn = useDrillIn()
  const show = (index: number | null) => setOpen(index)
  const rootRef = useRef<HTMLDivElement>(null)
  const flyoutRef = useRef<HTMLDivElement>(null)
  const itemsRef = useRef(items)
  // A ref, so parent re-renders do not reset the polygon mid-move.
  useLayoutEffect(() => { itemsRef.current = items })

  // Safe polygon (safe-polygon.ts): while a flyout is open, every pointer
  // move redraws the polygon from the cursor to the flyout's four corners.
  // A move that stays inside it keeps the flyout open, even across other
  // items or empty space. Leaving it, or resting on another item for
  // REST_MS, drops the polygon and hands over to what is under the cursor:
  // its flyout opens, or none.
  useEffect(() => {
    if (drillIn || open === null) return
    let apex: Point | null = null
    let rest: ReturnType<typeof setTimeout> | undefined
    // The open flyout and any flyouts open inside it.
    const boxes = () => {
      const flyout = flyoutRef.current
      return flyout ? [flyout, ...flyout.querySelectorAll('[data-flyout]')].map(el => el.getBoundingClientRect()) : []
    }
    const view = debugSafePolygon() ? safePolygonView() : null
    const draw = (point: Point | null) => view?.draw(point && flyoutRef.current ? safePolygon(point, boxes()) : null)
    const rowOf = (target: EventTarget | null): number | null => {
      const row = target instanceof Element ? target.closest<HTMLElement>('[data-menu-row]') : null
      if (!row || row.closest('[role="menu"]') !== rootRef.current) return null
      return Number(row.dataset.menuRow)
    }
    const hasFlyout = (index: number | null) => {
      const item = index === null ? undefined : itemsRef.current[index]
      return Boolean(item && !item.disabled && (item.submenu?.length || item.panel))
    }
    const settle = (point: Point) => {
      clearTimeout(rest)
      draw(null)
      const index = rowOf(document.elementFromPoint(point.x, point.y))
      setOpen(hasFlyout(index) ? index : null)
    }
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      const point = { x: event.clientX, y: event.clientY }
      const flyout = flyoutRef.current
      const target = event.target instanceof Node ? event.target : null
      if ((flyout && target && flyout.contains(target)) || rowOf(target) === open) {
        clearTimeout(rest)
        apex = point
        draw(flyout && target && flyout.contains(target) ? null : point)
        return
      }
      if (apex && flyout && insideConvex(point, safePolygon(apex, boxes()))) {
        apex = point
        draw(point)
        clearTimeout(rest)
        // Inside the polygon the flyout stays open. Only resting on another
        // item of this menu hands over to it; resting on empty space does not.
        rest = setTimeout(() => {
          if (rowOf(document.elementFromPoint(point.x, point.y)) !== null) settle(point)
        }, REST_MS)
        return
      }
      settle(point)
    }
    document.addEventListener('pointermove', move)
    return () => {
      document.removeEventListener('pointermove', move)
      clearTimeout(rest)
      view?.remove()
    }
  }, [open, drillIn])

  const drilledItem = drillIn && drilled !== null ? items[drilled] : undefined
  if (drilledItem) {
    return (
      <div role="menu" className={cn('flex min-w-0 flex-col', className)}>
        {!nestedDrilled && <>
        <button
          type="button"
          role="menuitem"
          onClick={() => setDrilled(null)}
          className="control mobile-menu-control flex w-full text-left text-ui-sm leading-[1.5] outline-none transition-colors [--pad:calc(7/12)] [--round:0.5] text-[var(--color-text-primary)] hover:bg-[var(--color-surface-menu-hover)] focus-visible:bg-[var(--color-surface-menu-hover)]"
        >
          <ChevronLeft className="text-[var(--color-text-muted)]" />
          <span className="min-w-0 flex-1 truncate font-medium">{drilledItem.label}</span>
        </button>
        <div role="separator" className="mx-1 my-1 h-px bg-[var(--color-border-subtle)]" />
        </>}
        <div className="min-w-0 max-w-full overflow-x-hidden">
          {drilledItem.panel ?? <HoverMenu items={drilledItem.submenu ?? []} onDone={onDone} flyoutAlign={flyoutAlign} onDrill={setNestedDrilled} />}
        </div>
      </div>
    )
  }

  return (
    <div ref={rootRef} role="menu" className={cn('flex flex-col', className)}>
      {items.map((item, index) => {
        const flyout = Boolean(item.submenu?.length || item.panel)
        const expanded = open === index
        return (
          <div key={`${index} ${item.label}`} className="relative">
            {item.separated && <div role="separator" className="mx-1 my-1 h-px bg-[var(--color-border-subtle)]" />}
            {item.heading && <p className="px-2 pt-1 pb-1.5 text-ui-xs text-[var(--color-text-disabled)] select-none">{item.heading}</p>}
            {/* With no flyout open, hovering opens one; once open, the safe polygon decides. */}
            <div
              data-menu-row={index}
              className="flex items-center"
              onPointerEnter={drillIn || open !== null ? undefined : event => {
                if (event.pointerType !== 'touch' && flyout && !item.disabled) show(index)
              }}
            >
              <button
                type="button"
                role="menuitem"
                aria-haspopup={flyout ? 'menu' : undefined}
                aria-expanded={flyout ? expanded : undefined}
                aria-current={item.active || undefined}
                disabled={item.disabled}
                onClick={() => {
                  if (flyout && !item.onSelect) {
                    if (drillIn) setDrilled(index)
                    else show(expanded ? null : index)
                    return
                  }
                  chooseOption({ selected: Boolean(item.active), select: () => item.onSelect?.(), close: onDone })
                }}
                onKeyDown={event => {
                  if (flyout && event.key === 'ArrowRight') { event.preventDefault(); show(index) }
                  if (event.key === 'ArrowLeft' || event.key === 'Escape') { if (expanded) { event.stopPropagation(); show(null) } }
                }}
                className={cn(
                  // A `control` row (index.css): 32px at 12px text, padding and icon
                  // spacing from the type.
                  'control mobile-menu-control flex w-full text-left text-ui-sm leading-[1.5] outline-none transition-colors [--pad:calc(7/12)] [--round:0.5] disabled:pointer-events-none disabled:text-[var(--color-text-disabled)]',
                  item.tone === 'danger'
                    ? 'text-[var(--color-status-danger)] hover:bg-[var(--color-status-danger-surface-muted)] hover:text-[var(--color-status-danger-strong)]'
                    : cn(
                      'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-menu-hover)] hover:text-[var(--color-text-primary)] focus-visible:bg-[var(--color-surface-menu-hover)]',
                      expanded && 'bg-[var(--color-surface-menu-hover)] text-[var(--color-text-primary)]',
                    ),
                )}
              >
                {item.icon && <span className={cn(menuIconClassName, item.tone === 'danger' ? 'text-current' : 'text-[var(--color-text-muted)]')}>{item.icon}</span>}
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.detail && <span className="inline-small shrink-0 text-[0.92em] text-[var(--color-text-disabled)]">{item.detail}</span>}
                {item.active && <Check aria-label="Current" className="text-[var(--color-text-secondary)]" />}
                {flyout && !(drillIn && item.onSelect) && <ChevronRight className="text-[var(--color-text-disabled)]" />}
              </button>
              {/* Selectable items with details: the row selects, the chevron opens the details. */}
              {flyout && drillIn && item.onSelect && (
                <button
                  type="button"
                  aria-label={`Details for ${item.label}`}
                  onClick={() => setDrilled(index)}
                  className="control mobile-menu-control control-square shrink-0 text-ui-sm leading-[1.5] text-[var(--color-text-disabled)] outline-none [--pad:calc(7/12)] [--round:0.5] hover:bg-[var(--color-surface-menu-hover)] hover:text-[var(--color-text-primary)] focus-visible:bg-[var(--color-surface-menu-hover)]"
                >
                  {/* The rows' chevron size: a square keeps its icon's own size otherwise. */}
                  <ChevronRight style={{ width: 'var(--icon)', height: 'var(--icon)' }} />
                </button>
              )}
            </div>
            {flyout && expanded && !drillIn && (
              <Flyout ref={flyoutRef} align={flyoutAlign} scroll={Boolean(item.panel)}>
                {item.panel ?? <HoverMenu items={item.submenu ?? []} onDone={onDone} flyoutAlign={flyoutAlign} />}
              </Flyout>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** Opens to the right of its item, or to the left when the window has no room. */
function Flyout({ ref, align, scroll, children }: { ref: RefObject<HTMLDivElement | null>; align: 'top' | 'bottom'; scroll: boolean; children: ReactNode }) {
  const [side, setSide] = useState<'right' | 'left'>('right')
  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect()
    if (box && box.right > window.innerWidth - VIEWPORT_MARGIN) setSide('left')
  }, [ref])
  // Shift up (or down) so the whole flyout stays on screen, also when its
  // content grows after opening, such as usage that loads late.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      el.style.translate = ''
      const box = el.getBoundingClientRect()
      let shift = Math.min(0, window.innerHeight - VIEWPORT_MARGIN - box.bottom)
      if (box.top + shift < VIEWPORT_MARGIN) shift = VIEWPORT_MARGIN - box.top
      el.style.translate = shift ? `0 ${shift}px` : ''
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    window.addEventListener('resize', fit)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', fit)
    }
  }, [ref])
  return (
    <div
      ref={ref}
      data-flyout=""
      className={cn(
        floatingSurfaceVariants({ kind: 'popover' }), 'absolute w-max min-w-48 max-w-80',
        // Panels taller than the window scroll. Submenus do not: scrolling
        // would clip their own flyouts.
        scroll && 'max-h-[calc(100dvh-1rem)] overflow-y-auto overscroll-contain',
        side === 'right' ? 'left-full ml-2' : 'right-full mr-2',
        // Its padding hangs over, so its rows line up with the item's.
        align === 'bottom' ? '-bottom-1.5' : '-top-1.5',
      )}
    >
      {children}
    </div>
  )
}
