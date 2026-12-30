import { expect, test } from 'bun:test'
import { fromMatch, matchPieces, searchPattern } from '../src/lib/searchMatch'

test('each word is marked where it is, in any case and inside a word', () => {
  expect(matchPieces('The latest Test run', searchPattern(' test '))).toEqual(['The la', 'test', ' ', 'Test', ' run'])
  expect(matchPieces('tests and a test', searchPattern('test tests'))).toEqual(['', 'tests', ' and a ', 'test', ''])
  expect(matchPieces('a (b) c.d', searchPattern('(b) .'))).toEqual(['a ', '(b)', ' c', '.', 'd'])
  expect(matchPieces('anything', searchPattern('  '))).toEqual(['anything'])
})

test('a long text starts shortly before its first match', () => {
  const long = '…generated netlists, multiplier generators and the test bench'
  expect(fromMatch(long, searchPattern('test'), 12)).toBe('…and the test bench')
  expect(fromMatch('a test', searchPattern('test'), 12)).toBe('a test')
  expect(fromMatch(long, searchPattern('nothing'), 12)).toBe(long)
  expect(fromMatch(long, null, 12)).toBe(long)
  expect(fromMatch('文'.repeat(30) + 'test', searchPattern('test'), 5)).toBe('…文文文文文test')
})
