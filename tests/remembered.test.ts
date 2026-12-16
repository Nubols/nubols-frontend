import { expect, test } from 'bun:test'
import { persistRemembered, recall, remember } from '../src/lib/remembered'
import type { RuntimeTransport } from '../src/runtime/transport'

const runtime = () => ({ request: async () => new Response() }) as unknown as RuntimeTransport
const isText = (value: unknown): value is string => typeof value === 'string'

test('a value is remembered for its own runtime only', () => {
  const [one, other] = [runtime(), runtime()]
  remember(one, 'claude', 'connected')
  expect(recall(one, 'claude', isText)).toBe('connected')
  expect(recall(other, 'claude', isText)).toBeUndefined()
})

test('only persisted values reach storage, and damaged ones are ignored', () => {
  const items = new Map<string, string>()
  const store = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value) } }
  const before = runtime()
  persistRemembered(before, store)
  remember(before, 'claude', 'connected', true)
  remember(before, 'search', 'private titles')
  expect([...items.values()]).toEqual(['"connected"'])

  // A new page load has a new transport and the same storage.
  const after = runtime()
  persistRemembered(after, store)
  expect(recall(after, 'claude', isText)).toBe('connected')
  expect(recall(after, 'search', isText)).toBeUndefined()
  items.set('nubols.remembered.claude', '{broken')
  expect(recall(after, 'claude', isText)).toBeUndefined()
})
