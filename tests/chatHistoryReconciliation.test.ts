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

test('a command result keeps its card when its saved copy arrives', () => {
  const user: ChatMessage = { id: 'user', role: 'user', blocks: [{ type: 'text', content: '/usage' }], commandInput: true }
  const card = (id: string, content: string): ChatMessage => ({ id, role: 'command', command: 'usage', blocks: [],
    commandResult: { format: 'usage', content, data: { days: 7 } } })
  const saved: Message[] = [
    { role: 'user', content: '/usage', command_input: true, history_start_index: 0 },
    { role: 'command', command: 'usage', content: '25M tokens', format: 'usage', data: { days: 7 }, history_start_index: 1 },
  ]
  const result = reconcileChatHistory([user, card('live', '25M tokens')], saved, 'live')
  expect(result.map(message => message.id)).toEqual(['user', 'live'])
  expect(result[1].historyStartIndex).toBe(1)
  expect(reconcileChatHistory([user, card('live', 'another result')], saved, 'live')[1].id).not.toBe('live')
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
  // Without it too: the saved steps are one reply, like the live one.
  expect(reconcileChatHistory(ended, saved).some(message => !['user', 'live'].includes(message.id))).toBe(false)
})

test('a run saved as several steps loads as one reply, like the live stream', () => {
  const saved: Message[] = [
    { role: 'event', event: 'hook', hook: 'play', content: 'Webhook fired: hi', history_start_index: 0 },
    { role: 'assistant', content: 'A webhook fired. Let me check.', history_start_index: 1, history_end_index: 4, created_at_ms: 2,
      tool_calls: [{ id: 'r', name: 'read_file', args: { path: 'README.md' }, result: {} }] },
    { role: 'assistant', content: '', history_start_index: 5, history_end_index: 6, created_at_ms: 3,
      tool_calls: [{ id: 'b', name: 'bash', args: { cmd: 'true' }, result: {} }] },
    { role: 'assistant', content: 'All checked.', history_start_index: 7, history_end_index: 7, created_at_ms: 4, completed_at_ms: 5 },
    { role: 'user', content: 'Thanks', history_start_index: 8 },
    { role: 'assistant', content: 'You are welcome.', history_start_index: 9, history_end_index: 9 },
  ]
  const rows = chatMessagesFromHistory(saved)
  expect(rows.map(row => row.role)).toEqual(['event', 'assistant', 'user', 'assistant'])
  expect(rows[1].blocks.map(block => block.type === 'text' ? block.content : block.type)).toEqual(['A webhook fired. Let me check.', 'tool_call', 'tool_call', 'All checked.'])
  expect([rows[1].historyStartIndex, rows[1].historyEndIndex, rows[1].completedAtMs]).toEqual([1, 7, 5])
})

test('a latest-page refresh keeps older rows loaded by scrolling up', () => {
  const saved: Message[] = [
    { role: 'user', content: 'q0', history_start_index: 0, history_revision: 'r1' },
    { role: 'assistant', content: 'a0', history_start_index: 1, history_end_index: 1, history_revision: 'r1' },
    { role: 'user', content: 'q1', history_start_index: 2, history_revision: 'r1', created_at_ms: 20 },
    { role: 'assistant', content: 'a1', history_start_index: 3, history_end_index: 3, history_revision: 'r1' },
  ]
  const onScreen = chatMessagesFromHistory(saved)
  const page = { messages: saved.slice(2), hasMore: true, firstIndex: 2, revision: 'r1' }
  const result = reconcileChatWindow(onScreen, page)
  expect(result.map(message => message.id)).toEqual(onScreen.map(message => message.id))
  // Every message added changes the revision: the older rows still match.
  const grown = { ...page, revision: 'r2', messages: page.messages.map(message => ({ ...message, history_revision: 'r2' })) }
  expect(reconcileChatWindow(onScreen, grown).map(message => message.id)).toEqual(onScreen.map(message => message.id))
  // A rewritten history (another message where the page starts) drops them.
  const rewritten = { ...grown, messages: grown.messages.map(message => ({ ...message, created_at_ms: 99 })) }
  expect(reconcileChatWindow(onScreen, rewritten).map(message => message.historyStartIndex)).toEqual([2, 3])
  // A page with nothing older reconciles like a full history.
  expect(reconcileChatWindow(onScreen, { messages: saved, hasMore: false }).length).toBe(4)
})

test('session messages use one notice with a readable sender and no reply routing footer', () => {
  const content = 'Message from session "Math Research"\nHello\n\nSent by session "chat-123". If you have the send_message tool, you can reply with it to that session.'
  const [message] = chatMessagesFromHistory([{ role: 'event', event: 'message', source: 'message:chat-123#1', content }])
  expect(message.blocks).toEqual([{ type: 'notice', event: 'message', ok: true, content: 'Message from Math Research\nHello' }])
})
