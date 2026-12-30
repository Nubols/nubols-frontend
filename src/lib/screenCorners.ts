/**
 * How round the corners of each iPhone's screen are, by its size in points. No
 * browser tells. Phones of one size that differ get the rounder of the two.
 */
const IPHONE_CORNERS: Record<string, number> = {
  '320x568': 0, '375x667': 0, '414x736': 0,
  '375x812': 44, '414x896': 42,
  '390x844': 47, '428x926': 53,
  '393x852': 55, '430x932': 55,
  '402x874': 62, '420x912': 62, '440x956': 62,
}
const OTHER = 40

/** The radius for the page's corners, in pixels, to match the screen's. */
export function screenCorners(agent: string, width: number, height: number): number {
  if (!/iPhone/.test(agent)) return OTHER
  return IPHONE_CORNERS[`${Math.min(width, height)}x${Math.max(width, height)}`] ?? OTHER
}
