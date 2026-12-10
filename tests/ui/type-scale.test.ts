import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cn } from '../../src/lib/utils'

// Text sizes come from the UI scale (text-ui-2xs … text-ui-xl), which steps
// up on phones by itself. A fixed size would stay desktop-small on a phone;
// a size relative to the parent (0.85em) scales with it and is fine.
const FIXED_SIZE = [
  /(?<![\w-])(?:[a-z-]+:)*text-\[\d[\d.]*(?:px|rem)\]/g,
  /fontSize:\s*['"]?\d/g,
]

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return /\.(tsx?|css)$/.test(entry.name) ? [path] : []
  })
}

test('components size text with the UI scale, not fixed sizes', () => {
  const found = sources(join(import.meta.dir, '../../src')).flatMap(path =>
    readFileSync(path, 'utf8').split('\n').flatMap((line, index) =>
      FIXED_SIZE.flatMap(pattern => [...line.matchAll(pattern)].map(match => `${path.split('/src/')[1]}:${index + 1} ${match[0]}`))))
  expect(found).toEqual([])
})

test('every scale step has a phone size', () => {
  const css = readFileSync(join(import.meta.dir, '../../src/index.css'), 'utf8')
  const steps = [...css.matchAll(/^\s*--text-ui-([\w-]+):\s*\d/gm)].map(match => match[1])
  expect(steps).toEqual(['2xs', 'xs', 'sm', 'md', 'lg', 'xl'])
  for (const step of steps) expect(css).toMatch(new RegExp(`--text-ui-${step}: var\\(--font-mobile-`))
})

test('class merging keeps a scale step beside a text color', () => {
  for (const step of ['2xs', 'xs', 'sm', 'md', 'lg', 'xl']) {
    expect(cn(`text-ui-${step} text-white/60`)).toBe(`text-ui-${step} text-white/60`)
    expect(cn('text-ui-sm', `text-ui-${step}`)).toBe(`text-ui-${step}`)
  }
})
