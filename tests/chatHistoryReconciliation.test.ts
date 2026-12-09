import { expect, test } from 'bun:test'
import { chatMessagesFromHistory, reconcileChatHistory, reconcileChatWindow, type ChatMessage } from '../src/hooks/useChat'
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

test('the run-end refresh keeps a finished live reply whose tools are a separate saved message', () => {
  const call = (id: string) => ({ type: 'tool_call' as const, id, name: 'bash', args: { cmd: id }, result: { exit_code: 0 } })
  const previous: ChatMessage[] = [
    { id: 'user', role: 'user', blocks: [{ type: 'text', content: 'Run them' }], requestId: 'run', historyStartIndex: 0, createdAtMs: 1 },
    { id: 'live', role: 'assistant', createdAtMs: 999,
      blocks: [call('a'), call('b'), call('c'), { type: 'text', content: 'All passed.' }] },
  ]
  // The API view: the tool steps are one message, the answer another.
  const saved: Message[] = [
    { role: 'user', content: 'Run them', request_id: 'run', history_start_index: 0, created_at_ms: 1 },
    { role: 'assistant', content: '', history_start_index: 1, history_end_index: 7, created_at_ms: 2,
      tool_calls: ['a', 'b', 'c'].map(id => ({ id, name: 'bash', args: { cmd: id }, result: { exit_code: 0 } })) },
    { role: 'assistant', content: 'All passed.', history_start_index: 8, history_end_index: 8, created_at_ms: 3 },
  ]
  const ended = reconcileChatHistory(previous, saved, 'live')
  expect(ended.map(message => message.id)).toEqual(['user', 'live'])
  // The run-end refresh names the finished reply: nothing is rebuilt.
  const refreshed = reconcileChatHistory(ended, saved, ended.findLast(message => message.role === 'assistant')?.id)
  expect(refreshed.map(message => message.id)).toEqual(['user', 'live'])
  expect(refreshed[1].blocks).toBe(ended[1].blocks)
  // Without it, the tool calls come back as a new message: a remount.
  expect(reconcileChatHistory(ended, saved).some(message => !['user', 'live'].includes(message.id))).toBe(true)
})

test('a latest-page refresh keeps older rows loaded by scrolling up', () => {
  const saved: Message[] = [
    { role: 'user', content: 'q0', history_start_index: 0, history_revision: 'r1' },
    { role: 'assistant', content: 'a0', history_start_index: 1, history_end_index: 1, history_revision: 'r1' },
    { role: 'user', content: 'q1', history_start_index: 2, history_revision: 'r1' },
    { role: 'assistant', content: 'a1', history_start_index: 3, history_end_index: 3, history_revision: 'r1' },
  ]
  const onScreen = chatMessagesFromHistory(saved)
  const page = { messages: saved.slice(2), hasMore: true, firstIndex: 2, revision: 'r1' }
  const result = reconcileChatWindow(onScreen, page)
  expect(result.map(message => message.id)).toEqual(onScreen.map(message => message.id))
  // A rewritten history (another revision) drops the older rows.
  const rewritten = { ...page, revision: 'r2', messages: page.messages.map(message => ({ ...message, history_revision: 'r2' })) }
  expect(reconcileChatWindow(onScreen, rewritten).map(message => message.historyStartIndex)).toEqual([2, 3])
  // A page with nothing older reconciles like a full history.
  expect(reconcileChatWindow(onScreen, { messages: saved, hasMore: false }).length).toBe(4)
})
