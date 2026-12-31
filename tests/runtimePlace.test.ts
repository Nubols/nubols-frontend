import { expect, test } from 'bun:test'
import { runtimePlace } from '../src/hooks/useRuntimePlace'

test('a Windows computer says whether commands run on Windows or in WSL', () => {
  expect(runtimePlace({ host: { os: 'windows' } })).toBe('Windows')
  expect(runtimePlace({ host: { os: 'linux', wsl: 'Ubuntu' } })).toBe('Ubuntu (WSL)')
})
test('other computers and older runtimes say nothing', () => {
  for (const capabilities of [{ host: { os: 'linux' } }, { host: { os: 'macos' } }, {}, null]) expect(runtimePlace(capabilities)).toBeUndefined()
})
