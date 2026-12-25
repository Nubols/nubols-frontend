import { startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ChatMessage } from './useChat'

/** The composer slides into place first (ChatPanel's layout transition). */
const FIRST_FILL_MS = 520
const NEXT_FILL_MS = 40
const LINE_PX = 24
const LINE_CHARS = 90

/** About how many lines a message takes; a tool call is one row. */
function lines(message: ChatMessage): number {
  return message.blocks.reduce((sum, block) => {
    if (block.type === 'tool_call' || !('content' in block) || typeof block.content !== 'string') return sum + 2
    return sum + block.content.split('\n').reduce((count, line) => count + Math.max(1, Math.ceil(line.length / LINE_CHARS)), 0)
  }, 2)
}

/** Where to start so the messages before `end` take at least `wanted` lines. */
export function tailStart(messages: ChatMessage[], end: number, wanted: number): number {
  let start = end
  for (let sum = 0; start > 0 && sum < wanted; start--) sum += lines(messages[start - 1])
  return start
}

const viewLines = () => Math.ceil(window.innerHeight / LINE_PX)

/**
 * Opening a long chat draws only its end, what the screen shows, so the click
 * answers at once; the messages above fill in after it, some at a time.
 * `start` is the first message to draw, `end` where the first drawn ones began.
 * Nothing fills in above while `moving` (a swipe).
 */
export function useTailFirst(messages: ChatMessage[], moving?: () => boolean): { start: number; end: number; showAll: () => void } {
  // The first message drawn: undefined until there are messages, null for all.
  const [from, setFrom] = useState<string | null>()
  const [origin, setOrigin] = useState<string | null>(null)
  const at = (id?: string | null) => id ? Math.max(0, messages.findIndex(message => message.id === id)) : 0
  let start = at(from)
  let end = at(origin)
  if (from === undefined && messages.length > 0) {
    start = end = tailStart(messages, messages.length, viewLines() * 1.5)
    const id = start > 0 ? messages[start].id : null
    setFrom(id)
    setOrigin(id)
  }

  const messagesRef = useRef(messages)
  useLayoutEffect(() => { messagesRef.current = messages })
  const filling = useRef(false)
  useEffect(() => {
    if (start === 0) return
    let timer = 0
    const fill = () => {
      if (moving?.()) { timer = window.setTimeout(fill, NEXT_FILL_MS); return }
      filling.current = true
      const rows = messagesRef.current
      const next = tailStart(rows, start, viewLines() * 2)
      startTransition(() => setFrom(next > 0 ? rows[next].id : null))
    }
    timer = window.setTimeout(fill, filling.current ? NEXT_FILL_MS : FIRST_FILL_MS)
    return () => window.clearTimeout(timer)
  }, [start, moving])

  const showAll = useCallback(() => setFrom(current => current ? null : current), [])
  return { start, end, showAll }
}
