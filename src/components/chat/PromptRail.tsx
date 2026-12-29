import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { ChevronLeft } from 'lucide-react'
import type { ChatMessage } from '#nubols/hooks/useChat'
import { loadOutline, onOutlines, outlineOf } from '#nubols/lib/chatOutline'
import { promptOutline, type PromptEntry } from '#nubols/lib/promptOutline'
import { cn } from '#nubols/lib/utils'
import type { OlderMessages } from './MessageList'
import { DETACH_BOTTOM_EVENT } from './ScrollToBottomButton'

/** Tick widths by distance from the hovered one, or from an edge with more ticks past it. */
const WIDTHS = [24, 17, 12]
const REST = 8
/** A tick's height (h-2.5). The list is a whole number of them tall and scrolls by whole ones, so both numbers sit as far from it. */
const TICK = 10
/** How often the prompts on screen are looked up while the chat scrolls. */
const MEASURE_MS = 100

const sameEntries = (left: PromptEntry[], right: PromptEntry[]) => left.length === right.length && left.every((entry, index) => {
  const other = right[index]
  return entry.key === other.key && entry.index === other.index && entry.prompt === other.prompt && entry.reply === other.reply
})

/**
 * One tick per prompt at the chat's left edge. The prompts on screen are
 * lighter; hovering shows a prompt with the start of its answer, and clicking
 * goes to it, loading that part of the chat first when it is further up. When
 * there are more ticks than fit, the ones at that edge are longer and a number
 * says how many follow. It shows while the margin beside the text (index.css,
 * --content-width-reading) fits it.
 */
export function PromptRail({ chatName, synced, latest, messages, older, viewportRef }: {
  chatName: string
  /** The latest messages have arrived. */
  synced: boolean
  latest: ChatMessage[]
  /** The rows the chat shows: the latest messages, or a part further up. */
  messages: ChatMessage[]
  older?: OlderMessages
  viewportRef: RefObject<HTMLDivElement | null>
}) {
  const railRef = useRef<HTMLElement>(null)
  const ticksRef = useRef<HTMLDivElement>(null)
  const outline = useSyncExternalStore(onOutlines, () => outlineOf(chatName))
  const hasOlder = Boolean(older?.hasMore)
  useEffect(() => {
    // After the messages: the runtime reads a chat for one request at a time,
    // so asking first (a chat seen before has its older messages known) held them up.
    if (hasOlder && synced) void loadOutline(chatName).catch(() => { /* the loaded prompts still show */ })
  }, [chatName, hasOlder, synced])
  const current = useMemo(() => promptOutline(latest, outline), [latest, outline])
  // A reply being written rarely changes the list; the same list needs no new measuring.
  const [entries, setEntries] = useState(current)
  if (current !== entries && !sameEntries(current, entries)) setEntries(current)
  // The row of each prompt the chat shows.
  const rows = useMemo(() => new Map(messages.flatMap(message => message.role === 'user' && message.historyStartIndex !== undefined
    ? [[message.historyStartIndex, message.id] as const] : [])), [messages])
  const positions = useMemo(() => new Map(messages.map(message => [message.id, message.historyStartIndex ?? Infinity])), [messages])
  const [hovered, setHovered] = useState<{ index: number; top: number } | null>(null)
  const [visible, setVisible] = useState('')
  /** A prompt whose part of the chat is on its way. */
  const targetRef = useRef<number | null>(null)
  /** The prompts on screen the ticks last went to, and how many there were in all. */
  const placedRef = useRef<{ visible: string; count: number } | null>(null)
  const [hidden, setHidden] = useState({ above: 0, below: 0 })

  const row = useCallback((entry: PromptEntry) => {
    const id = (entry.index !== undefined && rows.get(entry.index)) || entry.key
    return viewportRef.current?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(id)}"]`) ?? null
  }, [rows, viewportRef])

  // A prompt's turn runs until the next prompt; any part of it on screen counts.
  useLayoutEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    let timer = 0
    const measure = () => {
      timer = 0
      const view = viewport.getBoundingClientRect()
      const tops = entries.map(entry => row(entry)?.getBoundingClientRect().top)
      // The first row drawn can be in the middle of a long turn, its prompt further up.
      const firstRow = positions.get(viewport.querySelector<HTMLElement>('[data-message-id]')?.dataset.messageId ?? '')
      const turn = firstRow === undefined ? -1 : entries.findLastIndex(entry => (entry.index ?? Infinity) <= firstRow)
      if (turn >= 0) tops[turn] ??= -Infinity
      setVisible(entries.filter((_, index) => {
        const top = tops[index]
        return top !== undefined && top < view.bottom - 120 && (tops[index + 1] ?? Infinity) > view.top + 40
      }).map(entry => entry.key).join('\n'))
    }
    // The chat scrolls on every frame while a reply is written: a few times a second is enough.
    const schedule = () => { timer ||= window.setTimeout(measure, MEASURE_MS) }
    const frame = window.requestAnimationFrame(measure)
    viewport.addEventListener('scroll', schedule, { passive: true })
    const observer = new ResizeObserver(schedule)
    observer.observe(viewport)
    return () => { window.cancelAnimationFrame(frame); window.clearTimeout(timer); viewport.removeEventListener('scroll', schedule); observer.disconnect() }
  }, [entries, row, positions, viewportRef])

  // How many ticks are past each edge.
  const countHidden = useCallback(() => {
    const ticks = ticksRef.current
    if (!ticks) return
    const middle = TICK / 2
    const above = Math.max(0, Math.ceil((ticks.scrollTop - middle) / TICK))
    const below = Math.max(0, entries.length - 1 - Math.floor((ticks.scrollTop + ticks.clientHeight - middle) / TICK))
    setHidden(last => last.above === above && last.below === below ? last : { above, below })
  }, [entries.length])
  const shows = entries.length >= 2
  useLayoutEffect(() => {
    const ticks = ticksRef.current
    if (!shows || !ticks) return
    const observer = new ResizeObserver(countHidden)
    observer.observe(ticks)
    return () => observer.disconnect()
  }, [shows, countHidden])

  // The ticks follow the chat, unless they are in use. Scrolled elsewhere, they
  // stay there until the chat shows other prompts. A chat opens at its end, and
  // so do they until the prompts on screen are known.
  useLayoutEffect(() => {
    const ticks = ticksRef.current
    if (!ticks || railRef.current?.matches(':hover, :has(:focus-visible)')) return
    if (!visible) {
      if (!placedRef.current) ticks.scrollTop = ticks.scrollHeight
      return
    }
    if (placedRef.current?.visible === visible && placedRef.current.count === entries.length) return
    placedRef.current = { visible, count: entries.length }
    const lit = new Set(visible.split('\n'))
    const first = entries.findIndex(entry => lit.has(entry.key))
    if (first < 0) return
    const last = entries.findLastIndex(entry => lit.has(entry.key))
    const room = WIDTHS.length * TICK
    const top = first * TICK - room, bottom = (last + 1) * TICK + room
    if (top < ticks.scrollTop) ticks.scrollTop = top
    else if (bottom > ticks.scrollTop + ticks.clientHeight) ticks.scrollTop = bottom - ticks.clientHeight
  }, [entries, visible])

  const goTo = useCallback((entry: PromptEntry, smooth: boolean) => {
    const viewport = viewportRef.current
    const element = row(entry)
    if (!viewport || !element) return false
    const top = viewport.scrollTop + element.getBoundingClientRect().top - viewport.getBoundingClientRect().top - 32
    viewport.scrollTo({ top, behavior: !smooth || window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    return true
  }, [row, viewportRef])

  const choose = (entry: PromptEntry) => {
    // Before looking for it: this also draws the messages not drawn yet.
    viewportRef.current?.dispatchEvent(new Event(DETACH_BOTTOM_EVENT))
    if (goTo(entry, true) || entry.index === undefined || !older?.jump) return
    const index = entry.index
    targetRef.current = index
    void older.jump(index).then(found => { if (!found && targetRef.current === index) targetRef.current = null })
  }
  // Its part of the chat has arrived: it is there from the first frame.
  useLayoutEffect(() => {
    const entry = targetRef.current === null ? undefined : entries.find(item => item.index === targetRef.current)
    if (entry && goTo(entry, false)) targetRef.current = null
  }, [entries, goTo])

  if (!shows) return null
  const onScreen = new Set(visible.split('\n'))
  const shown = hovered ? entries[hovered.index] : undefined
  const show = (index: number, tick: HTMLElement) => {
    const rail = railRef.current?.getBoundingClientRect()
    const rect = tick.getBoundingClientRect()
    setHovered({ index, top: rect.top + rect.height / 2 - (rail?.top ?? 0) })
  }
  const width = (index: number) => Math.max(REST, ...[
    hovered && Math.abs(hovered.index - index),
    hidden.above > 0 && index >= hidden.above && index - hidden.above,
    hidden.below > 0 && index < entries.length - hidden.below && entries.length - 1 - hidden.below - index,
  ].map(distance => typeof distance === 'number' ? WIDTHS[distance] ?? REST : REST))
  // The prompts on screen are past an edge: its number says so.
  const lit = entries.flatMap((entry, index) => onScreen.has(entry.key) ? [index] : [])
  const here = lit.length === 0 ? null : lit[lit.length - 1] < hidden.above ? 'above' : lit[0] >= entries.length - hidden.below ? 'below' : null
  const more = (count: number, side: 'above' | 'below') => count > 0 && (
    <button type="button" aria-label={`${count} ${side === 'above' ? 'earlier' : 'later'} prompts${here === side ? ', where the chat is' : ''}`}
      onMouseEnter={() => setHovered(null)}
      onClick={() => {
        const ticks = ticksRef.current
        ticks?.scrollBy({ top: (side === 'above' ? -1 : 1) * (ticks.clientHeight - WIDTHS.length * TICK), behavior: 'smooth' })
      }}
      className={cn('absolute left-0 flex h-5 min-w-10 cursor-pointer items-center pl-3 text-ui-xs leading-none tabular-nums text-[var(--color-text-muted)] outline-none transition-colors hover:text-[var(--color-text-primary)] focus-visible:text-[var(--color-text-primary)]',
        side === 'above' ? 'bottom-full' : 'top-full')}>
      {/* The arrow's box is as tall as the digits and stands on their line, so it is centered on them in any font. */}
      <span className="whitespace-nowrap">+{count}{here === side && <span data-here className="relative ml-0.5 inline-block h-[1cap] w-3 text-[var(--color-text-primary)]">
        <ChevronLeft size={12} className="absolute top-1/2 left-0 -translate-y-1/2" />
      </span>}</span>
    </button>
  )
  return (
    <nav ref={railRef} aria-label="Prompts in this session" onMouseLeave={() => setHovered(null)}
      className="absolute left-0 top-1/2 z-20 hidden max-h-[round(down,60%,10px)] -translate-y-1/2 @min-[51rem]:flex">
      {more(hidden.above, 'above')}
      <div ref={ticksRef} onScroll={countHidden} className="scrollbar-none flex snap-y snap-mandatory flex-col overflow-y-auto">
        {entries.map((entry, index) => (
          <button key={entry.key} type="button" data-prompt-tick aria-label={`Go to: ${entry.prompt.slice(0, 80)}`}
            aria-current={onScreen.has(entry.key) || undefined}
            onMouseEnter={event => show(index, event.currentTarget)}
            onFocus={event => { if (event.currentTarget.matches(':focus-visible')) show(index, event.currentTarget) }}
            onBlur={() => setHovered(null)}
            onClick={() => choose(entry)}
            className="flex h-2.5 w-10 shrink-0 snap-start cursor-pointer items-center pl-3 outline-none">
            <span style={{ width: width(index) }} className={cn(
              'h-0.5 rounded-full transition-[width,background-color] duration-150 ease-out motion-reduce:transition-none',
              hovered?.index === index ? 'bg-[var(--color-text-primary)]' : onScreen.has(entry.key) ? 'bg-(--color-text-primary)/55' : 'bg-(--color-text-primary)/20',
            )} />
          </button>
        ))}
      </div>
      {more(hidden.below, 'below')}
      {shown && hovered && (
        <div role="presentation" data-prompt-preview style={{ top: hovered.top }}
          className="ui-border-floating pointer-events-none absolute left-11 w-80 -translate-y-1/2 rounded-[var(--radius-surface)] bg-[var(--color-surface-overlay)] px-3 py-2.5 shadow-[var(--shadow-surface)]">
          <p className="truncate text-ui-sm font-semibold text-[var(--color-text-primary)]">{shown.prompt}</p>
          {shown.reply && <p className="mt-1 line-clamp-3 text-ui-sm leading-5 text-[var(--color-text-muted)]">{shown.reply}</p>}
        </div>
      )}
    </nav>
  )
}
