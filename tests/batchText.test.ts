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
