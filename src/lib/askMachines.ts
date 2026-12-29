import type { ChatSearchPage, ChatSearchResult } from './api'

/** A machine that is off may never answer; its page does not wait for it longer. */
const ANSWER_WITHIN_MS = 8000

export interface Asked<M, T> { machine: M; value?: T; error?: string }

/** Asks every machine at once. One that fails, or takes too long, only leaves its own answer out. */
export async function askMachines<M, T>(machines: readonly M[], ask: (machine: M, signal: AbortSignal) => Promise<T>, signal?: AbortSignal, within = ANSWER_WITHIN_MS): Promise<Asked<M, T>[]> {
  return Promise.all(machines.map(async (machine): Promise<Asked<M, T>> => {
    const controller = new AbortController()
    const stop = () => controller.abort()
    signal?.addEventListener('abort', stop)
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => { reject(new Error('It did not answer.')); stop() }, within)
      })
      return { machine, value: await Promise.race([ask(machine, controller.signal), late]) }
    } catch (error) {
      return { machine, error: error instanceof Error ? error.message : String(error) }
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
    }
  }))
}

/** The runtime returns at most this many at once. */
const MOST = 100

/** The first `count` results of one machine, in as many requests as that takes. */
export async function firstResults(search: (limit: number, offset: number) => Promise<ChatSearchPage>, count: number): Promise<ChatSearchPage> {
  const first = await search(Math.min(count, MOST), 0)
  const chats = [...first.chats]
  while (chats.length < Math.min(count, first.total)) {
    const next = await search(Math.min(count - chats.length, MOST), chats.length)
    if (!next.chats.length) break
    chats.push(...next.chats)
  }
  return { ...first, chats }
}

export interface FoundChat extends ChatSearchResult { machine: string }

/**
 * One list out of several machines' results, the most recent first. Each
 * machine's own order stays, as it puts better matches first and keeps a
 * chat's subagents beside it.
 */
export function mergeResults(pages: readonly { machine: string; chats: readonly ChatSearchResult[] }[]): FoundChat[] {
  const at = pages.map(() => 0)
  const merged: FoundChat[] = []
  for (;;) {
    let next = -1
    pages.forEach((page, index) => {
      const chat = page.chats[at[index]]
      if (chat && (next < 0 || chat.updated_at_ms > pages[next].chats[at[next]].updated_at_ms)) next = index
    })
    if (next < 0) return merged
    merged.push({ ...pages[next].chats[at[next]++], machine: pages[next].machine })
  }
}

/** "Home PC", "Home PC and Laptop", "Home PC, Laptop and Cloud". */
export const listNames = (names: readonly string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
