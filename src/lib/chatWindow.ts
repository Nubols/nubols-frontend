import type { ChatMessage } from '#nubols/hooks/useChat'

/**
 * The part of a chat further up than its latest messages, while the reader is
 * there. The latest messages (the "tail", with a running reply) are kept
 * apart and always loaded; this holds only what is around the reader.
 */
export interface PastRows {
  chat: string
  rows: ChatMessage[]
  /** History index the rows start at: the next older page's `before`. */
  from: number
  /** History index they end at, always where a turn starts. */
  to: number
  hasOlder: boolean
  /** The tail follows right after them, so it shows too. */
  joined: boolean
}

/** Rows as far as the list wants to keep them: ids of the first and last one near the screen. */
export interface RowsInView { first?: string; last?: string }

/** Dropping fewer rows than this is not worth it. */
const FEWEST = 20
/** The latest rows are never cut to fewer: a refresh brings about this many. */
const TAIL_ROWS = 40
/** About how many history entries one request reads. */
const STEP = 40

export const turnStart = (row: ChatMessage) => row.role === 'user' && !row.steered && row.historyStartIndex !== undefined

/** The past as it fits the tail: a refreshed tail may start further up than it did. */
export function fitted(past: PastRows | null, chat: string | null, tailFrom?: number): PastRows | null {
  if (!past || past.chat !== chat || tailFrom === undefined) return null
  if (past.to > tailFrom) {
    const rows = past.rows.filter(row => row.historyStartIndex !== undefined && row.historyStartIndex < tailFrom)
    return rows.length ? { ...past, rows, to: tailFrom } : null
  }
  // The chat went on by more than a page: what is between is loaded on the way down.
  return past.joined && past.to < tailFrom ? { ...past, joined: false } : past
}

export function shownRows(past: PastRows | null, tail: ChatMessage[]): ChatMessage[] {
  return !past ? tail : past.joined ? [...past.rows, ...tail] : past.rows
}

/** Where to end a page that starts at `from`: at a prompt about a page on, or at the tail. */
export function pageEnd(from: number, prompts: { index: number }[], tailFrom: number): number {
  return prompts.find(prompt => prompt.index >= from + STEP && prompt.index < tailFrom)?.index ?? tailFrom
}

/** Drops whole turns below the last row to keep; the tail stays loaded but leaves the list. */
export function dropBelow(past: PastRows, last?: string): PastRows {
  const at = last === undefined ? -1 : past.rows.findIndex(row => row.id === last)
  if (at < 0) return past
  const cut = past.rows.findIndex((row, index) => index > at && turnStart(row))
  if (cut > 0 && past.rows.length - cut >= FEWEST) return { ...past, rows: past.rows.slice(0, cut), to: past.rows[cut].historyStartIndex!, joined: false }
  return past.joined ? { ...past, joined: false } : past
}

/** The row to start from when nothing before `first` is needed, or 0. */
function cutAbove(rows: ChatMessage[], first: string): number {
  let cut = rows.findIndex(row => row.id === first)
  while (cut > 0 && !turnStart(rows[cut])) cut--
  return Math.max(0, cut)
}

/** Drops whole turns above the first row to keep. */
export function dropAbove(past: PastRows, first: string): PastRows {
  const cut = cutAbove(past.rows, first)
  return cut >= FEWEST ? { ...past, rows: past.rows.slice(cut), from: past.rows[cut].historyStartIndex!, hasOlder: true } : past
}

/** The same for the latest rows: how many to drop, 0 for none. */
export function tailCut(tail: ChatMessage[], first: string): number {
  let cut = Math.min(cutAbove(tail, first), tail.length - TAIL_ROWS)
  while (cut > 0 && !turnStart(tail[cut])) cut--
  return cut >= FEWEST && tail.slice(0, cut).every(row => row.historyStartIndex !== undefined && !row.streaming) ? cut : 0
}
