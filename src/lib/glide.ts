const STIFF = 25 // per second
const SPAN = 7 // by then the spring is there

/**
 * How something goes on when a finger lets go of it: the spring of an iPhone's
 * own apps, measured on one. It leaves at the finger's speed and takes the same
 * time from anywhere. As a plain curve, less than 2% from that spring: phones
 * move those smoothly whatever the page is doing.
 */
export function glide(distance: number, speed: number): { ms: number; ease: string } {
  const far = Math.abs(distance)
  if (far < 1) return { ms: 0, ease: 'linear' }
  // The finger's speed, as a share of the most the spring takes without going past its place.
  const push = Math.min(1, Math.max(0, speed) * 1000 / (STIFF * far))
  const y = 0.17 * push * SPAN
  return { ms: SPAN / STIFF * 1000, ease: `cubic-bezier(0.17,${y.toFixed(3)},${Math.min(0.34, 0.14 + 0.25 * push).toFixed(3)},1)` }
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
