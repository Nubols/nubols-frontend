import type { ChatMessage } from '#nubols/hooks/useChat'
import { fetchChatOutline, runtimeTransport, type OutlineEntry } from '#nubols/lib/api'
import { promptEntries } from './promptOutline'

/** Every prompt of the chats opened last, by runtime: shown on the way back until the new list arrives. */
const kept = new WeakMap<object, Map<string, OutlineEntry[]>>()
const KEPT_CHATS = 30
const NONE: OutlineEntry[] = []
const listeners = new Set<() => void>()

export const outlineOf = (chat: string): OutlineEntry[] => kept.get(runtimeTransport())?.get(chat) ?? NONE

function keep(chat: string, entries: OutlineEntry[], runtime: object = runtimeTransport()) {
  const chats = kept.get(runtime) ?? new Map<string, OutlineEntry[]>()
  kept.set(runtime, chats)
  chats.delete(chat)
  chats.set(chat, entries)
  while (chats.size > KEPT_CHATS) chats.delete(chats.keys().next().value as string)
  for (const listener of listeners) listener()
}

export function onOutlines(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export async function loadOutline(chat: string): Promise<void> {
  const runtime = runtimeTransport()
  keep(chat, await fetchChatOutline(chat), runtime)
}

/** Rows about to be dropped from memory: their prompts stay listed. */
export function noteOutline(chat: string, rows: ChatMessage[]) {
  const known = outlineOf(chat)
  const last = known.at(-1)?.index ?? -1
  const added = promptEntries(rows).flatMap(({ index, prompt, reply }) => index !== undefined && index > last ? [{ index, prompt, reply }] : [])
  if (added.length) keep(chat, [...known, ...added])
}
