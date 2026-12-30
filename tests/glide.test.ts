import { expect, test } from 'bun:test'
import { glide, speedometer } from '../src/lib/glide'

/** The speed a curve starts with, in px/ms. */
const startSpeed = (distance: number, speed: number) => {
  const { ms, ease } = glide(distance, speed), [x, y] = ease.match(/[\d.]+/g)!.map(Number)
  return y / x * distance / ms
}

test('it goes on at the speed of the finger', () => {
  for (const speed of [0.3, 0.8, 1.5, 3]) expect(startSpeed(250, speed)).toBeCloseTo(speed, 1)
})

test('let go slowly it glides slowly, and a flick is quicker', () => {
  expect(startSpeed(250, 0)).toBe(0)
  expect(glide(250, 0).ms).toBeGreaterThan(350)
  expect(glide(250, 4).ms).toBeLessThan(glide(250, 1).ms + 1)
  expect(glide(0, 2).ms).toBe(0)
  // Moving away from where it goes: it does not start backwards.
  expect(startSpeed(250, -2)).toBe(0)
})

test('the speed is that of the last moments, and none once it rests', () => {
  const finger = speedometer(); finger.start(0, 0)
  for (let time = 10; time <= 200; time += 10) finger.move(time < 100 ? 0 : (time - 100) * 2, time)
  expect(finger.speed(205)).toBeCloseTo(2, 1)
  expect(finger.speed(400)).toBe(0)
})
