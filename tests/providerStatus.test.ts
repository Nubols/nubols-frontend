import { expect, test } from 'bun:test'
import { isKnownCliState, isKnownKeyState, preloadProviders } from '../src/lib/providerStatus'
import { recall, remember } from '../src/lib/remembered'
import type { RuntimeTransport } from '../src/runtime/transport'

test('provider statuses load ahead, once when only missing ones are wanted', async () => {
  const requests: string[] = []
  const transport = { request: async (route: string) => {
    requests.push(route)
    if (route === '/providers') return Response.json({ providers: [], types: [] })
    return route === '/auth/firecrawl' ? new Response(null, { status: 404 }) : Response.json({ status: 'missing', authenticated: true })
  } } as unknown as RuntimeTransport
  await preloadProviders(transport, true)
  expect(requests).toHaveLength(8)
  expect(recall(transport, '/auth/claude', isKnownCliState)).toBe('missing')
  expect(recall(transport, '/auth/openrouter', isKnownKeyState)).toEqual({ connected: true, stored: true })
  expect(recall(transport, '/auth/firecrawl', isKnownKeyState)).toBe('unsupported')
  await preloadProviders(transport, true)
  expect(requests).toHaveLength(8)
})

test('a slow preload does not replace a newer status', async () => {
  let answer: (response: Response) => void = () => {}
  const transport = { request: (route: string) => route === '/auth/claude'
    ? new Promise<Response>(resolve => { answer = resolve }) : Promise.reject(new Error('offline')) } as unknown as RuntimeTransport
  const loading = preloadProviders(transport, true)
  remember(transport, '/auth/claude', 'connected')
  answer(Response.json({ status: 'signed_out' }))
  await loading
  expect(recall(transport, '/auth/claude', isKnownCliState)).toBe('connected')
})
