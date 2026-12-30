/**
 * How something goes on when a finger lets go of it: it starts at the finger's
 * speed and slows down to its place. Let go slowly, it glides slowly. A plain
 * curve, as phones move those without the page's help, whatever it is doing.
 */
export function glide(distance: number, speed: number): { ms: number; ease: string } {
  const far = Math.abs(distance), toward = Math.max(0, speed)
  if (far < 1) return { ms: 0, ease: 'linear' }
  const slow = 320 + Math.min(1, far / 340) * 200
  const ms = toward ? Math.min(slow, Math.max(150, 4 * far / toward)) : slow
  // The curve leaves with this slope: 1 would be the average speed.
  const slope = Math.min(5, toward * ms / far), x = slope > 1 ? Math.min(0.3, 0.9 / slope) : 0.3
  return { ms: Math.round(ms), ease: `cubic-bezier(${x.toFixed(3)},${(x * slope).toFixed(3)},${slope > 1 ? 0.3 : 0.45},1)` }
}

const RECENT = 80 // ms: one step alone is too uneven to tell a speed

/** The speed of a finger, in px/ms, over its last moments. 0 once it rests. */
export function speedometer() {
  let steps: { at: number; time: number }[] = []
  return {
    start(at: number, time: number) { steps = [{ at, time }] },
    move(at: number, time: number) {
      steps.push({ at, time })
      while (steps.length > 2 && time - steps[1].time >= RECENT) steps.shift()
    },
    speed(now: number) {
      const first = steps[0], last = steps.at(-1)
      if (!last || now - last.time > RECENT || last.time <= first.time) return 0
      return (last.at - first.at) / (last.time - first.time)
    },
  }
}
