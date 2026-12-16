import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { cn } from '#nubols/lib/utils'
import { Tooltip, TooltipContent, TooltipTrigger } from '#nubols/components/ui/tooltip'

/*
 * The panel above the composer (running terminals, the queue, an approval)
 * shares one set of styles so its parts read as one surface. Every size is
 * relative to the panel's type (`panelType`, 13px) through the rules in
 * index.css, so the panel keeps its proportions if that one size changes:
 *   heading  0.85em, muted, medium
 *   row      one line plus 0.5em above and below (32px at 13px), --px from
 *            the sides; a `lead-icon` first
 *   meta     0.85em muted figures (times, "Next"), centred on the capitals
 *   actions  icon buttons with a tooltip; the last glyph mirrors the icon
 *   callout  an icon beside a title and body (an approval)
 */

/**
 * The panel's type: set once on the panel; everything inside scales from it.
 * It keeps the desktop sizes on phones too (`ui-type-desktop`), so the panel
 * stays a compact strip over the composer.
 * --pad 1 makes --py 1em, so the space around icons and text is
 * roomier than a control's (0.5em); all of it grows from that one number.
 */
export const panelType = 'type-scope ui-type-desktop text-ui-md [--pad:1]'

/** The panel's maximum height before it scrolls: about eight rows. */
export const panelMaxHeight = 'max-h-[min(21em,40vh)]'

/** Small figures beside the text (times, option numbers), centred on the capitals. */
export const panelSmallText = 'inline-small text-[0.85em] tabular-nums'

/** A group's heading, starting where the rows' icons start (the icon column). */
export function PanelHeading({ children }: { children: ReactNode }) {
  return <p className="pb-[0.2em] pl-[calc(var(--px)+(var(--cap)-var(--icon))/2)] pr-[var(--px)] pt-[0.35em] text-[0.85em] font-medium text-[var(--color-text-muted)]">{children}</p>
}

/**
 * One line of the panel. `icon` goes in the icon column; `marker` puts text
 * there instead (an option's number). With `onClick` the row is a button.
 */
export function PanelRow({ icon, marker, children, meta, actions, className, onClick }: {
  icon?: ReactNode
  marker?: ReactNode
  children: ReactNode
  meta?: ReactNode
  actions?: ReactNode
  className?: string
  onClick?: () => void
}) {
  // Everything shares the text's baseline: the icon and the actions box sit
  // on it and drop to the capitals' centre (index.css), and the meta lifts to it.
  // The row is one line plus 0.5em above and below as a minimum height (its
  // own rhythm, not the panel's roomier --py), not
  // as padding: mixed fonts on one baseline (mono name, small time) make the
  // content a little taller than 1lh, which padding would add on top.
  // Rounded down to whole pixels (32px at 13px): at a fractional height every
  // other row sits on a half pixel, where text snaps and icons don't.
  const content = (
    <span className="flex min-w-0 flex-1 items-baseline gap-[var(--px)]">
      {icon && <span className="lead-icon text-[var(--color-text-muted)]" aria-hidden>{icon}</span>}
      {marker !== undefined && <span className={cn('lead-marker text-[var(--color-text-muted)]', panelSmallText)} aria-hidden>{marker}</span>}
      <span className="flex min-w-0 flex-1 items-baseline gap-[0.6em]">{children}</span>
      {meta && <span className={cn('shrink-0 text-[var(--color-text-muted)]', panelSmallText)}>{meta}</span>}
      {actions && (
        <span className="inline-actions">
          <svg aria-hidden className="block h-full w-0 shrink-0" />
          {actions}
        </span>
      )}
    </span>
  )
  const classes = cn('flex min-h-[round(down,calc(1lh+1em),1px)] min-w-0 items-center px-[var(--px)] py-[calc(var(--py)/4)] text-[var(--color-text-secondary)]', className)
  return onClick
    ? <button type="button" onClick={onClick} className={cn(classes, 'w-full text-left transition-colors hover:bg-white/[0.05] hover:text-[var(--color-text-primary)]')}>{content}</button>
    : <div className={classes}>{content}</div>
}

/**
 * An icon beside a title and its body (an approval, a notice). The icon stays
 * on the title's first line, and the body wraps in the title's column.
 * Padding is the caller's: --py above and --px beside put the title's
 * capitals as far from the top as from the side.
 */
export function PanelCallout({ icon, title, children, className }: {
  icon: ReactNode
  title: ReactNode
  children?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('callout', className)}>
      <span className="lead-icon text-[var(--color-text-muted)]" aria-hidden>{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="break-words font-semibold text-[var(--color-text-primary)]">{title}</p>
        {children && <div className="mt-[calc(var(--py)/2)] whitespace-pre-wrap break-words leading-relaxed text-[var(--color-text-secondary)]">{children}</div>}
      </div>
    </div>
  )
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
      className={cn('overflow-y-auto overscroll-contain', className)}>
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
  const text = (
    <span className={cn('min-w-0 truncate', mono && 'font-mono text-ui-sm',
      muted ? 'shrink-0 text-[var(--color-text-muted)]' : 'flex-1')}>
      {children}
    </span>
  )
  // The full text (a long command) in the app's tooltip, not the browser's.
  if (!title) return text
  return (
    <Tooltip>
      <TooltipTrigger asChild>{text}</TooltipTrigger>
      <TooltipContent className="max-w-[min(36rem,calc(100vw-2rem))] whitespace-pre-wrap break-all font-mono">{title}</TooltipContent>
    </Tooltip>
  )
}

/**
 * A row action: an icon with its name in a tooltip. Needs a TooltipProvider
 * above it. The 24px floor is WCAG 2.2's minimum target; it only applies
 * below 12px text, where the button would otherwise get smaller.
 */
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
          className="grid size-[var(--control)] min-h-6 min-w-6 shrink-0 place-items-center rounded-[0.5em] text-[var(--color-text-muted)] transition-colors hover:bg-white/[0.07] hover:text-[var(--color-text-primary)] disabled:pointer-events-none disabled:opacity-50 [&>svg]:size-[var(--icon)]">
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
    <motion.div data-panel-swap initial={false} animate={{ height }} className="overflow-hidden"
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
