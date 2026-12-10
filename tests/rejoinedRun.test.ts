import { expect, test } from 'bun:test'
import { dropSavedRunRows, type ChatMessage } from '../src/hooks/useChat'
import { turnReplies } from '../src/lib/turns'

const user = (id: string): ChatMessage => ({ id, role: 'user', blocks: [{ type: 'text', content: id }] })
const reply = (id: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({ id, role: 'assistant', blocks: [{ type: 'text', content: id }], ...extra })
const notice = (id: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({ id, role: 'event', event: 'terminal', blocks: [{ type: 'notice', ok: true, content: "Terminal 'bash-1' finished" }], ...extra })
const ids = (rows: ChatMessage[]) => rows.map(row => row.id)

test('a rejoined background notice run shows once', () => {
  const live: ChatMessage = { id: 'live', role: 'assistant', streaming: true, blocks: [{ type: 'notice', ok: true, content: "Terminal 'bash-1' finished" }, { type: 'text', content: 'x' }] }
  const rows = [user('u'), reply('a'), notice('saved-notice'), reply('saved-step'), live]
  expect(ids(dropSavedRunRows(rows, ['live']))).toEqual(['u', 'a', 'live'])
})

test('a rejoined hook run shows once', () => {
  const event = (id: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({ id, role: 'event', hook: 'ci', blocks: [{ type: 'text', content: 'build done' }], ...extra })
  const rows = [user('u'), reply('a'), event('saved-event'), reply('saved-step'), event('live-event', { streaming: true }), reply('live', { streaming: true })]
  expect(ids(dropSavedRunRows(rows, ['live-event', 'live']))).toEqual(['u', 'a', 'live-event', 'live'])
})

test('a rejoined turn the user started drops its saved steps', () => {
  const rows = [user('u1'), reply('a1'), user('u2'), reply('saved-step'), reply('live', { streaming: true })]
  expect(ids(dropSavedRunRows(rows, ['live'], true))).toEqual(['u1', 'a1', 'u2', 'live'])
})

test('without a matching start, nothing is dropped', () => {
  const rows = [user('u'), reply('a'), reply('live', { streaming: true, blocks: [] })]
  expect(ids(dropSavedRunRows(rows, ['live']))).toEqual(['u', 'a', 'live'])
})

test('a running background run takes the footer at once', () => {
  const rows = [user('u'), reply('a'), notice('n', { streaming: true })]
  expect(turnReplies(rows).lastReply.get('u')).toBeUndefined()
  const withReply = [user('u'), reply('a'), reply('live', { streaming: true, blocks: [] })]
  expect(turnReplies(withReply).lastReply.get('u')).toBe('live')
  const done = [user('u'), reply('a'), reply('b')]
  expect(turnReplies(done).lastReply.get('u')).toBe('b')
})
