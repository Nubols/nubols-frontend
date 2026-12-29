import { expect, test } from 'bun:test'
import { batchText, TEXT_BATCH_MS } from '../src/lib/batchText'

const text = (content: string) => ({ type: 'text', content })

test('text is gathered; other events keep their place', async () => {
  const seen: { type: string; content?: string }[] = []
  const batch = batchText<{ type: string; content?: string }>(event => seen.push(event))
  batch.push(text('a'))
  batch.push(text('b'))
  batch.push(text('c'))
  expect(seen).toEqual([text('a')])
  batch.push({ type: 'tool_call' })
  expect(seen).toEqual([text('a'), text('bc'), { type: 'tool_call' }])
  batch.push({ type: 'thinking', content: 'x' })
  batch.push(text('d'))
  batch.push(text('e'))
  await Bun.sleep(TEXT_BATCH_MS * 2)
  expect(seen.slice(3)).toEqual([{ type: 'thinking', content: 'x' }, text('de')])
  batch.push(text('f'))
  batch.flush()
  batch.flush()
  expect(seen.slice(5)).toEqual([text('f')])
})

/** Plays [wait before, text] steps and returns each shown piece with its time. */
async function play(steps: [number, string][], options?: { replay: boolean }) {
  const shown: { at: number; text: string }[] = []
  const start = performance.now()
  const batch = batchText<{ type: string; content?: string }>(event => shown.push({ at: performance.now() - start, text: event.content! }), options)
  for (const [wait, content] of steps) { if (wait) await Bun.sleep(wait); batch.push(text(content)) }
  return { shown, batch, start }
}
const words = (count: number) => 'word '.repeat(count)

test('text that comes in bursts is let out over the pause between them', async () => {
  const { shown, batch } = await play([[0, words(40)], [400, words(40)], [400, words(40)]])
  await Bun.sleep(500)
  const all = shown.map(piece => piece.text).join('')
  expect(all).toBe(words(120))
  // The second burst comes in many small pieces, none cut inside a word.
  const second = shown.filter(piece => piece.at > 390 && piece.at < 790)
  expect(second.length).toBeGreaterThanOrEqual(5)
  expect(Math.max(...second.map(piece => piece.text.trim().split(/\s+/).length))).toBeLessThan(20)
  expect(shown.every(piece => /^\s*(word\s*)*$/.test(piece.text))).toBe(true)
  batch.flush()
  expect(shown.map(piece => piece.text).join('')).toBe(words(120))
})

test('steady text is not held back, and a huge burst or a replay shows at once', async () => {
  const steady = play(Array.from({ length: 10 }, (_, index) => [index ? 40 : 0, words(4)] as [number, string]))
  const huge = play([[0, words(2)], [200, words(1000)]])
  const replay = play([[0, words(2)], [150, words(100)]], { replay: true })
  const results = await Promise.all([steady, huge, replay])
  await Bun.sleep(TEXT_BATCH_MS * 2)
  expect(results[0].shown.map(piece => piece.text).join('')).toBe(words(40))
  expect(results[1].shown).toHaveLength(2)
  expect(results[2].shown).toHaveLength(2)
})
