import { expect, test } from 'bun:test'
import { chatMessagesFromHistory, reconcileChatHistory, type ChatMessage } from '../src/hooks/useChat'
import type { Message } from '../src/lib/api'

test('completion preserves the live reply identity while attaching durable fork metadata', () => {
  const previous: ChatMessage[] = [
    { id: 'user', role: 'user', blocks: [{ type: 'text', content: 'Hello' }], requestId: 'run', historyStartIndex: 0, createdAtMs: 1 },
    { id: 'live', role: 'assistant', blocks: [{ type: 'text', content: 'Answer' }], createdAtMs: 999 },
  ]
  const saved: Message[] = [
    { role: 'user', content: 'Hello', request_id: 'run', history_start_index: 0, created_at_ms: 1 },
    { role: 'assistant', content: 'Answer', history_start_index: 1, history_end_index: 1, created_at_ms: 2 },
  ]
  const result = reconcileChatHistory(previous, saved, 'live')
  expect(result.map(message => message.id)).toEqual(['user', 'live'])
  expect(result[1].historyEndIndex).toBe(1)
  expect(reconcileChatHistory(result, saved).map(message => message.id)).toEqual(['user', 'live'])
})

test('a stale refresh cannot assign the live reply identity to an earlier turn', () => {
  const previous: ChatMessage[] = [
    { id: 'user', role: 'user', blocks: [{ type: 'text', content: 'Same text' }], requestId: 'new' },
    { id: 'live', role: 'assistant', blocks: [{ type: 'text', content: 'New reply' }] },
  ]
  const stale: Message[] = [
    { role: 'user', content: 'Same text', request_id: 'old' },
    { role: 'assistant', content: 'Old reply' },
  ]
  expect(reconcileChatHistory(previous, stale, 'live').some(message => message.id === 'live')).toBe(false)
})

test('persisted tool grouping does not replace live card blocks and retains the final fork anchor', () => {
  const previous: ChatMessage[] = [
    { id: 'user', role: 'user', blocks: [{ type: 'text', content: 'Hello' }], requestId: 'run' },
    { id: 'live', role: 'assistant', blocks: [
      { type: 'text', content: 'Plan' },
      { type: 'tool_call', id: 'tool', name: 'ReadFile', args: { path: 'test' }, result: { content: 'data' } },
      { type: 'text', content: 'Answer' },
    ], createdAtMs: 999 },
  ]
  const history: Message[] = [
    { role: 'user', content: 'Hello', request_id: 'run' },
    { role: 'assistant', content: 'Plan', history_start_index: 1, history_end_index: 3 },
    { role: 'assistant', content: 'Answer', created_at_ms: 4, history_start_index: 4, history_end_index: 4 },
  ]
  const result = reconcileChatHistory(previous, history, 'live')
  expect(result).toHaveLength(2)
  expect(result[1].blocks).toBe(previous[1].blocks)
  expect(result[1].forkContent).toBe('Answer')
  expect(result[1].forkCreatedAtMs).toBe(4)
  expect(result[1].historyEndIndex).toBe(4)
})

test('reloading an unchanged chat (app resume) keeps every row identity', () => {
  const saved: Message[] = [
    { role: 'user', content: 'Hello', request_id: 'r1', history_start_index: 0, created_at_ms: 1 },
    { role: 'assistant', content: 'Answer', history_start_index: 1, history_end_index: 1, created_at_ms: 2 },
    { role: 'user', content: 'Again' , request_id: 'r2', history_start_index: 2, created_at_ms: 3 },
    { role: 'assistant', content: 'Second', history_start_index: 3, history_end_index: 3, created_at_ms: 4 },
  ]
  const shown = chatMessagesFromHistory(saved)
  expect(reconcileChatHistory(shown, saved).map(message => message.id)).toEqual(shown.map(message => message.id))
})
