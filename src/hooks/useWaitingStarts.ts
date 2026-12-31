import { useCallback, useRef, useState } from 'react'
import type { QueueItem } from '#nubols/lib/api'

interface Waiting { item: QueueItem; settle: (error?: unknown) => void }
interface Start { folder: string; waiting: Waiting[]; shown: boolean }

/** Often the place answers at once, and a row shown for less than this would only blink. */
const SHOWN_AFTER_MS = 350
let nextId = 0

/**
 * New chats whose place is still opening. Their messages wait, in order, and can
 * be taken back, while the user goes on typing or looks at something else.
 */
export function useWaitingStarts() {
  const starts = useRef<Start[]>([])
  const [waiting, setWaiting] = useState<QueueItem[]>([])
  const refresh = useCallback(() => setWaiting(starts.current.filter(start => start.shown).flatMap(start => start.waiting.map(message => message.item))), [])

  /**
   * Holds `text` until the folder is `ready`, then hands `start` all that waits
   * for it. Ends once that was sent, or fails as `ready` or `start` did.
   */
  const wait = useCallback((folder: string, text: string, ready: () => Promise<unknown>, start: (texts: string[]) => Promise<unknown>) =>
    new Promise<void>((resolve, reject) => {
      const message: Waiting = {
        item: { id: `waiting-${++nextId}`, kind: 'message', label: text, content: text, steer: false },
        settle: error => error === undefined ? resolve() : reject(error),
      }
      const same = starts.current.find(item => item.folder === folder)
      if (same) {
        same.waiting.push(message)
        refresh()
        return
      }
      const mine: Start = { folder, waiting: [message], shown: false }
      starts.current.push(mine)
      const timer = setTimeout(() => { mine.shown = true; refresh() }, SHOWN_AFTER_MS)
      const close = () => {
        clearTimeout(timer)
        starts.current = starts.current.filter(item => item !== mine)
        refresh()
      }
      void ready().finally(close)
        .then(() => mine.waiting.length ? start(mine.waiting.map(({ item }) => item.content)) : undefined)
        .then(
          () => mine.waiting.forEach(({ settle }) => settle()),
          // Last first: each goes back in front of what is in the message box.
          error => [...mine.waiting].reverse().forEach(({ settle }) => settle(error)))
    }), [refresh])

  /** Takes a waiting message back; returns its text for the message box. */
  const takeBack = useCallback(async (id: string) => {
    for (const start of starts.current) {
      const index = start.waiting.findIndex(({ item }) => item.id === id)
      if (index < 0) continue
      const [taken] = start.waiting.splice(index, 1)
      refresh()
      taken.settle()
      return taken.item.content
    }
    return ''
  }, [refresh])

  return { waiting, wait, takeBack }
}
