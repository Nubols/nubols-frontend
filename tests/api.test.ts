import { afterEach, expect, test } from 'bun:test'
import {
  cancelChat,
  respondInput,
  setSessionAgent,
  fetchSession,
  fetchConfigurationDocument,
  fetchConfigurationEntry,
  saveHook,
  saveMcp,
  saveAgent,
  saveFileCapability,
  deleteCapability,
  configureRuntimeTransport,
  fetchChats,
  searchChats,
  uploadAttachment,
  deleteAttachment,
  fetchModels,
  fetchCommands,
  saveWorkspaceFile,
  reconnectStream,
  setSessionCwd,
  setSessionModel,
  setSessionReasoningEffort,
  setSessionSecurityMode,
  streamMessage,
  streamRunStatus,
} from '../src/lib/api'
import type { RuntimeTransport } from '../src/runtime/transport'
import { createHttpRuntimeTransport, createLocalRuntimeTransport } from '../src/runtime/transport'

const originalFetch = globalThis.fetch

test('attachments upload raw bytes through configured transport with an escaped filename', async () => {
  const file = new File(['pdf data'], 'my cv.pdf')
  configureRuntimeTransport({ request: async (path: string, init?: RequestInit) => {
    expect(path).toBe('/files/upload?name=my%20cv.pdf&cwd=.')
    expect(init?.method).toBe('POST')
    expect(init?.body).toBe(file)
    return Response.json({ path: '/workspace/.nubols-attachments/cv.pdf' })
  } } as RuntimeTransport)
  expect(await uploadAttachment(file)).toBe('/workspace/.nubols-attachments/cv.pdf')
  await expect(uploadAttachment(new File([], 'empty'))).rejects.toThrow()
})
test('attachment removal uses the authenticated runtime transport', async () => {
  configureRuntimeTransport({ request: async (path: string, init?: RequestInit) => {
    expect(path).toBe('/files/attachment?path=%2Fworkspace%2Fattachments%2F1-cv.pdf')
    expect(init?.method).toBe('DELETE')
    return new Response(null, { status: 204 })
  } } as RuntimeTransport)
  await deleteAttachment('/workspace/attachments/1-cv.pdf')
})

test('file saves include the version opened by the user and surface conflicts', async () => {
  configureRuntimeTransport({ request: async (path: string, init?: RequestInit) => {
    expect(path).toBe('/workspace/file')
    expect(init?.method).toBe('PUT')
    expect(JSON.parse(String(init?.body))).toEqual({ path: 'project/main.cc', content: 'new', expected_content: 'old' })
    return Response.json({ error: 'File changed on disk; reload before saving' }, { status: 409 })
  } } as RuntimeTransport)
  await expect(saveWorkspaceFile('project/main.cc', 'new', 'old')).rejects.toThrow('changed on disk')
})

test('command catalog is fetched once for the active runtime', async () => {
  let calls = 0
  configureRuntimeTransport({ request: async path => {
    expect(path).toBe('/commands')
    calls++
    return Response.json({ commands: [{ name: 'compact', description: 'Compact context' }] })
  } } as RuntimeTransport)
  expect(await fetchCommands()).toEqual([{ name: 'compact', description: 'Compact context' }])
  expect(await fetchCommands()).toHaveLength(1)
  expect(calls).toBe(1)
})

test('searchChats sends escaped queries, pagination and cancellation through the runtime transport', async () => {
  let called = ''
  const controller = new AbortController()
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    called = String(input)
    expect(init?.signal).toBe(controller.signal)
    return Response.json({ chats: [{ name: 'redis', project: 'Cache', snippet: 'Ready', updated_at_ms: 1 }], total: 1, total_chats: 13, limit: 5, offset: 10 })
  }) as typeof fetch
  const result = await searchChats('redis & cache', 5, 10, controller.signal)
  expect(called).toContain('/chats/search?q=redis+%26+cache&limit=5&offset=10')
  expect(result.total_chats).toBe(13)
})

test('searchChats rejects failed and invalid responses', async () => {
  globalThis.fetch = (async () => new Response('', { status: 503 })) as typeof fetch
  await expect(searchChats('test')).rejects.toThrow('503')
  globalThis.fetch = (async () => Response.json({ chats: [], total: '13' })) as typeof fetch
  await expect(searchChats('test')).rejects.toThrow('Invalid search response')
})

afterEach(() => {
  globalThis.fetch = originalFetch
  configureRuntimeTransport(createHttpRuntimeTransport('/api'))
})

function streamResponse(chunks: string[]) {
  const encoder = new TextEncoder()
  return new Response(new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}

test('streamMessage handles fragmented SSE, malformed payloads, and DONE', async () => {
  const events: unknown[] = []
  let done = false
  let resolve: () => void = () => {}
  const completed = new Promise<void>(r => { resolve = r })

  globalThis.fetch = (async () => streamResponse([
    'data: {"type":"text","content":"hel',
    'lo"}\n\ndata: {broken}\n\ndata: [DONE]\n\n',
  ])) as typeof fetch

  streamMessage('chat-a', 'hello', event => events.push(event), () => {
    done = true
    resolve()
  }, () => { throw new Error('unexpected stream error') })

  await completed
  expect(events).toEqual([{ type: 'text', content: 'hello' }])
  expect(done).toBe(true)
})

test('streamMessage includes an explicit reasoning effort on the initial request', async () => {
  let requestBody: unknown
  let resolve: () => void = () => {}
  const completed = new Promise<void>(r => { resolve = r })

  globalThis.fetch = (async (_input, init) => {
    requestBody = JSON.parse(String(init?.body))
    return streamResponse(['data: [DONE]\n\n'])
  }) as typeof fetch

  streamMessage(
    'chat-a',
    'hello',
    () => {},
    resolve,
    () => { throw new Error('unexpected stream error') },
    'Default',
    'sandbox',
    'xhigh',
    'gpt-5.6',
  )

  await completed
  expect(requestBody).toEqual({
    message: 'hello',
    agent: 'Default',
    security_mode: 'sandbox',
    reasoning_effort: 'xhigh',
    model: 'gpt-5.6',
  })
})

test('streamMessage does not override the agent\'s security when none was chosen', async () => {
  let requestBody: unknown
  let resolve: () => void = () => {}
  const completed = new Promise<void>(r => { resolve = r })

  globalThis.fetch = (async (_input, init) => {
    requestBody = JSON.parse(String(init?.body))
    return streamResponse(['data: [DONE]\n\n'])
  }) as typeof fetch

  streamMessage(
    'chat-a',
    'hello',
    () => {},
    resolve,
    () => { throw new Error('unexpected stream error') },
    'Default',
    undefined,
    undefined,
    'default',
  )

  await completed
  expect(requestBody).toEqual({ message: 'hello', agent: 'Default' })
})

test('streamMessage sends a chosen Default: the agent may be in Sandbox', async () => {
  let requestBody: unknown
  let resolve: () => void = () => {}
  const completed = new Promise<void>(r => { resolve = r })

  globalThis.fetch = (async (_input, init) => {
    requestBody = JSON.parse(String(init?.body))
    return streamResponse(['data: [DONE]\n\n'])
  }) as typeof fetch

  streamMessage(
    'chat-a',
    'hello',
    () => {},
    resolve,
    () => { throw new Error('unexpected stream error') },
    'Default',
    'default',
    undefined,
    'default',
  )

  await completed
  expect(requestBody).toEqual({ message: 'hello', agent: 'Default', security_mode: 'default' })
})

test('setSessionSecurityMode returns the resolved mode and override state', async () => {
  let requestBody: unknown
  const session = {
    chat: 'security chat',
    model: 'gpt-5.6',
    reasoning_effort: 'medium',
    security_mode: 'sandbox',
    security_mode_override: null,
  }
  globalThis.fetch = (async (_input, init) => {
    requestBody = JSON.parse(String(init?.body))
    return Response.json(session)
  }) as typeof fetch

  expect(await setSessionSecurityMode('security chat', 'default')).toEqual(session)
  expect(requestBody).toEqual({ mode: 'default' })
})

test('fetchModels exposes the backend model catalog', async () => {
  const catalog = {
    models: [{ slug: 'gpt-5.6', display_name: 'GPT-5.6' }],
    default_model: 'gpt-5.6',
    warning: null,
  }
  globalThis.fetch = (async () => Response.json(catalog)) as typeof fetch
  expect(await fetchModels()).toEqual(catalog)
})

test('fetchChats rejects gateway errors instead of returning an invalid list', async () => {
  globalThis.fetch = (async () => Response.json(
    { error: 'authentication required' },
    { status: 401 },
  )) as typeof fetch

  await expect(fetchChats()).rejects.toThrow('Failed to fetch chats (401)')
})

test('runtime API requests use the configured transport contract', async () => {
  let requestedPath = ''
  const customTransport: RuntimeTransport = {
    request: async path => {
      requestedPath = path
      return Response.json({ models: [], default_model: 'test-model' })
    },
    stream: () => { throw new Error('unexpected stream') },
    reconnectingStream: () => { throw new Error('unexpected reconnecting stream') },
  }

  configureRuntimeTransport(customTransport)
  expect(await fetchModels()).toEqual({ models: [], default_model: 'test-model' })
  expect(requestedPath).toBe('/models')
})

test('local runtime transport routes directly and adds desktop authentication', async () => {
  let requestUrl = ''
  let requestHeaders = new Headers()
  const fetchStub = (async (input, init) => {
    requestUrl = String(input)
    requestHeaders = new Headers(init?.headers)
    return Response.json({ ok: true })
  }) as typeof fetch
  globalThis.fetch = fetchStub

  const localTransport = createLocalRuntimeTransport({
    origin: 'http://127.0.0.1:7777/',
    token: 'desktop-secret',
  })
  await localTransport.request('/health/ready', {
    headers: { 'X-Nubols-Test': 'yes' },
  })

  expect(requestUrl).toBe('http://127.0.0.1:7777/health/ready')
  expect(requestHeaders.get('authorization')).toBe('Bearer desktop-secret')
  expect(requestHeaders.get('x-nubols-test')).toBe('yes')
  expect(globalThis.fetch).toBe(fetchStub)
})

test('setSessionModel updates a chat-scoped model override', async () => {
  let requestUrl = ''
  let requestBody: unknown
  const session = { model: 'gpt-5.6', model_source: 'session', model_override: 'gpt-5.6' }
  globalThis.fetch = (async (input, init) => {
    requestUrl = String(input)
    requestBody = JSON.parse(String(init?.body))
    return Response.json(session)
  }) as typeof fetch

  expect(await setSessionModel('model chat', 'gpt-5.6')).toEqual(session)
  expect(requestUrl).toContain('/chat/model%20chat/model')
  expect(requestBody).toEqual({ model: 'gpt-5.6' })
})

test('setSessionReasoningEffort updates a chat-scoped override', async () => {
  let requestUrl = ''
  let requestMethod = ''
  let requestBody: unknown
  const session = {
    reasoning_effort: 'high',
    reasoning_effort_source: 'session',
    reasoning_effort_override: 'high',
  }

  globalThis.fetch = (async (input, init) => {
    requestUrl = String(input)
    requestMethod = init?.method ?? ''
    requestBody = JSON.parse(String(init?.body))
    return Response.json(session)
  }) as typeof fetch

  expect(await setSessionReasoningEffort('chat with spaces', 'high')).toEqual(session)
  expect(requestUrl).toContain('/chat/chat%20with%20spaces/effort')
  expect(requestMethod).toBe('PUT')
  expect(requestBody).toEqual({ effort: 'high' })
})

test('setSessionCwd updates a chat without starting a turn', async () => {
  let requestUrl = ''
  let requestMethod = ''
  let requestBody: unknown
  const session = { cwd: '/workspace/project', workspace_root: '/workspace' }
  globalThis.fetch = (async (input, init) => {
    requestUrl = String(input)
    requestMethod = init?.method ?? ''
    requestBody = JSON.parse(String(init?.body))
    return Response.json(session)
  }) as typeof fetch

  expect(await setSessionCwd('project chat', 'project')).toEqual(session)
  expect(requestUrl).toContain('/chat/project%20chat/cwd')
  expect(requestMethod).toBe('PUT')
  expect(requestBody).toEqual({ path: 'project' })
})

test('setSessionCwd exposes the runtime validation error', async () => {
  globalThis.fetch = (async () => Response.json(
    { ok: false, error: 'session directory does not exist: /workspace/missing' },
    { status: 400 },
  )) as typeof fetch

  await expect(setSessionCwd('project chat', 'missing')).rejects.toThrow(
    'session directory does not exist: /workspace/missing',
  )
})

test('cancelChat sends a chat-scoped cancellation request', async () => {
  let requestUrl = ''
  let requestMethod = ''

  globalThis.fetch = (async (input, init) => {
    requestUrl = String(input)
    requestMethod = init?.method ?? ''
    return new Response('{"ok":true}', { status: 202 })
  }) as typeof fetch

  await cancelChat('chat with spaces')
  expect(requestUrl).toContain('/chat/chat%20with%20spaces/cancel')
  expect(requestMethod).toBe('POST')
})

test('streamRunStatus receives the initial snapshot and can be stopped', async () => {
  let resolve: () => void = () => {}
  const received = new Promise<unknown>(r => { resolve = r })
  let stop: () => void = () => {}

  globalThis.fetch = (async () => streamResponse([
    ': heartbeat\n\n',
    'data: {"type":"run_snapshot","runs":[]}\n\n',
  ])) as typeof fetch

  stop = streamRunStatus(event => {
    resolve(event)
    stop()
  }, () => { throw new Error('unexpected status stream error') })

  expect(await received).toEqual({ type: 'run_snapshot', runs: [] })
})

test('reconnectStream treats an idle 204 as a normal miss', async () => {
  let resolve: () => void = () => {}
  const completed = new Promise<void>(r => { resolve = r })

  globalThis.fetch = (async () => new Response(null, { status: 204 })) as typeof fetch
  reconnectStream('idle-chat', () => {
    throw new Error('unexpected stream event')
  }, () => {
    throw new Error('unexpected stream completion')
  }, resolve)

  await completed
  expect(true).toBe(true)
})

test('configuration editors send the captured revision without fetching a replacement at save time', async () => {
  const requests: Array<{ path: string; body: unknown }> = []
  configureRuntimeTransport({ request: async (path: string, init?: RequestInit) => {
    requests.push({ path, body: init?.body ? JSON.parse(String(init.body)) : null })
    return Response.json({ error: 'stale' }, { status: 409 })
  } } as RuntimeTransport)
  await expect(saveAgent('Reviewer', 'draft', 'opened-agent-revision')).rejects.toThrow('draft has been kept')
  await expect(saveFileCapability('rules', 'style', 'draft', 'opened-rule-revision')).rejects.toThrow('draft has been kept')
  expect(requests).toEqual([
    { path: '/agents/Reviewer', body: { agent_md: 'draft', expected_revision: 'opened-agent-revision' } },
    { path: '/capabilities/rules/style', body: { content: 'draft', expected_revision: 'opened-rule-revision' } },
  ])
})

test('document reads return content and revision together; deletion carries that revision', async () => {
  const document = { content: 'old', revision: 'opened', exists: true, source: '/workspace/.nubols/rules/style.md' }
  configureRuntimeTransport({ request: async (path: string, init?: RequestInit) => {
    if (!init?.method) {
      expect(path).toBe('/configuration/documents/rules/style')
      return Response.json(document)
    }
    expect(path).toBe('/capabilities/rules/style')
    expect(init.method).toBe('DELETE')
    expect(new Headers(init.headers).get('If-Match')).toBe('opened')
    return Response.json({ ok: true })
  } } as RuntimeTransport)
  const opened = await fetchConfigurationDocument('rules', 'style')
  expect(opened).toEqual(document)
  await deleteCapability('rules', 'style', opened.revision)
})

test('hook and MCP editors retain entry revisions and shared Telegram revision', async () => {
  const requests: Array<{ path: string; body: unknown }> = []
  configureRuntimeTransport({ request: async (path: string, init?: RequestInit) => {
    if (!init?.method) return Response.json({ value: { name: 'alerts', event: 'telegram', prompt: 'Old' },
      revision: 'opened-hook', shared_revision: 'opened-token', exists: true, source: '/hooks.json' })
    requests.push({ path, body: JSON.parse(String(init.body)) })
    return Response.json({ error: 'stale' }, { status: 409 })
  } } as RuntimeTransport)
  const opened = await fetchConfigurationEntry('hooks', 'alerts')
  await expect(saveHook('alerts', { event: 'telegram', prompt: 'Draft', telegram_token: 'new-token' },
    opened.revision, opened.shared_revision ?? '')).rejects.toThrow('draft has been kept')
  await expect(saveMcp({ name: 'server', description: 'Draft', transport: 'http', url: 'https://example.test' },
    'opened-mcp')).rejects.toThrow('draft has been kept')
  expect(requests).toEqual([
    { path: '/capabilities/hooks/alerts', body: { event: 'telegram', prompt: 'Draft', telegram_token: 'new-token',
      expected_revision: 'opened-hook', expected_shared_revision: 'opened-token' } },
    { path: '/mcps', body: { name: 'server', description: 'Draft', transport: 'http', url: 'https://example.test',
      expected_revision: 'opened-mcp' } },
  ])
})


test('chat mutations reject runtime errors and accept successful empty responses', async () => {
  for (const response of [Response.json({ error: 'Permission denied' }, { status: 403 }), new Response('Gateway unavailable', { status: 503 })]) {
    configureRuntimeTransport({ request: async () => response.clone() } as RuntimeTransport)
    const message = response.status === 403 ? 'Permission denied' : 'HTTP 503'
    await expect(setSessionAgent('chat', 'Coder')).rejects.toThrow(message)
    await expect(setSessionAgent('chat', null)).rejects.toThrow(message)
    await expect(respondInput('chat', 'approval', 0)).rejects.toThrow(message)
    await expect(cancelChat('chat')).rejects.toThrow(message)
  }
  configureRuntimeTransport({ request: async () => new Response(null, { status: 204 }) } as RuntimeTransport)
  await setSessionAgent('chat', null)
  await respondInput('chat', 'approval', 0)
  await cancelChat('chat')
})

test('a failed request from the previous runtime cannot clear the active command cache', async () => {
  let failOld: (error: Error) => void = () => {}
  configureRuntimeTransport({ request: () => new Promise<Response>((_, reject) => { failOld = reject }) } as RuntimeTransport)
  const old = fetchCommands().catch(error => error)
  let calls = 0
  configureRuntimeTransport({ request: async () => {
    calls++
    return Response.json({ commands: [{ name: 'help', description: 'Help' }] })
  } } as RuntimeTransport)
  await fetchCommands()
  failOld(new Error('Old runtime disconnected'))
  expect((await old).message).toBe('Old runtime disconnected')
  await fetchCommands()
  expect(calls).toBe(1)
})

test('session loading rejects non-object success responses', async () => {
  for (const value of [null, [], 'unexpected', 42]) {
    configureRuntimeTransport({ request: async () => Response.json(value) } as RuntimeTransport)
    await expect(fetchSession('chat')).rejects.toThrow('HTTP 200')
  }
})

test('peer sessions with the same name do not replace the active transport', async () => {
  const owner = (label: string) => ({
    request: async (path: string) => {
      expect(path).toBe('/chats')
      return Response.json({ chats: [{ name: 'same', display_name: label }] })
    },
  }) as RuntimeTransport
  configureRuntimeTransport(owner('local'))
  const [office, cloud, local] = await Promise.all([fetchChats(owner('office')), fetchChats(owner('cloud')), fetchChats()])
  expect([office, cloud, local].map(list => list[0].display_name)).toEqual(['office', 'cloud', 'local'])
})
