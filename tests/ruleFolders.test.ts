import { expect, test } from 'bun:test'
import { ruleFolders } from '../src/lib/ruleFolders'

test('offers each project once, without the runtime\'s own folder', () => {
  expect(ruleFolders(['/work/api/', '.', undefined, '/home/me', '/work/api', 'C:\\code\\app'], ['/work/web', '/work/api'], '/home/me/'))
    .toEqual(['/work/api', 'C:\\code\\app', '/work/web'])
})
