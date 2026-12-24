import { expect, test } from 'bun:test'
import { createElement } from 'react'
import { settledMarkdown } from '../src/lib/settledMarkdown'

test('finished text is rendered once, and the texts shown longest ago are dropped first', () => {
  const rendered: string[] = []
  const render = (markdown: string) => { rendered.push(markdown[0]); return createElement('p', null, markdown) }
  const [a, b, c] = ['a', 'b', 'c'].map(letter => letter.repeat(200_000))
  const first = settledMarkdown(a, render)
  settledMarkdown(b, render)
  expect(settledMarkdown(a, render)).toBe(first)
  settledMarkdown(c, render)
  expect(settledMarkdown(a, render)).toBe(first)
  settledMarkdown(b, render)
  expect(rendered).toEqual(['a', 'b', 'c', 'b'])
})
