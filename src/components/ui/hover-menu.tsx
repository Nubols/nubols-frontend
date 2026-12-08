import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '#nubols/lib/utils'
import { floatingSurfaceVariants } from './floating-variants'
import { chooseOption } from './selection'
import { insideConvex, safePolygon, type Point } from './safe-polygon'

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
}

/** A cursor that rests this long inside the safe polygon gives up on the flyout. */
const REST_MS = 50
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
export function HoverMenu({ items, onDone, className, flyoutAlign = 'top' }: {
  items: HoverMenuItem[]
  onDone: () => void
  className?: string
  /** 'bottom' lines a flyout's bottom up with its item, for menus that open upward. */
  flyoutAlign?: 'top' | 'bottom'
}) {
  const [open, setOpen] = useState<number | null>(null)
  const [drilled, setDrilled] = useState<number | null>(null)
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
  // items. Leaving it, or resting in it for REST_MS, drops the polygon and
  // hands over to whatever is under the cursor: its flyout opens, or none.
  useEffect(() => {
    if (drillIn || open === null) return
    let apex: Point | null = null
    let rest: ReturnType<typeof setTimeout> | undefined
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
        return
      }
      if (apex && flyout && insideConvex(point, safePolygon(apex, flyout.getBoundingClientRect()))) {
        apex = point
        clearTimeout(rest)
        rest = setTimeout(() => settle(point), REST_MS)
        return
      }
      settle(point)
    }
    document.addEventListener('pointermove', move)
    return () => {
      document.removeEventListener('pointermove', move)
      clearTimeout(rest)
    }
  }, [open, drillIn])

  const drilledItem = drillIn && drilled !== null ? items[drilled] : undefined
  if (drilledItem) {
    return (
      <div role="menu" className={cn('flex min-w-0 flex-col', className)}>
        <button
          type="button"
          role="menuitem"
          onClick={() => setDrilled(null)}
          className="control flex w-full text-left text-[12px] leading-[1.5] outline-none transition-colors [--pad:calc(7/12)] [--round:0.5] text-[var(--color-text-primary)] hover:bg-[var(--color-surface-menu-hover)] focus-visible:bg-[var(--color-surface-menu-hover)]"
        >
          <ChevronLeft className="text-[var(--color-text-muted)]" />
          <span className="min-w-0 flex-1 truncate font-medium">{drilledItem.label}</span>
        </button>
        <div role="separator" className="mx-1 my-1 h-px bg-[var(--color-border-subtle)]" />
        <div className="min-w-0 max-w-full overflow-x-hidden">
          {drilledItem.panel ?? <HoverMenu items={drilledItem.submenu ?? []} onDone={onDone} flyoutAlign={flyoutAlign} />}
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
          <div key={item.label} className="relative">
            {item.separated && <div role="separator" className="mx-1 my-1 h-px bg-[var(--color-border-subtle)]" />}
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
                  'control flex w-full text-left text-[12px] leading-[1.5] outline-none transition-colors [--pad:calc(7/12)] [--round:0.5] disabled:pointer-events-none disabled:text-[var(--color-text-disabled)]',
                  item.tone === 'danger'
                    ? 'text-[var(--color-status-danger)] hover:bg-[var(--color-status-danger-surface-muted)] hover:text-[var(--color-status-danger-strong)]'
                    : cn(
                      'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-menu-hover)] hover:text-[var(--color-text-primary)] focus-visible:bg-[var(--color-surface-menu-hover)]',
                      expanded && 'bg-[var(--color-surface-menu-hover)] text-[var(--color-text-primary)]',
                    ),
                )}
              >
                {item.icon && <span className={cn('lead-icon', item.tone === 'danger' ? 'text-current' : 'text-[var(--color-text-muted)]')}>{item.icon}</span>}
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
                  className="control control-square shrink-0 text-[12px] leading-[1.5] text-[var(--color-text-disabled)] outline-none [--pad:calc(7/12)] [--round:0.5] hover:bg-[var(--color-surface-menu-hover)] hover:text-[var(--color-text-primary)] focus-visible:bg-[var(--color-surface-menu-hover)]"
                >
                  <ChevronRight />
                </button>
              )}
            </div>
            {flyout && expanded && !drillIn && (
              <Flyout ref={flyoutRef} align={flyoutAlign}>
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
function Flyout({ ref, align, children }: { ref: RefObject<HTMLDivElement | null>; align: 'top' | 'bottom'; children: ReactNode }) {
  const [side, setSide] = useState<'right' | 'left'>('right')
  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect()
    if (box && box.right > window.innerWidth - 8) setSide('left')
  }, [ref])
  return (
    <div
      ref={ref}
      className={cn(
        floatingSurfaceVariants({ kind: 'popover' }), 'absolute w-max min-w-48 max-w-80',
        side === 'right' ? 'left-full ml-2' : 'right-full mr-2',
        align === 'bottom' ? 'bottom-0' : 'top-0',
      )}
    >
      {children}
    </div>
  )
}
