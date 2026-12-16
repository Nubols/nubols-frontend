import { describe, expect, test } from 'bun:test'
import { convexHull, insideConvex, safePolygon } from '../../src/components/ui/safe-polygon'

const flyout = { left: 200, top: 100, right: 372, bottom: 298 }

describe('safe polygon', () => {
  test('is the cursor plus all four flyout corners', () => {
    expect(safePolygon({ x: 100, y: 160 }, flyout)).toHaveLength(5)
  })

  test('covers the diagonal path from the item to the flyout', () => {
    const polygon = safePolygon({ x: 100, y: 160 }, flyout)
    expect(insideConvex({ x: 150, y: 200 }, polygon)).toBe(true)
    expect(insideConvex({ x: 190, y: 120 }, polygon)).toBe(true)
    expect(insideConvex({ x: 280, y: 200 }, polygon)).toBe(true)
  })

  test('excludes moves away from the flyout', () => {
    const polygon = safePolygon({ x: 100, y: 160 }, flyout)
    expect(insideConvex({ x: 90, y: 160 }, polygon)).toBe(false)
    expect(insideConvex({ x: 120, y: 90 }, polygon)).toBe(false)
    expect(insideConvex({ x: 120, y: 300 }, polygon)).toBe(false)
  })

  test('works for flyouts that open to the left', () => {
    const polygon = safePolygon({ x: 500, y: 160 }, flyout)
    expect(insideConvex({ x: 430, y: 170 }, polygon)).toBe(true)
    expect(insideConvex({ x: 510, y: 160 }, polygon)).toBe(false)
  })

  test('covers the path to a nested flyout below the first one', () => {
    const submenu = { left: 233, top: 128, right: 425, bottom: 203 }
    const panel = { left: 428, top: 8, right: 694, bottom: 288 }
    const apex = { x: 330, y: 150 }
    // Below the submenu, on the way to the panel's lower half.
    expect(insideConvex({ x: 400, y: 230 }, safePolygon(apex, submenu))).toBe(false)
    expect(insideConvex({ x: 400, y: 230 }, safePolygon(apex, [submenu, panel]))).toBe(true)
  })

  test('drops interior points from the hull', () => {
    expect(convexHull([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }, { x: 2, y: 2 }])).toHaveLength(4)
  })
})
