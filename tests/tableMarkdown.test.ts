import { expect, test } from 'bun:test'
import { tableMarkdown } from '../src/lib/tableMarkdown'

test('a table copies as Markdown, with bars escaped and cells on one line', () => {
  expect(tableMarkdown([['', 'Proved, of 9'], ['a | b', '6\n more']])).toBe('|  | Proved, of 9 |\n| --- | --- |\n| a \\| b | 6 more |')
  expect(tableMarkdown([])).toBe('')
})
