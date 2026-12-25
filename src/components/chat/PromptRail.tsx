import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { ChatMessage } from '#nubols/hooks/useChat'
import { fetchChatOutline, runtimeTransport, type OutlineEntry } from '#nubols/lib/api'
import { promptOutline, type PromptEntry } from '#nubols/lib/promptOutline'
import { cn } from '#nubols/lib/utils'
import type { OlderMessages } from './MessageList'
import { DETACH_BOTTOM_EVENT } from './ScrollToBottomButton'

/** Tick widths by distance from the hovered one. */
const WIDTHS = [24, 17, 12]
const REST = 8
/** How often the prompts on screen are looked up while the chat scrolls. */
const MEASURE_MS = 100

const sameEntries = (left: PromptEntry[], right: PromptEntry[]) => left.length === right.length && left.every((entry, index) => {
  const other = right[index]
  return entry.key === other.key && entry.messageId === other.messageId && entry.index === other.index
    && entry.prompt === other.prompt && entry.reply === other.reply
})

/** The last outline of each chat, by runtime: shown on the way back until the new one arrives. */
const outlines = new WeakMap<object, Map<string, OutlineEntry[]>>()
const OUTLINE_LIMIT = 30
function keptOutlines() {
  const runtime = runtimeTransport()
  const kept = outlines.get(runtime) ?? new Map<string, OutlineEntry[]>()
  outlines.set(runtime, kept)
  return kept
}

/**
 * One tick per prompt at the chat's left edge. The prompts on screen are
 * lighter; hovering shows a prompt with the start of its answer, and clicking
 * goes to it, loading older messages first when it is further up. It shows
 * while the margin beside the text (index.css, --content-width-reading) fits it.
 */
export function PromptRail({ chatName, synced, messages, older, viewportRef }: {
  chatName: string
  /** The latest messages have arrived. */
  synced: boolean
  messages: ChatMessage[]
  older?: OlderMessages
  viewportRef: RefObject<HTMLDivElement | null>
}) {
  const railRef = useRef<HTMLElement>(null)
  const [outline, setOutline] = useState<OutlineEntry[]>(() => keptOutlines().get(chatName) ?? [])
  const hasOlder = Boolean(older?.hasMore)
  useEffect(() => {
    // After the messages: the runtime reads a chat for one request at a time,
    // so asking first (a chat seen before has its older messages known) held them up.
    if (!hasOlder || !synced) return
    let active = true
    const kept = keptOutlines()
    void fetchChatOutline(chatName).then(entries => {
      kept.delete(chatName)
      kept.set(chatName, entries)
      while (kept.size > OUTLINE_LIMIT) kept.delete(kept.keys().next().value as string)
      if (active) setOutline(entries)
    }).catch(() => { /* the loaded prompts still show */ })
    return () => { active = false }
  }, [chatName, hasOlder, synced])
  const latest = useMemo(() => promptOutline(messages, outline), [messages, outline])
  // A reply being written rarely changes the list; the same list needs no new measuring.
  const [entries, setEntries] = useState(latest)
  if (latest !== entries && !sameEntries(latest, entries)) setEntries(latest)
  const [hovered, setHovered] = useState<{ index: number; top: number } | null>(null)
  const [visible, setVisible] = useState('')
  const [target, setTarget] = useState<number | null>(null)

  const row = useCallback((entry: PromptEntry) => entry.messageId
    ? viewportRef.current?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(entry.messageId)}"]`) ?? null : null, [viewportRef])

  // A prompt's turn runs until the next prompt; any part of it on screen counts.
  useLayoutEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    let timer = 0
    const measure = () => {
      timer = 0
      const view = viewport.getBoundingClientRect()
      const tops = entries.map(entry => row(entry)?.getBoundingClientRect().top)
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
  }, [entries, row, viewportRef])

  const goTo = useCallback((entry: PromptEntry) => {
    const viewport = viewportRef.current
    if (!viewport || !entry.messageId) return false
    // Before looking for it: this also draws the messages not drawn yet.
    viewport.dispatchEvent(new Event(DETACH_BOTTOM_EVENT))
    const element = row(entry)
    if (!element) return false
    const top = viewport.scrollTop + element.getBoundingClientRect().top - viewport.getBoundingClientRect().top - 32
    viewport.scrollTo({ top, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    return true
  }, [row, viewportRef])

  // A prompt that is not loaded yet: page up until it is, then go to it.
  useEffect(() => {
    if (target === null) return
    const entry = entries.find(item => item.index === target)
    const timer = window.setTimeout(() => {
      if (!entry || (entry.messageId && goTo(entry)) || !older?.hasMore) setTarget(null)
      else if (!older.loading) void older.load()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [entries, goTo, older, target])

  if (entries.length < 2) return null
  const onScreen = new Set(visible.split('\n'))
  const shown = hovered ? entries[hovered.index] : undefined
  const show = (index: number, tick: HTMLElement) => {
    const rail = railRef.current?.getBoundingClientRect()
    const rect = tick.getBoundingClientRect()
    setHovered({ index, top: rect.top + rect.height / 2 - (rail?.top ?? 0) })
  }
  return (
    <nav ref={railRef} aria-label="Prompts in this session" onMouseLeave={() => setHovered(null)}
      className="absolute left-0 top-1/2 z-20 hidden max-h-[60%] -translate-y-1/2 @min-[51rem]:flex">
      <div className="scrollbar-none flex flex-col overflow-y-auto py-1">
        {entries.map((entry, index) => {
          const distance = hovered ? Math.abs(hovered.index - index) : Infinity
          return (
            <button key={entry.key} type="button" aria-label={`Go to: ${entry.prompt.slice(0, 80)}`}
              aria-current={onScreen.has(entry.key) || undefined}
              onMouseEnter={event => show(index, event.currentTarget)}
              onFocus={event => { if (event.currentTarget.matches(':focus-visible')) show(index, event.currentTarget) }}
              onBlur={() => setHovered(null)}
              onClick={() => { if (!goTo(entry) && entry.index !== undefined) setTarget(entry.index) }}
              className="flex h-2.5 w-10 shrink-0 cursor-pointer items-center pl-3 outline-none">
              <span style={{ width: WIDTHS[distance] ?? REST }} className={cn(
                'h-0.5 rounded-full transition-[width,background-color] duration-150 ease-out motion-reduce:transition-none',
                distance === 0 ? 'bg-[var(--color-text-primary)]' : onScreen.has(entry.key) ? 'bg-(--color-text-primary)/55' : 'bg-(--color-text-primary)/20',
              )} />
            </button>
          )
        })}
      </div>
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
