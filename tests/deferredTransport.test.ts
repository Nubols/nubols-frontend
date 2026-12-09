import { expect, test } from 'bun:test'
import { createDeferredRuntimeTransport, type RuntimeTransport } from '../src/runtime/transport'

const fake = (log: string[]): RuntimeTransport => ({
  request: async path => { log.push(`request ${path}`); return new Response('ok') },
  stream: path => { log.push(`stream ${path}`); return { cancel: () => log.push(`cancel ${path}`) } },
  reconnectingStream: path => { log.push(`reconnect ${path}`); return { cancel: () => {} } },
})

test('requests and streams wait for the runtime, then go to it', async () => {
  const log: string[] = []
  let start!: (transport: RuntimeTransport) => void
  const deferred = createDeferredRuntimeTransport(new Promise(resolve => { start = resolve }))
  const response = deferred.request('/chats')
  deferred.stream('/events', { onEvent: () => {}, onError: () => {} })
  const cancelled = deferred.stream('/gone', { onEvent: () => {}, onError: () => {} })
  cancelled.cancel()
  await Promise.resolve()
  expect(log).toEqual([])
  start(fake(log))
  expect(await (await response).text()).toBe('ok')
  expect(log).toEqual(['stream /events', 'request /chats'])
})

test('an aborted wait rejects, and a failed start fails every request', async () => {
  const controller = new AbortController()
  const deferred = createDeferredRuntimeTransport(new Promise(() => {}))
  const waiting = deferred.request('/chats', { signal: controller.signal })
  controller.abort()
  await expect(waiting).rejects.toThrow()

  const failed = createDeferredRuntimeTransport(Promise.reject(new Error('runtime did not start')))
  await expect(failed.request('/chats')).rejects.toThrow('runtime did not start')
  const errors: string[] = []
  failed.stream('/events', { onEvent: () => {}, onError: error => errors.push(error.message) })
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(errors).toEqual(['runtime did not start'])
})
