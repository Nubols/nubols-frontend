import { expect, test } from 'bun:test'
import { isCommandMessage, matchingCommands, slashCommandToken } from '../src/lib/commandPalette'

const commands = [
  { name: 'compact', description: 'Compact context' },
  { name: 'context', description: 'Show context' },
  { name: 'cwd', description: 'Change directory' },
]

test('finds slash commands only at the start or after whitespace', () => {
  expect(slashCommandToken('/co', 3)).toEqual({ start: 0, end: 3, query: 'co' })
  expect(slashCommandToken('please /co', 10)).toEqual({ start: 7, end: 10, query: 'co' })
  expect(slashCommandToken('https://co', 10)).toBeNull()
})

test('matches commands by contained text like the TUI finder', () => {
  expect(matchingCommands(commands, 'co').map(command => command.name)).toEqual(['compact', 'context'])
})

test('only a whole message that starts with a known command is one', () => {
  const known = [{ name: 'usage', description: '' }, { name: 'review', description: '' }]
  for (const text of ['/usage', '/usage 350d', '  /usage costs ', '/review the diff']) expect(isCommandMessage(text, known)).toBe(true)
  for (const text of ['', '/', '/usag', '/usages', '/Usage', 'see /usage', '/usage\nplease', '/ usage', '/home/jorge']) expect(isCommandMessage(text, known)).toBe(false)
})
