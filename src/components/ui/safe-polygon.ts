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

/**
 * The safe polygon: the cursor plus the flyout's four corners (five points).
 * With nested flyouts open, their corners join in, so the path toward a
 * flyout's own flyout is safe too.
 */
export function safePolygon(apex: Point, flyouts: Box | Box[]): Point[] {
  const boxes = Array.isArray(flyouts) ? flyouts : [flyouts]
  return convexHull([apex, ...boxes.flatMap(box => [
    { x: box.left, y: box.top },
    { x: box.right, y: box.top },
    { x: box.right, y: box.bottom },
    { x: box.left, y: box.bottom },
  ])])
}

/**
 * Live view of the safe polygon, for tuning menus. Turn it on with
 * `localStorage.setItem('nubols:debug-submenu', '1')` (or open the app with
 * `?debug-submenu`) and reload; remove the key to turn it off. While the
 * polygon shows, the flyout stays open.
 */
export function debugSafePolygon(): boolean {
  try {
    if (new URLSearchParams(window.location.search).has('debug-submenu')) return true
    return window.localStorage.getItem('nubols:debug-submenu') === '1'
  } catch {
    return false
  }
}

let layer: SVGSVGElement | null = null
/** One live polygon per open flyout (nested menus each get their own). */
export function safePolygonView(): { draw: (points: Point[] | null) => void; remove: () => void } {
  if (!layer?.isConnected) {
    layer = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    layer.setAttribute('aria-hidden', 'true')
    layer.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483647'
    document.body.appendChild(layer)
  }
  const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon')
  polygon.setAttribute('fill', 'rgb(139 92 246 / 0.18)')
  polygon.setAttribute('stroke', 'rgb(139 92 246)')
  polygon.setAttribute('stroke-width', '1.5')
  layer.appendChild(polygon)
  return {
    draw: points => polygon.setAttribute('points', points ? points.map(p => `${p.x},${p.y}`).join(' ') : ''),
    remove: () => polygon.remove(),
  }
}
