import { expect, test } from 'bun:test'
import { keepUnchanged } from '../src/lib/keepUnchanged'

test('a list read again keeps the objects of what did not change', () => {
  const before = [{ name: 'a', title: 'A' }, { name: 'b', title: 'B' }]
  expect(keepUnchanged(before, structuredClone(before))).toBe(before)
  const after = keepUnchanged(before, [{ name: 'a', title: 'A' }, { name: 'b', title: 'New' }])
  expect(after).not.toBe(before)
  expect(after[0]).toBe(before[0])
  expect(after[1]).toEqual({ name: 'b', title: 'New' })
  const moved = keepUnchanged(before, [{ name: 'b', title: 'B' }, { name: 'a', title: 'A' }])
  expect(moved.map(item => item.name)).toEqual(['b', 'a'])
  expect(moved[0]).toBe(before[1])
  expect(keepUnchanged(before, [{ name: 'a', title: 'A' }])).toEqual([before[0]])
})
