import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { cn } from '#nubols/lib/utils'
import { Tooltip, TooltipContent, TooltipTrigger } from '#nubols/components/ui/tooltip'

/*
 * The panel above the composer (running terminals, the queue, an approval)
 * shares one set of styles so its parts read as one surface:
 *   heading  11px, muted, medium
 *   row      32px tall, text 13px secondary; a 14px muted icon first
 *   meta     11px muted, tabular (times, "Next")
 *   actions  28px icon buttons with a tooltip
 * Rows sit 16px from the left edge; actions end 8px from the right, so an
 * action's glyph is as far from the side as the first row's is from the top.
 */

export const panelIconSize = 14

/**
 * 11px figures beside the 13px text (times, option numbers). On the shared
 * baseline their centre is 0.35 × 2px lower than the capitals'; this lifts it.
 */
export const panelSmallText = 'text-[11px] tabular-nums -translate-y-[0.7px]'

export function PanelHeading({ children }: { children: ReactNode }) {
  return <p className="px-4 pb-0.5 pt-1 text-[11px] font-medium text-[var(--color-text-muted)]">{children}</p>
}

/** One line of the panel. With `onClick` the whole row is a button (a choice). */
export function PanelRow({ icon, children, meta, actions, className, onClick }: {
  icon?: ReactNode
  children: ReactNode
  meta?: ReactNode
  actions?: ReactNode
  className?: string
  onClick?: () => void
}) {
  // Everything shares the text's baseline. The icon, and the action buttons'
  // glyphs, sit in a 14px box whose bottom is on the baseline, raised by half
  // the gap between 14px and the text's cap height (about 0.7em in UI fonts),
  // so their centres meet the capitals' centre whatever the font's metrics.
  // The actions box gets its baseline from an empty 14px svg (a replaced
  // element's baseline is its bottom edge), and the 28px buttons overflow it
  // evenly above and below.
  const raised = 'h-[14px] shrink-0 translate-y-[calc(7px-0.35em)]'
  const content = (
    <span className="flex min-w-0 flex-1 items-baseline gap-2.5">
      {icon && <span className={cn('block w-[14px] text-[var(--color-text-muted)] [&>svg]:block', raised)} aria-hidden>{icon}</span>}
      <span className="flex min-w-0 flex-1 items-baseline gap-2">{children}</span>
      {meta && <span className={cn('shrink-0 text-[var(--color-text-muted)]', panelSmallText)}>{meta}</span>}
      {actions && (
        <span className={cn('flex items-center', raised)}>
          <svg width="0" height="14" aria-hidden className="block shrink-0" />
          {actions}
        </span>
      )}
    </span>
  )
  const classes = cn('flex min-h-8 min-w-0 items-center pl-4 pr-2 text-[13px] text-[var(--color-text-secondary)]', className)
  return onClick
    ? <button type="button" onClick={onClick} className={cn(classes, 'w-full text-left transition-colors hover:bg-white/[0.05] hover:text-[var(--color-text-primary)]')}>{content}</button>
    : <div className={classes}>{content}</div>
}

/**
 * The panel's scrolling body. Past its maximum height it scrolls, and an edge
 * fades where more rows are hidden, so a cut-off row reads as "scroll for more".
 */
export function PanelScroll({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ top: false, bottom: false })
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () => setEdges({
      top: element.scrollTop > 1,
      bottom: element.scrollTop + element.clientHeight < element.scrollHeight - 1,
    })
    update()
    element.addEventListener('scroll', update, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(element)
    if (element.firstElementChild) observer?.observe(element.firstElementChild)
    return () => { element.removeEventListener('scroll', update); observer?.disconnect() }
  }, [])
  const fade = '1.25rem'
  const mask = `linear-gradient(to bottom, ${edges.top ? 'transparent' : '#000'}, #000 ${fade}, #000 calc(100% - ${fade}), ${edges.bottom ? 'transparent' : '#000'})`
  return (
    <div ref={ref} style={{ maskImage: mask, WebkitMaskImage: mask }}
      className={cn('overflow-y-auto overscroll-contain [scrollbar-color:rgba(255,255,255,0.15)_transparent] [scrollbar-width:thin]', className)}>
      <div>{children}</div>
    </div>
  )
}

/** Text that truncates inside a row. */
export function PanelText({ children, title, mono = false, muted = false }: {
  children: ReactNode
  title?: string
  mono?: boolean
  muted?: boolean
}) {
  return (
    <span title={title} className={cn('min-w-0 truncate', mono && 'font-mono text-[12px]',
      muted ? 'shrink-0 text-[var(--color-text-muted)]' : 'flex-1')}>
      {children}
    </span>
  )
}

/** A row action: an icon with its name in a tooltip. Needs a TooltipProvider above it. */
export function PanelIconButton({ label, onClick, disabled, children }: {
  label: string
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" onClick={onClick} disabled={disabled} aria-label={label}
          className="grid size-7 place-items-center rounded-md text-[var(--color-text-muted)] transition-colors hover:bg-white/[0.07] hover:text-[var(--color-text-primary)] disabled:pointer-events-none disabled:opacity-50">
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/**
 * The panel's content when it changes kind (terminals and queue ⇄ an
 * approval): the height eases to the new content's while the old content
 * fades out over it, so the panel resizes in place instead of jumping.
 */
export function PanelSwap({ contentKey, reduceMotion, children }: {
  contentKey: string
  reduceMotion: boolean
  children: ReactNode
}) {
  const inner = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number | 'auto'>('auto')
  useLayoutEffect(() => {
    const element = inner.current
    if (!element) return
    const measure = () => setHeight(element.offsetHeight)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const ease = [0.22, 1, 0.36, 1] as const
  return (
    <motion.div initial={false} animate={{ height }} className="overflow-hidden"
      transition={reduceMotion ? { duration: 0 } : { duration: 0.26, ease }}>
      <div ref={inner} className="relative">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.div key={contentKey} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={reduceMotion ? { duration: 0 } : { duration: 0.18, ease }}>
            {children}
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.div>
  )
}
