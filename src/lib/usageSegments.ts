/**
 * The stretches of a series worth drawing: days with usage, plus the empty
 * day on each side so the curve rises from and returns to zero. Runs of empty
 * days are left out, so no line lies along the baseline.
 */
export function usageSegments<T extends { value: number }>(points: T[]): T[][] {
  const segments: T[][] = []
  let current: T[] = []
  points.forEach((point, index) => {
    const used = (offset: number) => (points[index + offset]?.value ?? 0) > 0
    if (point.value > 0 || used(-1) || used(1)) {
      // Two empty days in a row end a hill even when both border one.
      if (point.value <= 0 && current.length > 0 && current.at(-1)!.value <= 0) {
        segments.push(current)
        current = []
      }
      current.push(point)
    } else if (current.length > 0) {
      segments.push(current)
      current = []
    }
  })
  if (current.length > 0) segments.push(current)
  return segments.filter(segment => segment.some(point => point.value > 0))
}
