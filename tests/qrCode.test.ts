import { expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { qrCode } from '../src/lib/qrCode'

const hash = (text: string) => createHash('sha256').update(qrCode(text).map(row => row.map(Number).join('')).join('\n')).digest('hex').slice(0, 16)
const link = (name: number) => `https://my.nubols.com/#pair=${'x'.repeat(name)}.tail1234.ts.net:7443/${'0123456789abcdef'.repeat(2)}`

// Every length from 1 to 213 was read back with OpenCV's QR reader; these keep
// the ones a pairing link can have as they were then.
test('pairing links keep the codes that were read back', () => {
  expect([5, 20, 63].map(name => hash(link(name)))).toEqual(['fe224ce300a01bc3', 'e5c9bff479d273c8', 'db96327c47cf3c80'])
})

test('a code is square, framed by its corners, and refuses what does not fit', () => {
  const rows = qrCode(link(20))
  expect(rows.every(row => row.length === rows.length)).toBe(true)
  for (const [x, y] of [[0, 0], [rows.length - 7, 0], [0, rows.length - 7]]) expect(rows[y].slice(x, x + 7).every(Boolean)).toBe(true)
  expect(() => qrCode('x'.repeat(214))).toThrow('Too long')
})
