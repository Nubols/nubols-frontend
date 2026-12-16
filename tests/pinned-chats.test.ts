import { expect, test } from 'bun:test'
import { moveChat, moveProject, previewMove, projectGroups } from '../src/lib/projectGroups'
import type { ChatSession } from '../src/lib/api'

const chat = (name: string, extra: Partial<ChatSession> = {}): ChatSession =>
  ({ name, cwd: '/w/app', workspace_root: '/w', ...extra })

test('pinning does not move a session; subagents stay below their parent', () => {
  const [group] = projectGroups([
    chat('a'),
    chat('b', { pinned_at_ms: 10 }),
    chat('b-child', { kind: 'subagent', parent_chat: 'b', depth: 1 }),
    chat('c'),
    chat('d', { pinned_at_ms: 20 }),
  ])
  expect(group.chats.map(item => item.name)).toEqual(['a', 'b', 'b-child', 'c', 'd'])
})

test('without pins the order is unchanged', () => {
  const [group] = projectGroups([chat('a'), chat('b', { pinned_at_ms: 0 }), chat('c')])
  expect(group.chats.map(item => item.name)).toEqual(['a', 'b', 'c'])
})

const other = (name: string, extra: Partial<ChatSession> = {}) => chat(name, { cwd: '/w/docs', ...extra })

test('the saved order sorts sessions, pinned or not; unsaved sessions come first', () => {
  const order = { chats: ['c', 'a', 'd', 'b'], projects: [] }
  const [group] = projectGroups([chat('a'), chat('b', { pinned_at_ms: 10 }), chat('c'), chat('d', { pinned_at_ms: 20 }), chat('new')], order)
  expect(group.chats.map(item => item.name)).toEqual(['new', 'c', 'a', 'd', 'b'])
})

test('projects follow the saved order, unsaved ones first', () => {
  const groups = projectGroups([chat('a'), other('b'), chat('w', { cwd: '/w' })], { chats: [], projects: ['/w/app', '/w/docs'] })
  expect(groups.map(group => group.key)).toEqual(['__workspace__', '/w/app', '/w/docs'])
})

test('a dragged session goes where it is dropped, pinned or not', () => {
  const groups = projectGroups([chat('p', { pinned_at_ms: 5 }), chat('q', { pinned_at_ms: 4 }), chat('a'), chat('b')])
  expect(moveChat(groups, 'b', '/w/app', 'p').chats).toEqual(['b', 'p', 'q', 'a'])
  expect(moveChat(groups, 'p', '/w/app', 'b').chats).toEqual(['q', 'a', 'p', 'b'])
  expect(moveChat(groups, 'p', '/w/app', null).chats).toEqual(['q', 'a', 'b', 'p'])
})

test('a session moves to another project, with its subagents', () => {
  const groups = projectGroups([
    chat('a'), chat('a-child', { kind: 'subagent', parent_chat: 'a', depth: 1 }), other('x', { pinned_at_ms: 3 }), other('y'),
  ])
  const order = moveChat(groups, 'a', '/w/docs', 'x')
  expect(order.chats).toEqual(['a', 'x', 'y'])
  const moved = projectGroups([
    other('a'), other('a-child', { kind: 'subagent', parent_chat: 'a', depth: 1 }), other('x', { pinned_at_ms: 3 }), other('y'),
  ], order)
  expect(moved[0].chats.map(item => item.name)).toEqual(['a', 'a-child', 'x', 'y'])
})

test('projects reorder', () => {
  const groups = projectGroups([chat('a'), other('b'), chat('w', { cwd: '/w' })])
  expect(moveProject(groups, '/w/docs', '/w/app').projects).toEqual(['/w/docs', '/w/app', '__workspace__'])
  expect(moveProject(groups, '/w/app', null).projects).toEqual(['/w/docs', '__workspace__', '/w/app'])
})

test('a kept folder stays as an empty project, and is not doubled while it has sessions', () => {
  const kept = [{ key: '/w/docs', label: 'docs', path: '/w/docs' }, { key: '/w/app', label: 'app', path: '/w/app' }]
  const groups = projectGroups([chat('a')], { chats: [], projects: ['/w/docs', '/w/app'] }, kept)
  expect(groups.map(group => [group.key, group.chats.length])).toEqual([['/w/docs', 0], ['/w/app', 1]])
  // A session can be moved back into the empty folder.
  expect(moveChat(groups, 'a', '/w/docs', null).chats).toEqual(['a'])
})

test('while dragged over another folder, a session shows there with its subagents', () => {
  const groups = projectGroups([
    chat('a'), chat('a-child', { kind: 'subagent', parent_chat: 'a', depth: 1 }), chat('b'), other('x'), other('y'),
  ])
  const shown = previewMove(groups, 'a', '/w/docs', 'y')
  expect(shown.map(group => [group.key, group.chats.map(item => item.name)])).toEqual([
    ['/w/app', ['b']],
    ['/w/docs', ['x', 'a', 'a-child', 'y']],
  ])
  expect(previewMove(groups, 'a', '/w/docs', null)[1].chats.map(item => item.name)).toEqual(['x', 'y', 'a', 'a-child'])
})
