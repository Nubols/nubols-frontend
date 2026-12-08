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
