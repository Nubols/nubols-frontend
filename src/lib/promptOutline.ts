import type { ChatMessage } from '#nubols/hooks/useChat'
import type { OutlineEntry } from '#nubols/lib/api'

export interface PromptEntry {
  key: string
  /** The loaded message, or undefined for a prompt further up than what is loaded. */
  messageId?: string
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

/** Every prompt of the chat with the start of its answer: the older ones from the runtime's outline, the rest from the loaded messages. */
export function promptOutline(messages: ChatMessage[], older: OutlineEntry[]): PromptEntry[] {
  const loaded: PromptEntry[] = []
  for (const message of messages) {
    const last = loaded.at(-1)
    if (message.role === 'user' && !message.steered) {
      loaded.push({ key: message.id, messageId: message.id, index: message.historyStartIndex, prompt: plainPreview(text(message).join(' ')) || 'Attachment', reply: '' })
    } else if (message.role === 'assistant' && last && !last.reply) {
      last.reply = plainPreview(text(message)[0]?.slice(0, 600) ?? '')
    }
  }
  const first = messages.find(message => message.historyStartIndex !== undefined)?.historyStartIndex
  const before = first === undefined ? [] : older.filter(entry => entry.index < first)
  return [...before.map(entry => ({ key: `older:${entry.index}`, index: entry.index, prompt: plainPreview(entry.prompt) || 'Attachment', reply: plainPreview(entry.reply) })), ...loaded]
}
