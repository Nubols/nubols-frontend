import type { ChatMessage } from '#nubols/hooks/useChat'
import type { OutlineEntry } from '#nubols/lib/api'

export interface PromptEntry {
  key: string
  /** Where it is in the chat's history; a prompt just sent has none yet. */
  index?: number
  prompt: string
  reply: string
}

const text = (message: ChatMessage) => message.blocks
  .flatMap(block => block.type === 'text' && block.content.trim() ? [block.content.trim()] : [])

/** Markdown marks that only add noise in a small preview. */
export const plainPreview = (value: string) => value
  .replace(/\n\s*Attached files:[\s\S]*$/, '').replace(/^\s*\|.*$/gm, '').replace(/```[^\n]*\n?/g, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/^\s{0,3}(#{1,6}|>|[-*+])\s+/gm, '').replace(/[*`]+/g, '').replace(/\s+/g, ' ').trim()

/** A search result's text: the runtime cuts it to length, which can leave half a link at either end. */
export const plainSnippet = (value: string) => plainPreview(value
  .replace(/^(…?)[^\s()[\]]*\/[^\s()[\]]*\)\s*/, '$1').replace(/^([^[\]]*)\]\([^)\s]*\)/, '$1').replace(/!?\[([^\]]*)\]\([^)]*$/, '$1')) || value.trim()

/** The prompts among these messages, each with the start of its answer. */
export function promptEntries(messages: ChatMessage[]): PromptEntry[] {
  const entries: PromptEntry[] = []
  for (const message of messages) {
    const last = entries.at(-1)
    if (message.role === 'user' && !message.steered) {
      entries.push({ key: message.id, index: message.historyStartIndex, prompt: plainPreview(text(message).join(' ')) || 'Attachment', reply: '' })
    } else if (message.role === 'assistant' && last && !last.reply) {
      last.reply = plainPreview(text(message)[0]?.slice(0, 600) ?? '')
    }
  }
  return entries
}

/** Every prompt of the chat: the older ones from the runtime's outline, the rest from the latest messages, always loaded. */
export function promptOutline(latest: ChatMessage[], older: OutlineEntry[]): PromptEntry[] {
  const first = latest.find(message => message.historyStartIndex !== undefined)?.historyStartIndex
  const before = first === undefined ? [] : older.filter(entry => entry.index < first)
  return [...before.map(entry => ({ key: `older:${entry.index}`, index: entry.index, prompt: plainPreview(entry.prompt) || 'Attachment', reply: plainPreview(entry.reply) })), ...promptEntries(latest)]
}
