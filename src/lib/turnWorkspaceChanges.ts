import type { ChatMessage } from '../hooks/useChat'
import type { WorkspaceChange } from './api'
import { changeFromResult } from './toolPresentation'

export interface ReviewChangeSelectionRequest {
  chatName: string
  changeId: string
  requestId: number
}

/** Collect recorded edits for each completed user turn, anchored after its final assistant message. */
export function completedTurnWorkspaceChanges(messages: ChatMessage[]): Map<string, WorkspaceChange[]> {
  const summaries = new Map<string, WorkspaceChange[]>()
  let turnStart = -1

  const collectTurn = (start: number, end: number) => {
    const turn = messages.slice(start, end)
    if (turn.length === 0 || turn.some(message => message.streaming)) return
    const finalAssistant = [...turn].reverse().find(message => message.role === 'assistant')
    if (!finalAssistant) return

    const changes = new Map<string, WorkspaceChange>()
    for (const message of turn) {
      if (message.role !== 'assistant') continue
      for (const block of message.blocks) {
        if (block.type !== 'tool_call' || !block.result) continue
        const change = changeFromResult(block.result)
        if (change) changes.set(change.id, change)
      }
    }
    if (changes.size > 0) summaries.set(finalAssistant.id, [...changes.values()])
  }

  messages.forEach((message, index) => {
    // A steered message redirects the running turn; it never starts one.
    if (message.role !== 'user' || message.steered) return
    if (turnStart >= 0) collectTurn(turnStart, index)
    turnStart = index
  })
  if (turnStart >= 0) collectTurn(turnStart, messages.length)

  return summaries
}
