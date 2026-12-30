import { expect, test } from 'bun:test'
import { screenCorners } from '../src/lib/screenCorners'

test('the page takes the corners of the iPhone it is on, turned or not', () => {
  const iPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)'
  expect(screenCorners(iPhone, 393, 852)).toBe(55)
  expect(screenCorners(iPhone, 852, 393)).toBe(55)
  expect(screenCorners(iPhone, 375, 667)).toBe(0)
  expect(screenCorners(iPhone, 999, 1999)).toBe(40)
  expect(screenCorners('Mozilla/5.0 (Linux; Android 16)', 393, 852)).toBe(40)
})
