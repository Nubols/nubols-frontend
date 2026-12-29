import { expect, test } from 'bun:test'
import { recall, remember, shareRemembered } from '../src/lib/remembered'
import { createDeferredRuntimeTransport, type RuntimeTransport } from '../src/runtime/transport'

const transport = () => ({ request: async () => new Response() }) as unknown as RuntimeTransport
const isText = (value: unknown): value is string => typeof value === 'string'

test('what is known of a machine is the same through both of its transports', () => {
  const waiting = transport(), real = transport(), other = transport()
  remember(waiting, 'a', 'early')
  remember(real, 'b', 'real')
  shareRemembered(waiting, real)
  expect(recall(real, 'a', isText)).toBe('early')
  expect(recall(waiting, 'b', isText)).toBe('real')
  remember(waiting, 'c', 'later')
  expect(recall(real, 'c', isText)).toBe('later')
  expect(recall(other, 'a', isText)).toBeUndefined()
  shareRemembered(waiting, real)
  expect(recall(waiting, 'a', isText)).toBe('early')
})

test('a transport that waits for its runtime shares its memory once it is there', async () => {
  const real = transport()
  remember(real, 'a', 'known')
  const waiting = createDeferredRuntimeTransport(Promise.resolve(real))
  await Bun.sleep(0)
  expect(recall(waiting, 'a', isText)).toBe('known')
})
