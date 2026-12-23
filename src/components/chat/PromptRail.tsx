import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { ChatMessage } from '#nubols/hooks/useChat'
import { fetchChatOutline, type OutlineEntry } from '#nubols/lib/api'
import { promptOutline, type PromptEntry } from '#nubols/lib/promptOutline'
import { cn } from '#nubols/lib/utils'
import type { OlderMessages } from './MessageList'
import { DETACH_BOTTOM_EVENT } from './ScrollToBottomButton'

/** Tick widths by distance from the hovered one. */
const WIDTHS = [24, 17, 12]
const REST = 8

/**
 * One tick per prompt at the chat's left edge. The prompts on screen are
 * lighter; hovering shows a prompt with the start of its answer, and clicking
 * goes to it, loading older messages first when it is further up.
 */
export function PromptRail({ chatName, messages, older, viewportRef }: {
  chatName: string
  messages: ChatMessage[]
  older?: OlderMessages
  viewportRef: RefObject<HTMLDivElement | null>
}) {
  const railRef = useRef<HTMLElement>(null)
  const [outline, setOutline] = useState<OutlineEntry[]>([])
  const hasOlder = Boolean(older?.hasMore)
  useEffect(() => {
    if (!hasOlder) return
    let active = true
    void fetchChatOutline(chatName).then(entries => { if (active) setOutline(entries) }).catch(() => { /* the loaded prompts still show */ })
    return () => { active = false }
  }, [chatName, hasOlder])
  const entries = useMemo(() => promptOutline(messages, outline), [messages, outline])
  const [hovered, setHovered] = useState<{ index: number; top: number } | null>(null)
  const [visible, setVisible] = useState('')
  const [target, setTarget] = useState<number | null>(null)

  const row = useCallback((entry: PromptEntry) => entry.messageId
    ? viewportRef.current?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(entry.messageId)}"]`) ?? null : null, [viewportRef])

  // A prompt's turn runs until the next prompt; any part of it on screen counts.
  useLayoutEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    let frame = 0
    const measure = () => {
      frame = 0
      const view = viewport.getBoundingClientRect()
      const tops = entries.map(entry => row(entry)?.getBoundingClientRect().top)
      setVisible(entries.filter((_, index) => {
        const top = tops[index]
        return top !== undefined && top < view.bottom - 120 && (tops[index + 1] ?? Infinity) > view.top + 40
      }).map(entry => entry.key).join('\n'))
    }
    const schedule = () => { frame ||= window.requestAnimationFrame(measure) }
    schedule()
    viewport.addEventListener('scroll', schedule, { passive: true })
    const observer = new ResizeObserver(schedule)
    observer.observe(viewport)
    return () => { window.cancelAnimationFrame(frame); viewport.removeEventListener('scroll', schedule); observer.disconnect() }
  }, [entries, row, viewportRef])

  const goTo = useCallback((entry: PromptEntry) => {
    const viewport = viewportRef.current
    const element = row(entry)
    if (!viewport || !element) return false
    viewport.dispatchEvent(new Event(DETACH_BOTTOM_EVENT))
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
      className="absolute left-0 top-1/2 z-20 hidden max-h-[60%] -translate-y-1/2 @min-[58rem]:flex">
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
                distance === 0 ? 'bg-[var(--color-text-primary)]' : onScreen.has(entry.key) ? 'bg-white/55' : 'bg-white/20',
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
