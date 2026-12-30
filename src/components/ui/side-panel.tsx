import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { cn } from '#nubols/lib/utils'
import { useBorderPreference } from '#nubols/theme/theme'

const MIN_WIDTH = 240
const MAX_VIEWPORT_FRACTION = 0.7
const DEFAULT_WIDTH = 420
const WIDTH_KEY = 'nubols.workbench.width'
const SLIDE_MS = 260
const EASE = 'cubic-bezier(0.4,0,0.2,1)'
const SLIDE = `width ${SLIDE_MS}ms ${EASE}`

function maxWidth() {
  if (typeof window === 'undefined') return DEFAULT_WIDTH
  const navigationWidth = document.querySelector('[data-navigation-sidebar]')?.getBoundingClientRect().width ?? 240
  return Math.max(MIN_WIDTH, Math.min(window.innerWidth * MAX_VIEWPORT_FRACTION, window.innerWidth - navigationWidth - 320))
}

function clampWidth(value: number) {
  return Math.min(Math.max(value, MIN_WIDTH), maxWidth())
}

/**
 * The panel at the right of a page: a chat's tools, or the settings of an agent
 * or a capability being edited. Dragging its edge resizes it; the width is the
 * same for all of them, and kept.
 */
export function SidePanel({ panelRef: outerRef, id, label, open, mobile = false, drawer = false, overShader = false, enter = false, children }: {
  panelRef?: RefObject<HTMLDivElement | null>
  id: string
  label: string
  open: boolean
  /** Over the whole window: it is too narrow to have it at the side. */
  mobile?: boolean
  /** A swipe moves it. */
  drawer?: boolean
  overShader?: boolean
  /** Comes with its page: it slides in once, and the page has its place from the start. */
  enter?: boolean
  children: ReactNode
}) {
  const [width, setWidth] = useState(() => {
    if (typeof window === 'undefined') return DEFAULT_WIDTH
    const stored = Number.parseFloat(window.localStorage.getItem(WIDTH_KEY) ?? '')
    return clampWidth(Number.isFinite(stored) ? stored : DEFAULT_WIDTH)
  })
  const [resizing, setResizing] = useState(false)
  const ownRef = useRef<HTMLDivElement>(null)
  const panelRef = outerRef ?? ownRef
  const resizeActive = useRef(false)
  const start = useRef({ pointerX: 0, width })
  const liveWidth = useRef(width)
  const reduceMotion = useReducedMotion()
  const { enabled: bordersEnabled } = useBorderPreference()

  useEffect(() => {
    window.localStorage.setItem(WIDTH_KEY, String(width))
  }, [width])

  useEffect(() => {
    // Over the whole window it has no width of its own; the chosen one waits.
    const resize = () => { if (!mobile) setWidth(current => clampWidth(current)) }
    const navigation = document.querySelector('[data-navigation-sidebar]')
    const observer = new ResizeObserver(resize)
    if (navigation) observer.observe(navigation)
    window.addEventListener('resize', resize)
    return () => { observer.disconnect(); window.removeEventListener('resize', resize) }
  }, [mobile])

  useEffect(() => {
    if (!resizing) return
    const previousCursor = document.body.style.cursor
    const previousUserSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    return () => {
      document.body.style.cursor = previousCursor
      document.body.style.userSelect = previousUserSelect
    }
  }, [resizing])

  const updateWidth = (next: number) => setWidth(clampWidth(next))
  const handleResizeStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!open || mobile || event.button !== 0) return
    event.preventDefault()
    start.current = { pointerX: event.clientX, width }
    liveWidth.current = width
    resizeActive.current = true
    event.currentTarget.setPointerCapture(event.pointerId)
    setResizing(true)
  }
  const handleResizeMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!resizeActive.current) return
    const next = clampWidth(start.current.width + start.current.pointerX - event.clientX)
    liveWidth.current = next
    panelRef.current?.style.setProperty('width', `${next}px`)
    panelRef.current?.style.setProperty('--workbench-content-width', `${next}px`)
  }
  const finishResize = (event?: ReactPointerEvent<HTMLDivElement>) => {
    if (!resizeActive.current) return
    if (event?.type === 'pointerup') {
      liveWidth.current = clampWidth(start.current.width + start.current.pointerX - event.clientX)
    }
    resizeActive.current = false
    panelRef.current?.style.setProperty('width', `${liveWidth.current}px`)
    panelRef.current?.style.setProperty('--workbench-content-width', `${liveWidth.current}px`)
    if (event?.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    setWidth(liveWidth.current)
    setResizing(false)
  }
  const handleResizeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 48 : 16
    if (event.key === 'ArrowLeft') updateWidth(width + step)
    else if (event.key === 'ArrowRight') updateWidth(width - step)
    else if (event.key === 'Home') updateWidth(MIN_WIDTH)
    else if (event.key === 'End') updateWidth(maxWidth())
    else return
    event.preventDefault()
  }

  return (
    <div
      ref={panelRef}
      data-workbench-panel
      className={cn(
        'relative h-full flex-shrink-0', enter && 'side-panel-enter',
        mobile ? 'fixed inset-y-0 right-0 z-50' : 'relative z-[1]',
      )}
      style={{
        width: drawer ? '100vw' : mobile ? (open ? '100vw' : 0) : (open ? width : 0),
        '--workbench-content-width': mobile ? '100vw' : `${width}px`,
        ...(drawer ? {} : { transition: resizing ? 'none' : SLIDE }),
      } as CSSProperties}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 transition-opacity duration-300 ease-out"
        style={{
          boxShadow: 'var(--shadow-sidebar-right)',
          opacity: overShader ? 1 : 0,
        }}
      />
      {/* The container carries the panel's background and edge: the panel
          slides in from 14px to the right, which would otherwise uncover a
          strip of whatever is behind it while it opens. */}
      <div className={cn(
        'relative z-10 h-full w-full overflow-hidden border-l bg-[var(--color-surface-sidebar)] transition-colors duration-[var(--motion-duration-fast)]',
        // On phones the panel covers the whole screen: an edge would show as a line at the left.
        bordersEnabled && !mobile ? 'border-l-[var(--color-border-subtle)]' : 'border-l-transparent',
      )}>
        <motion.aside
          id={id}
          aria-label={label}
          initial={false}
          animate={{ x: open || drawer ? 0 : 14 }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className={cn(
            'relative flex h-full w-full flex-col overflow-hidden bg-[var(--color-surface-sidebar)] text-[var(--color-text-primary)] transition-colors duration-[var(--motion-duration-fast)]',
          )}
          style={{ width: 'calc(var(--workbench-content-width) - 1px)', flexShrink: 0 }}
        >
          {children}
        </motion.aside>
        {open && !mobile && (
          <div
            role="separator"
            aria-label={`Resize ${label.toLowerCase()} sidebar`}
            aria-orientation="vertical"
            aria-valuemin={MIN_WIDTH}
            aria-valuemax={maxWidth()}
            aria-valuenow={Math.round(width)}
            tabIndex={0}
            className="workbench-resize-handle"
            data-resizing={resizing ? 'true' : 'false'}
            onPointerDown={handleResizeStart}
            onPointerMove={handleResizeMove}
            onPointerUp={finishResize}
            onPointerCancel={finishResize}
            onLostPointerCapture={() => finishResize()}
            onDoubleClick={() => updateWidth(DEFAULT_WIDTH)}
            onKeyDown={handleResizeKeyDown}
          />
        )}
      </div>
    </div>
  )
}
