import { expect, test } from 'bun:test'
import { looksLikePath, mentionedImages, renamedPath } from '../src/lib/workspaceFiles'
import { unavailableProviders } from '../src/lib/providerConfigurationContext'

test('finds the pictures a reply names, once each', () => {
  expect(mentionedImages('Saved `out/chart one.png` and [the logo](./art/logo.svg), also docs/a.jpg, docs/b.webp.\nSee out/a.PNG')).toEqual(
    ['./art/logo.svg', 'out/chart one.png', 'docs/a.jpg', 'docs/b.webp', 'out/a.PNG'])
  expect(mentionedImages('**a.png** a.png (a.png) "a.png"')).toEqual(['a.png'])
  expect(mentionedImages('file:///home/me/a.png')).toEqual(['file:///home/me/a.png'])
})

test('leaves out web pictures, shown pictures, code and other files', () => {
  expect(mentionedImages('https://x.com/a.png [b](https://x.com/b.png) ![c](c.png) notes.md image.pngx .png')).toEqual([])
  expect(mentionedImages('Run:\n```sh\nconvert in.png out.png\n```\nDone')).toEqual([])
  expect(mentionedImages('```\nstill open a.png')).toEqual([])
})

test('tells a path from an expression', () => {
  for (const path of ['src/app.ts', 'README.md', './a', '/home/me/x', 'src/app.ts:42', '.github/workflows', 'a-b_c.test.tsx']) expect([path, looksLikePath(path)]).toEqual([path, true])
  for (const other of ['npm run dev', 'a && b', 'https://x.com/a', '--flag', 'foo()', 'x', '..', '/', '@nebula/ui', '$HOME/a', 'key=a/b']) expect([other, looksLikePath(other)]).toEqual([other, false])
})

test('a rename moves the paths below it only', () => {
  expect(renamedPath('a/b/c.ts', 'a/b', 'a/d')).toBe('a/d/c.ts')
  expect(renamedPath('a/bc.ts', 'a/b', 'a/d')).toBe('a/bc.ts')
})

test('says why a provider has no models', () => {
  const reasons = unavailableProviders({ models: [{ slug: 'x', provider: 'on' } as never], providers: [
    { id: 'ollama', display_name: 'Ollama', configured: false }, { id: 'openrouter', display_name: 'OpenRouter', configured: false },
    { id: 'off', display_name: 'Lab', type: 'custom', configured: true }, { id: 'on', type: 'custom', configured: true }] })
  expect([...reasons]).toEqual([['ollama', 'Ollama is not running'], ['openrouter', 'OpenRouter is not connected'], ['off', 'Lab is not answering']])
})
