/**
 * The safe area between a menu item and its open flyout: the convex hull of
 * the last cursor position and the flyout's four corners. While the cursor
 * moves inside it the flyout stays open, so a diagonal path across other
 * items does not switch the flyout.
 */
export interface Point { x: number; y: number }
export interface Box { left: number; top: number; right: number; bottom: number }

const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)

/** Convex hull in counter-clockwise order (monotone chain). */
export function convexHull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  if (sorted.length < 3) return sorted
  const half = (list: Point[]) => {
    const hull: Point[] = []
    for (const p of list) {
      while (hull.length >= 2 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop()
      hull.push(p)
    }
    hull.pop()
    return hull
  }
  return [...half(sorted), ...half([...sorted].reverse())]
}

/** True when `point` lies inside or on the edge of a convex counter-clockwise polygon. */
export function insideConvex(point: Point, polygon: Point[]): boolean {
  if (polygon.length < 3) return false
  for (let i = 0; i < polygon.length; i++) {
    if (cross(polygon[i], polygon[(i + 1) % polygon.length], point) < 0) return false
  }
  return true
}

/** The five-point safe polygon: the cursor plus the flyout's corners. */
export function safePolygon(apex: Point, flyout: Box): Point[] {
  return convexHull([
    apex,
    { x: flyout.left, y: flyout.top },
    { x: flyout.right, y: flyout.top },
    { x: flyout.right, y: flyout.bottom },
    { x: flyout.left, y: flyout.bottom },
  ])
}
