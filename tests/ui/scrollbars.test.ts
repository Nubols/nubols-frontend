import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { floatingSurfaceVariants } from '../../src/components/ui/floating-variants'

// Scrollbars have two looks, both in index.css: the default and contextual
// menus' `scrollbar-menu`; a sideways strip may hide its bar (`scrollbar-none`).
// A component setting scrollbar-width or -color makes Chrome draw its own bar
// instead, so components set neither.
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return /\.tsx?$/.test(entry.name) ? [path] : []
  })
}

test('components leave scrollbar styling to the shared styles', () => {
  const found = sources(join(import.meta.dir, '../../src')).flatMap(path =>
    readFileSync(path, 'utf8').split('\n').flatMap((line, index) =>
      /scrollbar-(width|color)|::-webkit-scrollbar/.test(line) ? [`${path.split('/src/')[1]}:${index + 1}`] : []))
  expect(found).toEqual([])
})

test('floating menus and popovers use the menu scrollbar', () => {
  expect(floatingSurfaceVariants()).toContain('scrollbar-menu')
})
