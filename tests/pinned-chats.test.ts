import { expect, test } from 'bun:test'
import { moveChat, moveProject, projectGroups } from '../src/lib/projectGroups'
import type { ChatSession } from '../src/lib/api'

const chat = (name: string, extra: Partial<ChatSession> = {}): ChatSession =>
  ({ name, cwd: '/w/app', workspace_root: '/w', ...extra })

test('pinned chats come first in their project, most recently pinned first, with their subagents', () => {
  const [group] = projectGroups([
    chat('a'),
    chat('b', { pinned_at_ms: 10 }),
    chat('b-child', { kind: 'subagent', parent_chat: 'b', depth: 1 }),
    chat('c'),
    chat('d', { pinned_at_ms: 20 }),
  ])
  expect(group.chats.map(item => item.name)).toEqual(['d', 'b', 'b-child', 'a', 'c'])
})

test('without pins the order is unchanged', () => {
  const [group] = projectGroups([chat('a'), chat('b', { pinned_at_ms: 0 }), chat('c')])
  expect(group.chats.map(item => item.name)).toEqual(['a', 'b', 'c'])
})

const other = (name: string, extra: Partial<ChatSession> = {}) => chat(name, { cwd: '/w/docs', ...extra })

test('pinned sessions stay first; the saved order sorts each side; unsaved sessions come first', () => {
  const order = { chats: ['c', 'a', 'd', 'b'], projects: [] }
  const [group] = projectGroups([chat('a'), chat('b', { pinned_at_ms: 10 }), chat('c'), chat('d', { pinned_at_ms: 20 }), chat('new')], order)
  expect(group.chats.map(item => item.name)).toEqual(['d', 'b', 'new', 'c', 'a'])
})

test('projects follow the saved order, unsaved ones first', () => {
  const groups = projectGroups([chat('a'), other('b'), chat('w', { cwd: '/w' })], { chats: [], projects: ['/w/app', '/w/docs'] })
  expect(groups.map(group => group.key)).toEqual(['__workspace__', '/w/app', '/w/docs'])
})

test('a dragged session stays on its side of the pinned line', () => {
  const groups = projectGroups([chat('p', { pinned_at_ms: 5 }), chat('q', { pinned_at_ms: 4 }), chat('a'), chat('b')])
  // An unpinned session dropped among pinned ones goes to the top of the unpinned ones.
  expect(moveChat(groups, 'b', '/w/app', 'p').chats).toEqual(['p', 'q', 'b', 'a'])
  // A pinned one dropped among unpinned ones goes to the end of the pinned ones.
  expect(moveChat(groups, 'p', '/w/app', 'b').chats).toEqual(['q', 'p', 'a', 'b'])
  expect(moveChat(groups, 'a', '/w/app', null).chats).toEqual(['p', 'q', 'b', 'a'])
})

test('a session moves to another project, with its subagents, keeping its pin side', () => {
  const groups = projectGroups([
    chat('a'), chat('a-child', { kind: 'subagent', parent_chat: 'a', depth: 1 }), other('x', { pinned_at_ms: 3 }), other('y'),
  ])
  const order = moveChat(groups, 'a', '/w/docs', 'x')
  expect(order.chats).toEqual(['x', 'a', 'y'])
  const moved = projectGroups([
    other('a'), other('a-child', { kind: 'subagent', parent_chat: 'a', depth: 1 }), other('x', { pinned_at_ms: 3 }), other('y'),
  ], order)
  expect(moved[0].chats.map(item => item.name)).toEqual(['x', 'a', 'a-child', 'y'])
})

test('projects reorder', () => {
  const groups = projectGroups([chat('a'), other('b'), chat('w', { cwd: '/w' })])
  expect(moveProject(groups, '/w/docs', '/w/app').projects).toEqual(['/w/docs', '/w/app', '__workspace__'])
  expect(moveProject(groups, '/w/app', null).projects).toEqual(['/w/docs', '__workspace__', '/w/app'])
})
