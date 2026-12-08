import { describe, expect, test } from 'bun:test'
import type { ChatMessage } from '../src/hooks/useChat'
import { startsHookTurn, turnReplies } from '../src/lib/turns'

const user = (id: string): ChatMessage => ({ id, role: 'user', blocks: [{ type: 'text', content: 'test' }] })
const answer = (id: string): ChatMessage => ({ id, role: 'assistant', blocks: [{ type: 'text', content: 'Test received' }] })
const toolStep = (id: string): ChatMessage => ({ id, role: 'assistant', blocks: [{ type: 'tool_call', id: 't', name: 'bash', input: '{}' } as never] })
const notice = (id: string): ChatMessage => ({ id, role: 'event', event: 'terminal', blocks: [{ type: 'notice', ok: true, content: "Terminal 'bash-1' finished" }] })

describe('turn boundaries', () => {
  test('a notice after the final answer starts its own turn', () => {
    expect(startsHookTurn([user('u'), answer('a'), notice('n'), answer('r')], 2)).toBe(true)
  })

  test('a notice a running turn took between steps joins that turn', () => {
    expect(startsHookTurn([user('u'), toolStep('a'), notice('n'), answer('r')], 2)).toBe(false)
    expect(startsHookTurn([user('u'), notice('n'), answer('r')], 1)).toBe(false)
  })

  test('a notice after a stopped reply starts a turn', () => {
    expect(startsHookTurn([user('u'), { ...toolStep('a'), stopped: true }, notice('n')], 2)).toBe(true)
  })

  test('hooks in a row: only the first starts the turn', () => {
    expect(startsHookTurn([answer('a'), notice('n1'), notice('n2')], 1)).toBe(true)
    expect(startsHookTurn([answer('a'), notice('n1'), notice('n2')], 2)).toBe(false)
  })
})

describe('turn replies', () => {
  const reply = (id: string, content: string): ChatMessage => ({ id, role: 'assistant', blocks: [{ type: 'text', content }] })

  test('the last reply copies every reply in the turn, notice replies included', () => {
    const turns = turnReplies([user('u'), reply('a', 'Test received'), notice('n'), toolStep('t'), reply('r', 'Done')])
    expect(turns.lastReply.get('u')).toBe('r')
    expect(turns.copyText.get('r')).toBe('Test received\n\nDone')
    expect(turns.keyOf.get('a')).toBe('u')
    expect(turns.keyOf.get('n')).toBe('u')
  })

  test('a user message closes the turn; a steered one does not', () => {
    const turns = turnReplies([
      user('u1'), reply('a', 'One'),
      { ...user('s'), steered: true }, reply('b', 'Two'),
      user('u2'), reply('c', 'Three'),
    ])
    expect(turns.lastReply.get('u1')).toBe('b')
    expect(turns.copyText.get('b')).toBe('One\n\nTwo')
    expect(turns.copyText.get('c')).toBe('Three')
    expect(turns.copyText.has('a')).toBe(false)
  })
})
