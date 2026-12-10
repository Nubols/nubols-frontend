import { expect, test } from 'bun:test'
import type { ContentBlock, ToolCallBlock } from '../src/hooks/useChat'
import { groupToolBlocks, splitLiveGroup, toolGroupSummary } from '../src/lib/toolGroups'

// `null` is a call still running (no result yet).
const tool = (name: string, path: string, result: Record<string, unknown> | null = { ok: true }): ContentBlock =>
  ({ type: 'tool_call', name, args: { path, pattern: path }, result: result ?? undefined })
const text = (content: string): ContentBlock => ({ type: 'text', content })
const shape = (blocks: ContentBlock[]) => groupToolBlocks(blocks).map(item =>
  item.type === 'group' ? `${item.kind}×${item.blocks.length}${item.live ? ' live' : ''}` : item.block.type === 'tool_call' ? item.block.name : item.block.type)

test('consecutive reads and searches fold together; edits fold separately', () => {
  const blocks = [tool('read_file', 'a.cc'), tool('search_files', 'x'), tool('read_file', 'b.cc'),
    tool('edit_file', 'a.cc'), tool('edit_file', 'a.cc'), tool('bash', 'make'), text('Done.')]
  expect(shape(blocks)).toEqual(['explore×3', 'edit×2', 'bash', 'text'])
})

test('commands fold into one group; thinking between them and failures stay inside', () => {
  const thinking = (content: string): ContentBlock => ({ type: 'thinking', content })
  const blocks = [tool('bash', 'a'), thinking('Checking the build'), tool('bash', 'b', { exit_code: 1 }),
    text('  '), tool('terminal', 't'), text('Done.')]
  const items = groupToolBlocks(blocks)
  expect(shape(blocks)).toEqual(['command×3', 'text'])
  const group = items[0]
  if (group.type !== 'group') throw new Error('expected a group')
  expect(group.entries.map(block => block.type)).toEqual(['tool_call', 'thinking', 'tool_call', 'text', 'tool_call'])
  expect(toolGroupSummary('command', group.blocks)).toBe('Ran 2 commands, used a terminal 1 time · 1 failed')
  // Thinking after the last call is not swallowed.
  expect(shape([tool('bash', 'a'), tool('bash', 'b'), thinking('Next'), text('Done.')])).toEqual(['command×2', 'thinking', 'text'])
})

test('a live run is a summary of the earlier calls and one row for the current call', () => {
  const reads = [tool('read_file', 'a'), tool('read_file', 'b'), tool('read_file', 'c')]
  expect(shape(reads)).toEqual(['explore×3 live'])
  expect(shape([...reads, text('Summary')])).toEqual(['explore×3', 'text'])
  // Even a single running call is a live group, so its row keeps its place.
  expect(shape([tool('read_file', 'a', null)])).toEqual(['explore×1 live'])
  // An earlier reply was followed by more of the conversation: it folds fully.
  expect(groupToolBlocks(reads, false).map(item => item.type === 'group' && !item.live)).toEqual([true])
})

test('calls on the current target fold into the current row', () => {
  const live = (blocks: ContentBlock[]) => {
    const split = splitLiveGroup(blocks as ToolCallBlock[])
    return [split.earlier.map(block => (block as ToolCallBlock).args.path).join(','), split.current.args.path]
  }
  expect(live([tool('read_file', 'A'), tool('read_file', 'A', null)])).toEqual(['', 'A'])
  expect(live([tool('read_file', 'A'), tool('read_file', 'A'), tool('read_file', 'B', null)])).toEqual(['A,A', 'B'])
  expect(toolGroupSummary('explore', [tool('read_file', 'A'), tool('read_file', 'A'), tool('read_file', 'B')] as never)).toBe('Read 2 files')
})

test('failed calls, and running calls that are not the current action, keep their own rows', () => {
  expect(shape([tool('read_file', 'a'), tool('read_file', 'b', { error: 'missing' }), tool('read_file', 'c'), text('x')]))
    .toEqual(['read_file', 'read_file', 'read_file', 'text'])
  expect(shape([tool('read_file', 'a'), tool('read_file', 'b', null), tool('bash', 'make')]))
    .toEqual(['read_file', 'read_file', 'command×1 live'])
})

test('summaries count files, searches and edits', () => {
  const explore = [tool('read_file', 'src/a.cc'), tool('read_file', 'src/a.cc'), tool('read_file', 'src/b.cc'), tool('search_files', 'x')]
  expect(toolGroupSummary('explore', explore as never)).toBe('Read 2 files, searched 1 pattern')
  const edits = ['src/a.cc', 'src/a.cc', 'src/b.cc', 'src/c.cc'].map(path => tool('edit_file', path))
  expect(toolGroupSummary('edit', edits as never)).toBe('Edited a.cc, b.cc · 1 more')
})

test('while the reply streams, thinking after the last finished call joins its run', () => {
  const thinking = (content: string): ContentBlock => ({ type: 'thinking', content })
  const live = (blocks: ContentBlock[]) => groupToolBlocks(blocks, true, true)
  // Two commands, then thinking: one group whose current line is the thinking.
  const items = live([tool('bash', 'a'), tool('bash', 'b'), thinking('')])
  expect(items.length).toBe(1)
  const group = items[0]
  if (group.type !== 'group') throw new Error('expected a group')
  expect(group.live && group.blocks.length === 2 && group.thinking?.type === 'thinking').toBe(true)
  // The next call takes the thinking's place: the run's thinking now sits between calls.
  const next = live([tool('bash', 'a'), tool('bash', 'b'), thinking(''), tool('bash', 'c', null)])
  expect(next.length).toBe(1)
  expect(next[0].type === 'group' && next[0].blocks.length === 3 && next[0].thinking === undefined).toBe(true)
  // A running call keeps its line; thinking after it is left alone.
  expect(live([tool('bash', 'a'), tool('bash', 'b', null), thinking('')]).map(item => item.type)).toEqual(['group', 'block'])
  // Not streaming, or text after the thinking: the thinking keeps its own row.
  expect(groupToolBlocks([tool('bash', 'a'), thinking('')], true, false).map(item => item.type)).toEqual(['group', 'block'])
  expect(live([tool('bash', 'a'), thinking('Next'), text('Done.')]).map(item => item.type)).toEqual(['block', 'block', 'block'])
})

test('every search counts, even a repeated pattern', () => {
  const search = (pattern: string, path = '.') => ({ type: 'tool_call', id: pattern + path + Math.random(), name: 'search_files', args: { pattern, path } })
  const blocks = [search('^## |^###'), search('^## |^###', 'docs'), search('^##')]
  expect(toolGroupSummary('explore', blocks as never)).toBe('Searched 3 patterns')
})
