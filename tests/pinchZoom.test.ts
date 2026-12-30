import { expect, test } from 'bun:test'
import { FITS, pinched, settled } from '../src/lib/pinchZoom'

const image = { width: 340, height: 200 }, screen = { width: 390, height: 844 }

test('what is between the fingers stays between them', () => {
  const from = { x: 50, y: -30 }, zoom = pinched(FITS, from, from, 2, 4)
  expect(zoom).toEqual({ scale: 2, x: -50, y: 30 })
  expect(zoom.x + from.x * zoom.scale).toBe(from.x)
  expect(pinched(FITS, from, { x: 60, y: -30 }, 2, 4).x).toBe(-40)
})

test('it has a largest and a smallest size', () => {
  expect(pinched(FITS, FITS, FITS, 100, 4).scale).toBe(4)
  expect(settled(pinched(FITS, FITS, FITS, 0.1, 4), image, screen)).toEqual(FITS)
})

test('it stops at its edges, and stays in the middle where it fits', () => {
  expect(settled({ scale: 2, x: 900, y: 900 }, image, screen)).toEqual({ scale: 2, x: 145, y: 0 })
  expect(settled({ scale: 2, x: -900, y: 0 }, image, screen).x).toBe(-145)
})
