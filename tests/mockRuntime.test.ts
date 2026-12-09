import { expect, test } from 'bun:test'
import {
  createMockRuntimePreview,
  createMockRuntimeTransport,
  mockRuntimeBaselineScenarios,
  mockRuntimePreviewChat,
  mockRuntimePreviewModes,
  mockRuntimePreviewViewports,
} from '../src/runtime/mockRuntime'

test('mock runtime provides deterministic workspace catalogs', async () => {
  const transport = createMockRuntimeTransport()

  expect(await transport.request('/health').then(response => response.json())).toEqual({ ok: true })
  expect(await transport.request('/chats').then(response => response.json())).toMatchObject({
    chats: [
      { name: mockRuntimePreviewChat, display_name: 'Refine the design system' },
      { name: 'sub-global-config', parent_chat: mockRuntimePreviewChat, depth: 1, last_child: false },
      { name: 'sub-usage-view', parent_chat: mockRuntimePreviewChat, depth: 1, last_child: true },
      { name: 'sub-usage-review', parent_chat: 'sub-usage-view', depth: 2, last_child: true },
      { display_name: 'Document the Runtime API' },
      { display_name: 'Draft the release notes', pinned_at_ms: 1 },
    ],
  })
  expect(await transport.request('/models').then(response => response.json())).toMatchObject({
    default_model: 'gpt-5.2-codex',
  })
})

test('mock runtime exposes a populated preview session', async () => {
  const transport = createMockRuntimeTransport()
  const encodedChat = encodeURIComponent(mockRuntimePreviewChat)

  expect(await transport.request(`/chat/${encodedChat}/session`).then(response => response.json())).toMatchObject({
    chat: mockRuntimePreviewChat,
    agent: 'Frontend',
    cwd: '/workspace/nubols-frontend',
  })
  expect(await transport.request(`/chat/${encodedChat}`).then(response => response.json())).toMatchObject({
    messages: [
      { role: 'user' },
      { role: 'assistant', tool_calls: [{ name: 'shell' }] },
      { role: 'user' },
      { role: 'assistant' },
    ],
  })
})

test('mock runtime completes inactive streams without network access', async () => {
  const transport = createMockRuntimeTransport()

  await new Promise<void>((resolve, reject) => {
    transport.stream(`/chat/${mockRuntimePreviewChat}/stream`, {
      completeStatuses: [204],
      onCompleteStatus: status => {
        expect(status).toBe(204)
        resolve()
      },
      onEvent: () => reject(new Error('inactive stream emitted an event')),
      onError: reject,
    })
  })
})

test('mock runtime exposes every deterministic frontend preview state', async () => {
  expect(mockRuntimePreviewModes).toEqual([
    'workspace',
    'session',
    'empty',
    'unavailable',
    'agents',
    'capabilities',
    'settings',
    'dialog',
    'events',
    'approval',
    'activity',
    'streaming',
  ])

  expect(createMockRuntimePreview('session').workspaceProps).toMatchObject({
    initialView: 'sessions',
    initialChat: mockRuntimePreviewChat,
  })
  expect(createMockRuntimePreview('agents').workspaceProps.initialView).toBe('agents')
  expect(createMockRuntimePreview('capabilities').workspaceProps.initialView).toBe('connections')
  expect(createMockRuntimePreview('settings').workspaceProps).toMatchObject({
    initialView: 'agents',
    initialAgentBuilder: true,
  })
  expect(createMockRuntimePreview('dialog').workspaceProps.initialDeleteChat).toBe(mockRuntimePreviewChat)
  expect(createMockRuntimePreview('events').workspaceProps.initialChat).toBe(mockRuntimePreviewChat)
  expect(createMockRuntimePreview('approval').workspaceProps.initialChat).toBe(mockRuntimePreviewChat)

  const emptyTransport = createMockRuntimePreview('empty').transport
  expect(await emptyTransport.request('/chats').then(response => response.json())).toEqual({ chats: [] })

  const unavailableTransport = createMockRuntimePreview('unavailable').transport
  expect((await unavailableTransport.request('/health')).status).toBe(503)

  const approvalTransport = createMockRuntimePreview('approval').transport
  const approvalChats = await approvalTransport.request('/chats').then(response => response.json())
  expect(approvalChats.chats.find((chat: { name: string }) => chat.name === mockRuntimePreviewChat)).toMatchObject({
    run: { status: 'needs_input', input_options: ['Allow', 'Deny'] },
  })
  expect(await approvalTransport.request('/commands').then(response => response.json())).toMatchObject({
    commands: [
      { name: 'help' }, { name: 'compact' }, { name: 'context' },
      { name: 'cwd' }, { name: 'agent' }, { name: 'effort' },
      { name: 'safe' }, { name: 'security' }, { name: 'unsafe' },
    ],
  })
})

test('baseline manifest covers required workspace states and responsive widths', () => {
  expect(mockRuntimePreviewViewports.mobile.width).toBe(375)
  expect(mockRuntimePreviewViewports.narrow.width).toBe(768)
  expect(mockRuntimeBaselineScenarios.map(scenario => scenario.id)).toEqual([
    'default-workspace',
    'populated-session',
    'empty-workspace',
    'runtime-unavailable',
    'agent-settings',
    'delete-dialog',
    'chat-events',
    'tool-approval',
    'tool-activity',
    'narrow-workspace',
    'mobile-workspace',
  ])
})

test('idle mock streams match the HTTP completion contract', async () => {
  const transport = createMockRuntimeTransport()
  const calls: string[] = []
  transport.stream('/chat/idle/stream', {
    completeStatuses: [204],
    onCompleteStatus: status => calls.push(`status:${status}`),
    onDone: () => calls.push('done'),
    onEvent: () => calls.push('event'),
    onError: error => calls.push(error.message),
  })
  await new Promise<void>(resolve => queueMicrotask(resolve))
  expect(calls).toEqual(['status:204'])

  const error = await new Promise<Error>(resolve => {
    transport.stream('/chat/idle/stream', { onEvent: () => {}, onError: resolve })
  })
  expect(error.message).toBe('HTTP 204')
})


test('mock image messages can be edited and retain attachments without affecting another preview', async () => {
  const transport = createMockRuntimeTransport('session')
  const path = `/chat/${mockRuntimePreviewChat}`
  const original = await transport.request(path).then(response => response.json())
  const user = original.messages[2]
  expect(user.history_start_index).toBe(2)
  const images = await transport.request(`${path}/images`, {
    method: 'POST', body: JSON.stringify({ content: user.content }),
  }).then(response => response.json())
  expect(images.images[0].label).toBe('[Image 1]')
  expect(images.images[0].url).toBeTruthy()

  const content = user.content.replace('Which controls change, and how?', 'Review this image instead.')
  const events: unknown[] = []
  await new Promise<void>((resolve, reject) => transport.stream(path, {
    init: { method: 'POST', body: JSON.stringify({ message: content, replace_last_user: user.content, replace_last_user_index: 2 }) },
    onEvent: event => events.push(event), onDone: resolve, onError: reject,
  }))
  expect(events[0]).toMatchObject({ type: 'user_accepted', message_index: 2 })
  const edited = await transport.request(path).then(response => response.json())
  expect(edited.messages[2].content).toBe(content)
  const other = await createMockRuntimeTransport('session').request(path).then(response => response.json())
  expect(other.messages[2].content).toBe(user.content)
})


test('workspace preview supplies files, diffs, prompt and terminal catalogs', async () => {
  const transport = createMockRuntimeTransport('session')
  const read = (path: string) => transport.request(path).then(response => response.json())
  const listing = await read('/workspace/files?path=nubols-frontend')
  expect(listing.entries).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'src', type: 'directory' }),
    expect.objectContaining({ name: 'README.md', type: 'file' }),
  ]))
  expect((await read('/changes')).changes.length).toBeGreaterThanOrEqual(3)
  expect((await read('/changes/preview-sidebar')).change.patch).toContain('aria-label')
  expect((await read(`/chat/${mockRuntimePreviewChat}/system-prompt`)).system_prompt).toContain('Preview system instructions')
  expect((await read(`/chat/${mockRuntimePreviewChat}/terminals`)).items).toHaveLength(3)
})

test('workspace preview edits stay in memory and reject stale saves', async () => {
  const transport = createMockRuntimeTransport('session')
  const path = 'nubols-frontend/README.md'
  const original = await transport.request(`/workspace/file?path=${path}`).then(response => response.json())
  const save = (expected: string) => transport.request('/workspace/file', { method: 'PUT', body: JSON.stringify({ path, content: '# Edited preview', expected_content: expected }) })
  expect((await save(original.content)).status).toBe(200)
  expect((await save(original.content)).status).toBe(409)
  const independent = await createMockRuntimeTransport('session').request(`/workspace/file?path=${path}`).then(response => response.json())
  expect(independent.content).toBe(original.content)
})
