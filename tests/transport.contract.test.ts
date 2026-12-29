import { describe, expect, test } from 'bun:test'
import {
  createHttpRuntimeTransport,
  createLocalRuntimeTransport,
  RuntimeSilentError,
  type RuntimeTransport,
} from '../src/runtime/transport'

type FetchImplementation = typeof globalThis.fetch

interface TransportHarness {
  name: string
  expectedBase: string
  create: (fetch: FetchImplementation) => RuntimeTransport
  assertDefaults: (init?: RequestInit) => void
}

const harnesses: TransportHarness[] = [
  {
    name: 'local transport',
    expectedBase: 'http://127.0.0.1:7777',
    create: fetch => createLocalRuntimeTransport({
      origin: 'http://127.0.0.1:7777',
      token: 'local-token',
      fetch,
    }),
    assertDefaults: init => {
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer local-token')
    },
  },
  {
    name: 'mock cloud gateway transport',
    expectedBase: '/api/workspaces/ws-contract/runtime',
    create: fetch => createHttpRuntimeTransport('/api/workspaces/ws-contract/runtime', {
      credentials: 'include',
      fetch,
    }),
    assertDefaults: init => {
      expect(init?.credentials).toBe('include')
    },
  },
]

function sseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder()
  return new Response(new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}

function timeout<T>(promise: Promise<T>, milliseconds = 500): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(
      () => reject(new Error(`test timed out after ${milliseconds}ms`)),
      milliseconds,
    )),
  ])
}

for (const harness of harnesses) {
  describe(harness.name, () => {
    test('routes ordinary requests and preserves shell defaults', async () => {
      let url = ''
      let requestInit: RequestInit | undefined
      const transport = harness.create((async (input, init) => {
        url = String(input)
        requestInit = init
        return Response.json({ models: [], default_model: 'test-model' })
      }) as FetchImplementation)

      const response = await transport.request('/models', {
        headers: { 'X-Request-Id': 'request-1' },
      })

      expect(response.ok).toBe(true)
      expect(url).toBe(`${harness.expectedBase}/models`)
      expect(new Headers(requestInit?.headers).get('x-request-id')).toBe('request-1')
      harness.assertDefaults(requestInit)
    })

    test('decodes fragmented SSE and completes once', async () => {
      const transport = harness.create((async () => sseResponse([
        'data: {"type":"text","content":"hel',
        'lo"}\n\ndata: {malformed}\n\ndata: [DONE]\n\n',
      ])) as FetchImplementation)
      const events: unknown[] = []
      let doneCount = 0

      await timeout(new Promise<void>((resolve, reject) => {
        transport.stream('/chat/contract', {
          onEvent: event => events.push(event),
          onDone: () => { doneCount += 1; resolve() },
          onError: reject,
        })
      }))

      expect(events).toEqual([{ type: 'text', content: 'hello' }])
      expect(doneCount).toBe(1)
    })

    test('reports callback errors and releases the response reader', async () => {
      const response = sseResponse(['data: {"type":"text"}\n\n'])
      const transport = harness.create((async () => response) as FetchImplementation)
      const failure = new Error('render failed')
      let completed = false
      const error = await timeout(new Promise<Error>(resolve => {
        transport.stream('/chat/callback', {
          onEvent: () => { throw failure },
          onDone: () => { completed = true },
          onError: resolve,
        })
      }))
      expect(error).toBe(failure)
      expect(completed).toBe(false)
      expect(response.body?.locked).toBe(false)
    })

    test('cancelling during an event suppresses buffered events and completion', async () => {
      const transport = harness.create((async () => sseResponse([
        'data: {"n":1}\n\ndata: {"n":2}\n\ndata: [DONE]\n\n',
      ])) as FetchImplementation)
      const events: number[] = []
      let completed = false
      let failed = false
      const subscription = transport.stream<{ n: number }>('/chat/cancel-buffer', {
        onEvent: event => { events.push(event.n); subscription.cancel() },
        onDone: () => { completed = true },
        onError: () => { failed = true },
      })
      await new Promise(resolve => setTimeout(resolve, 5))
      expect(events).toEqual([1])
      expect(completed).toBe(false)
      expect(failed).toBe(false)
    })

    test('reconnects after a closed status stream', async () => {
      let attempts = 0
      const transport = harness.create((async () => {
        attempts += 1
        return sseResponse([
          `data: {"type":"snapshot","attempt":${attempts}}\n\ndata: [DONE]\n\n`,
        ])
      }) as FetchImplementation)
      const received: number[] = []
      let subscription: ReturnType<RuntimeTransport['reconnectingStream']> | undefined

      await timeout(new Promise<void>((resolve, reject) => {
        subscription = transport.reconnectingStream<{ attempt: number }>('/runs/events', {
          retryDelayMs: 1,
          onEvent: event => {
            received.push(event.attempt)
            if (received.length === 2) {
              subscription?.cancel()
              resolve()
            }
          },
          onError: reject,
        })
      }))

      expect(received).toEqual([1, 2])
      expect(attempts).toBe(2)
    })

    test('reports HTTP failures and suppresses cancellation errors', async () => {
      const failing = harness.create((async () => new Response('unavailable', {
        status: 503,
      })) as FetchImplementation)
      const error = await timeout(new Promise<Error>(resolve => {
        failing.stream('/chat/failure', {
          onEvent: () => {},
          onError: resolve,
        })
      }))
      expect(error.message).toBe('HTTP 503')

      let cancellationError = false
      const cancellable = harness.create(((input, init) => {
        void input
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          })
        })
      }) as FetchImplementation)
      const subscription = cancellable.stream('/chat/cancel', {
        onEvent: () => {},
        onError: () => { cancellationError = true },
      })
      subscription.cancel()
      await new Promise(resolve => setTimeout(resolve, 5))
      expect(cancellationError).toBe(false)
    })

    test('handles an idle reconnect endpoint without a runtime error', async () => {
      const transport = harness.create((async () => new Response(null, {
        status: 204,
      })) as FetchImplementation)
      let done = false
      let failed = false

      const status = await timeout(new Promise<number>(resolve => {
        transport.stream('/chat/idle/stream', {
          completeStatuses: [204, 404],
          onCompleteStatus: resolve,
          onEvent: () => {},
          onDone: () => { done = true },
          onError: () => { failed = true },
        })
      }))

      expect(status).toBe(204)
      expect(done).toBe(false)
      expect(failed).toBe(false)
    })
  })
}


describe('a stream that goes silent', () => {
  const reads = (transport: RuntimeTransport, silentAfterMs: number) => {
    const errors: Error[] = []
    const events: unknown[] = []
    const subscription = transport.reconnectingStream('/runs/events', { silentAfterMs, retryDelayMs: 5, onEvent: event => events.push(event), onError: error => errors.push(error) })
    return { errors, events, subscription }
  }
  const hanging = (init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))))

  test('a machine that never answers is given up and asked again', async () => {
    let asked = 0
    const { errors, events, subscription } = reads(createHttpRuntimeTransport('/api', { fetch: (async (_: RequestInfo | URL, init?: RequestInit) => {
      asked += 1
      return asked < 3 ? hanging(init) : sseResponse(['data: {"type":"run_snapshot"}\n\n'])
    }) as FetchImplementation }), 30)
    await Bun.sleep(150)
    subscription.cancel()
    expect(errors.slice(0, 2).every(error => error instanceof RuntimeSilentError)).toBe(true)
    expect(events.length).toBeGreaterThan(0)
  })

  test('heartbeats keep it open; silence after them ends it, once per try', async () => {
    const encoder = new TextEncoder()
    let asked = 0
    const { errors, subscription } = reads(createHttpRuntimeTransport('/api', { fetch: (async () => {
      asked += 1
      let beats = 0
      return new Response(new ReadableStream({ async pull(controller) {
        if (beats++ < 6) { await Bun.sleep(20); controller.enqueue(encoder.encode(': heartbeat\n\n')) } else await new Promise(() => {})
      } }), { status: 200 })
    }) as unknown as FetchImplementation }), 60)
    await Bun.sleep(110)
    expect([asked, errors.length]).toEqual([1, 0])
    await Bun.sleep(100)
    subscription.cancel()
    expect([asked, errors.length]).toEqual([2, 1])
  })

  test('cancelling ends the wait', async () => {
    const { errors, subscription } = reads(createHttpRuntimeTransport('/api', { fetch: ((_: RequestInfo | URL, init?: RequestInit) => hanging(init)) as FetchImplementation }), 20)
    subscription.cancel()
    await Bun.sleep(40)
    expect(errors).toEqual([])
  })
})
