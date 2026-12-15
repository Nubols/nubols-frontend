import { describe, expect, test } from 'bun:test'
import { usageSegments } from '../src/lib/usageSegments'

const values = (list: number[]) => list.map((value, index) => ({ value, index }))
const indexes = (list: number[]) => usageSegments(values(list)).map(segment => segment.map(point => point.index))

describe('usageSegments', () => {
  test('draws nothing for a series without usage', () => {
    expect(indexes([0, 0, 0])).toEqual([])
  })

  test('keeps the empty day on each side of a hill and drops long empty stretches', () => {
    expect(indexes([0, 0, 0, 5, 7, 0, 0, 0, 3, 0])).toEqual([[2, 3, 4, 5], [7, 8, 9]])
  })

  test('one empty day between hills dips to zero; two split them', () => {
    expect(indexes([4, 0, 4])).toEqual([[0, 1, 2]])
    expect(indexes([4, 0, 0, 4])).toEqual([[0, 1], [2, 3]])
  })
})
