import { expect, test } from 'bun:test'
import { tailStart } from '../src/hooks/useTailFirst'
import type { ChatMessage } from '../src/hooks/useChat'

const message = (content: string, tools = 0): ChatMessage => ({ id: content.slice(0, 5), role: 'assistant',
  blocks: [{ type: 'text', content }, ...Array.from({ length: tools }, () => ({ type: 'tool_call' as const, name: 'bash', args: {} }))] })

test('the end of a chat that fills the screen', () => {
  const chat = Array.from({ length: 20 }, () => message('x'.repeat(720))) // 8 lines and its margins
  expect(tailStart(chat, 20, 50)).toBe(15)
  expect(tailStart(chat, 15, 50)).toBe(10)
  expect(tailStart(chat, 3, 500)).toBe(0)
  expect(tailStart([], 0, 50)).toBe(0)
})

test('lines and tool calls count, and one long message is enough', () => {
  expect(tailStart([message('a'), message('a\n'.repeat(60))], 2, 50)).toBe(1)
  expect(tailStart([message('a'), message('a', 30)], 2, 50)).toBe(1)
})
