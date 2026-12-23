import type { ChatMessage } from '#nubols/hooks/useChat'

/** A hook or notice row (a terminal or subagent finished, cron, a message). */
export function hookRow(message?: ChatMessage): boolean {
  return message?.role === 'event' && message.event !== 'compaction'
}

/**
 * Whether a hook or notice row starts a turn of its own. The runtime gives a
 * notice to a running turn before its next model request, so there it follows
 * the user's message or a tool step. When the agent was idle, it follows the
 * turn's final answer (or a stopped reply) and starts a turn: the agent works
 * on it, so it gets its own "Worked for".
 */
export function startsHookTurn(messages: ChatMessage[], index: number): boolean {
  const message = messages[index]
  const previous = messages[index - 1]
  if (!hookRow(message) || hookRow(previous)) return false
  if (!previous) return true
  if (previous.role !== 'assistant' || previous.streaming) return false
  const last = [...previous.blocks].reverse().find(block => block.type !== 'thinking')
  return Boolean(previous.stopped) || last?.type !== 'tool_call'
}

export interface TurnReplies {
  /** Each message's turn: the id of the user message that opened it. */
  keyOf: Map<string, string>
  /** The last reply of each turn that has text, which carries the turn's actions. */
  lastReply: Map<string, string>
  /** What that last reply's copy action takes: every reply's text in the turn. */
  copyText: Map<string, string>
}

/** A turn runs until the user's next (not steered) message, notice replies included. */
export function turnReplies(messages: ChatMessage[], working = false): TurnReplies {
  const keyOf = new Map<string, string>()
  const lastReply = new Map<string, string>()
  const copyText = new Map<string, string>()
  let key = ''
  let texts: string[] = []
  let last: string | undefined
  const close = () => {
    if (!last) return
    lastReply.set(key, last)
    copyText.set(last, texts.join('\n\n'))
  }
  for (const message of messages) {
    if (message.role === 'user' && !message.steered) {
      close()
      key = message.id
      texts = []
      last = undefined
    }
    keyOf.set(message.id, key)
    // A run still going (a hook's or a background notice's, which continue
    // the turn without a new message) takes the footer from the reply before
    // it at once, not only when it writes text. A streaming reply shows none.
    if (message.streaming && (message.role === 'assistant' || message.role === 'event')) {
      last = message.role === 'assistant' ? message.id : undefined
      if (message.role === 'event') continue
    }
    if (message.role !== 'assistant') continue
    const text = message.blocks
      .flatMap(block => block.type === 'text' && block.content.trim() ? [block.content] : [])
      .join('\n\n')
    if (text) texts.push(text)
    // A last reply with only tool calls (a notice's run that wrote nothing)
    // still ends the turn: its actions belong under it, not in the middle.
    if (texts.length) last = message.id
  }
  // A notice woke the agent and its reply has not started: the reply before it
  // is no longer the turn's end.
  if (working && hookRow(messages.at(-1))) last = undefined
  close()
  return { keyOf, lastReply, copyText }
}
