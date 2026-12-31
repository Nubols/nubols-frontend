import { expect, test } from 'bun:test'
import { runtimePlace, sandboxProblem } from '../src/hooks/useRuntimePlace'

test('a Windows computer says whether commands run on Windows or in WSL', () => {
  expect(runtimePlace({ host: { os: 'windows' } })).toBe('Windows')
  expect(runtimePlace({ host: { os: 'linux', wsl: 'Ubuntu' } })).toBe('Ubuntu (WSL)')
})
test('other computers and older runtimes say nothing', () => {
  for (const capabilities of [{ host: { os: 'linux' } }, { host: { os: 'macos' } }, {}, null]) expect(runtimePlace(capabilities)).toBeUndefined()
})
test('Sandbox says why it cannot be chosen, and nothing where it can', () => {
  expect(sandboxProblem({ host: { os: 'windows', distributions: ['Ubuntu'], mode: 'folder' } })).toContain('WSL')
  expect(sandboxProblem({ host: { os: 'windows', distributions: ['Ubuntu'], mode: 'windows' } })).toBe('Not available on Windows.')
  expect(sandboxProblem({ host: { os: 'windows' } })).toBe('Not available on Windows.')
  expect(sandboxProblem({ host: { os: 'linux' }, features: { sandbox: false } })).toBe('Not available on this system.')
  for (const capabilities of [{ host: { os: 'linux' }, features: { sandbox: true } }, { host: { os: 'linux' } }, null]) expect(sandboxProblem(capabilities)).toBeUndefined()
})
