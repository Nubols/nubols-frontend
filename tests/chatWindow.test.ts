import { expect, test } from 'bun:test'
import type { ChatMessage } from '../src/hooks/useChat'
import { dropAbove, dropBelow, fitted, pageEnd, shownRows, tailCut, type PastRows } from '../src/lib/chatWindow'

/** Prompts at even history indexes, replies at odd ones. */
const rows = (from: number, to: number): ChatMessage[] => Array.from({ length: to - from }, (_, i) => ({
  id: `m${from + i}`, role: (from + i) % 2 ? 'assistant' : 'user', blocks: [], historyStartIndex: from + i }))
const past = (from: number, to: number, joined = true): PastRows => ({ chat: 'c', rows: rows(from, to), from, to, hasOlder: from > 0, joined })
const span = (list: ChatMessage[]) => [list[0]?.historyStartIndex, list.at(-1)?.historyStartIndex]

test('the latest messages show after the rows further up only when they meet', () => {
  expect(span(shownRows(null, rows(100, 120)))).toEqual([100, 119])
  expect(span(shownRows(past(60, 100), rows(100, 120)))).toEqual([60, 119])
  expect(span(shownRows(past(0, 40, false), rows(100, 120)))).toEqual([0, 39])
})

test('rows further up fit a tail that moved, and never repeat or skip a message', () => {
  expect(fitted(past(60, 100), 'c', 100)?.joined).toBe(true)
  expect(fitted(past(60, 100), 'c', 110)?.joined).toBe(false)
  const overlapping = fitted(past(60, 100), 'c', 90)!
  expect([...span(overlapping.rows), overlapping.to, overlapping.joined]).toEqual([60, 89, 90, true])
  expect(fitted(past(60, 100), 'other', 100)).toBeNull()
  expect(fitted(past(60, 100), 'c', undefined)).toBeNull()
})

test('a page forwards ends where a turn starts, or at the latest messages', () => {
  const prompts = [0, 10, 50, 90].map(index => ({ index }))
  expect(pageEnd(0, prompts, 100)).toBe(50)
  expect(pageEnd(50, prompts, 95)).toBe(90)
  expect(pageEnd(90, prompts, 100)).toBe(100)
  expect(pageEnd(0, [], 100)).toBe(100)
})

test('rows far below go, at a turn, and what stays can be continued', () => {
  const kept = dropBelow(past(0, 100), 'm41')
  expect([...span(kept.rows), kept.to, kept.joined]).toEqual([0, 41, 42, false])
  expect(dropBelow(past(0, 50), 'm45')).toMatchObject({ to: 50, joined: false })
  // Near the latest messages everything stays.
  expect(dropBelow(past(0, 50), 'm60').joined).toBe(true)
  expect(dropBelow(past(0, 50)).joined).toBe(true)
})

test('rows far above go, at a turn, and can be loaded again', () => {
  const kept = dropAbove(past(0, 100), 'm41')
  expect([...span(kept.rows), kept.from, kept.hasOlder]).toEqual([40, 99, 40, true])
  expect(dropAbove(past(0, 100), 'm10').from).toBe(0)
})

test('the latest rows shrink too, but not a reply being written or the last page', () => {
  expect(tailCut(rows(0, 200), 'm151')).toBe(150)
  expect(tailCut(rows(0, 200), 'm199')).toBe(160)
  expect(tailCut(rows(0, 50), 'm49')).toBe(0)
  expect(tailCut(rows(0, 200).map((row, i) => i === 30 ? { ...row, streaming: true } : row), 'm151')).toBe(0)
})
