import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { UserMessageContent } from '../src/components/chat/UserMessageContent'
import { hookIcon } from '../src/lib/hookPresentation'
import { SquareTerminal, Webhook } from 'lucide-react'

describe('UserMessageContent', () => {
  test('a just-sent message keeps image places at the top instead of file chips', () => {
    const html = renderToStaticMarkup(<UserMessageContent chat="c" content={'Look\n\nAttached files:\n[Image 1]\t/home/u/shot.png'} />)
    expect(html).toContain('aria-busy="true"')
    expect(html).not.toContain('shot.png')
  })

  test('non-image attachments still show their names', () => {
    const html = renderToStaticMarkup(<UserMessageContent chat="c" content={'Read\n\nAttached files:\n/home/u/notes.txt'} />)
    expect(html).not.toContain('aria-busy')
    expect(html).toContain('notes.txt')
  })
})

describe('queued hook icons', () => {
  test('use the runtime source like the chat does', () => {
    expect(hookIcon({ source: 'terminal:bash-2', hook: "Terminal 'bash-2' finished" })).toBe(SquareTerminal)
    expect(hookIcon({ source: 'webhook:/ping', hook: 'ping' })).toBe(Webhook)
  })
})
