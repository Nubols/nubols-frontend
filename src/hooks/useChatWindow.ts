import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { fetchChatPage } from '#nubols/lib/api'
import { loadOutline, outlineOf } from '#nubols/lib/chatOutline'
import { dropAbove, dropBelow, fitted, pageEnd, shownRows, type PastRows, type RowsInView } from '#nubols/lib/chatWindow'
import { chatMessagesFromHistory, type ChatMessage } from './useChat'

/** After a failed request, how long before the list may ask again. */
const RETRY_MS = 1500

interface Options {
  chatName: string | null
  /** The latest messages, always loaded. */
  tail: ChatMessage[]
  /** History index the tail starts at, when there is more before it. */
  tailFrom?: number
  /** Drops the tail's rows above this one, when nothing further up is loaded. */
  dropTailAbove: (first: string) => void
}

/** What the list shows of a long chat: only the pages around the reader. */
export function useChatWindow({ chatName, tail, tailFrom, dropTailAbove }: Options) {
  const [stored, setStored] = useState<PastRows | null>(null)
  const [loading, setLoading] = useState<'older' | 'newer' | null>(null)
  const past = useMemo(() => fitted(stored, chatName, tailFrom), [stored, chatName, tailFrom])
  // The past of a chat that was left, or one that no longer fits, is let go.
  if (stored && !past) setStored(null)
  const now = useRef({ chatName, past, tailFrom })
  useLayoutEffect(() => { now.current = { chatName, past, tailFrom } })
  // Only the latest request counts: a jump leaves a page on its way behind.
  const request = useRef(0)

  const ask = useCallback(async (kind: 'older' | 'newer', work: () => Promise<((current: PastRows | null) => PastRows | null)>) => {
    const id = ++request.current
    setLoading(kind)
    try {
      const change = await work()
      // At once: the list has just noted where its rows are.
      if (request.current === id) flushSync(() => setStored(change(now.current.past)))
      return request.current === id
    } catch {
      await new Promise(resolve => window.setTimeout(resolve, RETRY_MS))
      return false
    } finally {
      if (request.current === id) { request.current++; setLoading(null) }
    }
  }, [])

  const load = useCallback(async (view?: () => RowsInView, still?: () => Promise<void>) => {
    const { chatName: chat, past, tailFrom } = now.current
    const before = past ? past.hasOlder ? past.from : undefined : tailFrom
    if (!chat || before === undefined) return
    await ask('older', async () => {
      const page = await fetchChatPage(chat, { before })
      const rows = chatMessagesFromHistory(page.messages).filter(row => row.historyStartIndex === undefined || row.historyStartIndex < before)
      await still?.()
      return current => {
        if (now.current.chatName !== chat || (current ? current.from : now.current.tailFrom) !== before) return current
        const next = { from: page.firstIndex ?? 0, hasOlder: page.hasMore }
        return dropBelow(current ? { ...current, ...next, rows: [...rows, ...current.rows] }
          : { chat, rows, to: before, joined: true, ...next }, view?.().last)
      }
    })
  }, [ask])

  /** The rows from one prompt up to about a page further. */
  const read = useCallback(async (chat: string, from: number) => {
    if (!outlineOf(chat).length) await loadOutline(chat).catch(() => {})
    const tailFrom = now.current.tailFrom
    if (tailFrom === undefined) throw new Error('nothing further up')
    const to = pageEnd(from, outlineOf(chat), tailFrom)
    // Runtimes before 0.4 ignore `after`: the limit keeps their page from going far past it.
    const page = await fetchChatPage(chat, { before: to, after: from, limit: Math.min(1000, Math.max(1, to - from)) })
    const rows = chatMessagesFromHistory(page.messages).filter(row => row.historyStartIndex !== undefined && row.historyStartIndex >= from)
    return { rows, to, hasOlder: page.hasMore || rows.length < page.messages.length }
  }, [])

  const loadNewer = useCallback(async () => {
    const { chatName: chat, past, tailFrom } = now.current
    if (!chat || !past || past.joined || tailFrom === undefined) return
    if (past.to === tailFrom) { setStored({ ...past, joined: true }); return }
    await ask('newer', async () => {
      const page = await read(chat, past.to)
      return current => !current || current.chat !== chat || current.to !== past.to ? current
        : { ...current, rows: [...current.rows, ...page.rows], to: page.to, joined: page.to === now.current.tailFrom }
    })
  }, [ask, read])

  /** Shows the chat from the prompt at this history index. False when it could not be loaded. */
  const jump = useCallback(async (index: number) => {
    const { chatName: chat, tailFrom } = now.current
    if (!chat) return false
    if (tailFrom === undefined || index >= tailFrom) { request.current++; setLoading(null); setStored(null); return true }
    return ask('newer', async () => {
      const page = await read(chat, index)
      return current => now.current.chatName !== chat ? current
        : { chat, rows: page.rows, from: index, to: page.to, hasOlder: page.hasOlder, joined: page.to === now.current.tailFrom }
    })
  }, [ask, read])

  /** Back to the latest messages only. */
  const toEnd = useCallback(() => { request.current++; setLoading(null); setStored(null) }, [])

  /** Lets go of what is far above the screen. Not while a page is on its way. */
  const dropBefore = useCallback((first: string) => {
    const { past } = now.current
    if (loading) return
    if (!past) dropTailAbove(first)
    else if (past.rows.some(row => row.id === first)) setStored(dropAbove(past, first))
    else if (past.joined) setStored(null)
  }, [dropTailAbove, loading])

  const rows = useMemo(() => shownRows(past, tail), [past, tail])
  const older = useMemo(() => ({
    hasMore: past ? past.hasOlder : tailFrom !== undefined, loading: loading === 'older', load,
    away: Boolean(past && !past.joined), apart: Boolean(past), loadingNewer: loading === 'newer', loadNewer, jump, toEnd, dropBefore,
  }), [past, tailFrom, loading, load, loadNewer, jump, toEnd, dropBefore])
  return { rows, older }
}
