import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { MessageBubble } from '../src/components/chat/MessageBubble'
import { chatMessagesFromHistory } from '../src/hooks/useChat'

const notice = {
  role: 'event' as const,
  event: 'terminal',
  source: 'terminal:4',
  terminal: 'make',
  exit_code: 1,
  content: "Terminal 'make' finished: exit 1 after 41m 12s, 18203 lines of output.\nCommand: make regress\nLast lines:\nFAILED",
}

test('a finished terminal is a notice, not a hook event', () => {
  const [message] = chatMessagesFromHistory([notice])
  expect(message.event).toBe('terminal')
  expect(message.blocks).toEqual([{ type: 'notice', ok: false, content: notice.content, event: 'terminal' }])
})

test('a finished subagent is the same kind of notice', () => {
  const [message] = chatMessagesFromHistory([{
    role: 'event', event: 'subagent', source: 'subagent:helper#c1', subagent: 'helper', ok: true,
    content: "Subagent 'helper' reached terminal state 'done'.\n\nSummary: all tests pass",
  }])
  expect(message.blocks).toEqual([{ type: 'notice', ok: true, content: expect.stringContaining('reached terminal state'), event: 'subagent' }])
  const html = renderToStaticMarkup(<MessageBubble message={message} chatName="chat" />)
  expect(html).not.toContain('Hook')
})

test('a notice is a collapsed hook row: its headline only, the full text once opened', () => {
  const [message] = chatMessagesFromHistory([notice])
  const html = renderToStaticMarkup(<MessageBubble message={message} chatName="chat" />)
  expect(html).toContain("Terminal &#x27;make&#x27; failed with exit 1 after 41m 12s")
  expect(html).toContain('aria-expanded="false"')
  expect(html).not.toContain('Command: make regress')  // only when expanded, never as a tooltip
  expect(html).not.toContain('title=')
  expect(html).toContain('color-status-danger')  // a failed exit marks the row
})
