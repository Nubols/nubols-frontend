import { expect, test } from 'bun:test'
import { reconcileChatWindow, type ChatMessage } from '../src/hooks/useChat'
import { headingSlug, keepFileLinks } from '../src/lib/fileLinks'
import { plainPreview, promptOutline } from '../src/lib/promptOutline'
import { elapsedTime } from '../src/lib/runningTerminals'
import { settingsFromSession } from '../src/lib/sessionSettings'
import { turnReplies } from '../src/lib/turns'
import { workspaceFileLink } from '../src/lib/workspacePath'
import type { SessionInfo } from '../src/lib/api'

const message = (id: string, role: ChatMessage['role'], content: string, index?: number): ChatMessage =>
  ({ id, role, blocks: content ? [{ type: 'text', content }] : [], historyStartIndex: index })

test('a running command counts hours, minutes and seconds', () => {
  expect(elapsedTime(0, 12_000)).toBe('12s')
  expect(elapsedTime(0, 184_000)).toBe('3m 4s')
  expect(elapsedTime(0, 10_872_000)).toBe('3h 1m 12s')
})

test('the outline joins prompts further up with the loaded ones, once each', () => {
  const loaded = [message('u2', 'user', 'Second', 4), message('a2', 'assistant', '**Done** with `it`', 5),
    { ...message('s', 'user', 'and this', 6), steered: true }, message('u3', 'user', 'Third', 8)]
  const older = [{ index: 0, prompt: '# First', reply: 'One' }, { index: 4, prompt: 'Second', reply: 'Done' }]
  expect(promptOutline(loaded, older).map(({ prompt, reply, messageId }) => [prompt, reply, messageId])).toEqual([
    ['First', 'One', undefined], ['Second', 'Done with it', 'u2'], ['Third', '', 'u3']])
})

test('a preview drops Markdown marks but keeps the words', () => {
  expect(plainPreview('## Title\n- see [the docs](x.md)\n```ts\ncode```')).toBe('Title see the docs code')
})

test('a preview leaves out tables and the attachment list', () => {
  expect(plainPreview('Compare:\n\n| A | B |\n| --- | --- |\n\nDone.')).toBe('Compare: Done.')
  expect(plainPreview('Look [Image 1]\n\nAttached files:\n[Image 1] /w/a.png')).toBe('Look [Image 1]')
})

test('a notice that wakes the agent takes the actions from the reply before it', () => {
  const rows = [message('u', 'user', 'go'), message('a', 'assistant', 'Done'), message('n', 'event', 'Message')]
  expect(turnReplies(rows).lastReply.get('u')).toBe('a')
  expect(turnReplies(rows, true).lastReply.get('u')).toBeUndefined()
  const tools: ChatMessage = { id: 'b', role: 'assistant', blocks: [{ type: 'tool_call', name: 'bash', args: {}, result: {} }] }
  expect(turnReplies([...rows, tools]).lastReply.get('u')).toBe('b')
  expect(turnReplies([...rows, tools]).copyText.get('b')).toBe('Done')
})

test('links in a document are read from its own folder', () => {
  expect(workspaceFileLink('../src/app.ts', '/w/docs', '/w')).toBe('src/app.ts')
  expect(workspaceFileLink('https://example.com/a.md', '/w/docs', '/w')).toBeNull()
  expect(keepFileLinks('src/app.ts:42')).toBe('src/app.ts:42')
  expect(headingSlug('How it works, again!')).toBe('how-it-works-again')
})

test('a reply kept from the last visit gives way to the saved rows', () => {
  const shown = [message('u', 'user', 'go', 0), { ...message('live', 'assistant', 'half'), cachedLive: true }]
  const page = { messages: [{ role: 'user', content: 'go', history_start_index: 0 }, { role: 'assistant', content: 'whole', history_start_index: 1 }], firstIndex: 0, hasMore: false }
  const rows = reconcileChatWindow(shown, page as never)
  expect(rows.some(row => row.cachedLive)).toBe(false)
  expect(rows.at(-1)?.blocks).toEqual([{ type: 'text', content: 'whole' }])
})

test('a chat\'s settings keep an override apart from the effective value', () => {
  const session = { agent: 'reviewer', cwd: '/w/app', security_mode: 'full', security_mode_override: null, model: 'm', reasoning_effort: 'high' } as unknown as SessionInfo
  expect(settingsFromSession(session)).toMatchObject({ agent: 'reviewer', cwd: '/w/app', securityMode: 'full', securityModeOverride: null, model: 'm', modelOverride: null, reasoningEffort: 'high' })
})
