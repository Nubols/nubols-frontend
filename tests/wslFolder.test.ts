import { expect, test } from 'bun:test'
import { configureRuntimeTransport, fetchWorkspaceFiles, setRuntimeSide } from '../src/lib/api'
import { groupPath, groupPlace, keptFolderOn, projectGroups } from '../src/lib/projectGroups'
import type { RuntimeMode } from '../src/hooks/useRuntimePlace'
import type { ChatSession } from '../src/lib/api'
import type { RuntimeTransport } from '../src/runtime/transport'
import { pathInWsl, shownFolder, typedFolder, windowsPath, wslFolder } from '../src/lib/wslFolder'
import { resolveWorkspaceDirectory, workspaceFileLink } from '../src/lib/workspacePath'

test('WSL folders are told from Windows ones, in every way Windows writes them', () => {
  for (const path of ['\\\\wsl.localhost\\Ubuntu\\home\\me', '\\\\wsl$\\Ubuntu\\home\\me\\', '//wsl.localhost/Ubuntu/home/me'])
    expect(wslFolder(path)).toEqual({ distro: 'Ubuntu', path: '/home/me' })
  expect(wslFolder('\\\\wsl.localhost\\Ubuntu')).toEqual({ distro: 'Ubuntu', path: '/' })
  for (const path of ['C:\\Users\\me', '\\\\server\\share', '/home/me', '.', undefined]) expect(wslFolder(path)).toBeUndefined()
})
test('they are shown and typed as Linux paths', () => {
  expect(shownFolder('\\\\wsl.localhost\\Ubuntu\\home\\me')).toBe('/home/me')
  expect(shownFolder('C:\\Users\\me')).toBe('C:\\Users\\me')
  expect(typedFolder(' /home/me ', 'Ubuntu')).toBe('\\\\wsl.localhost\\Ubuntu\\home\\me')
  expect(typedFolder('/mnt/c/Users/me', 'Ubuntu')).toBe('C:\\Users\\me')
  expect(typedFolder('C:\\Users', 'Ubuntu')).toBe('C:\\Users')
  expect(typedFolder('/home/me', undefined)).toBe('/home/me')
})
test('a file chosen on Windows is named as WSL opens it', () => {
  expect(pathInWsl('C:\\Users\\me\\a b.png', 'Ubuntu')).toBe('/mnt/c/Users/me/a b.png')
  expect(pathInWsl('\\\\wsl.localhost\\Ubuntu\\home\\me\\a.txt', 'ubuntu')).toBe('/home/me/a.txt')
  expect(windowsPath('/home/me', 'Ubuntu')).toBe('\\\\wsl.localhost\\Ubuntu\\home\\me')
})
test('file links work in Windows folders and in WSL ones', () => {
  const root = 'C:\\Users\\me'
  expect(resolveWorkspaceDirectory('C:\\Users\\me\\app', root).relativePath).toBe('app')
  expect(workspaceFileLink('src/a.ts:4', 'C:\\Users\\me\\app', root)).toBe('app/src/a.ts')
  expect(workspaceFileLink('C:\\Users\\me\\app\\a.ts:12', 'C:\\Users\\me\\app', root)).toBe('app/a.ts')
  expect(workspaceFileLink('https://example.com/a', root, root)).toBeNull()
  expect(resolveWorkspaceDirectory('C:\\Users\\me\\app', root).absolutePath).toBe('C:/Users/me/app')
  const wsl = '\\\\wsl.localhost\\Ubuntu\\home\\me'
  expect(workspaceFileLink('/home/me/app/a.ts', `${wsl}\\app`, wsl)).toBe('app/a.ts')
  expect(workspaceFileLink('a.ts', `${wsl}\\app`, wsl)).toBe('app/a.ts')
  expect(resolveWorkspaceDirectory(`${wsl}\\app`, wsl)).toEqual({ absolutePath: '/home/me/app', relativePath: 'app' })
  expect(resolveWorkspaceDirectory('/home/me/app', wsl).relativePath).toBe('app')
  expect(workspaceFileLink('/etc/passwd', `${wsl}\\app`, wsl)).toBeNull()
})

test('files of a session in WSL are asked for there, also after the app draws again', async () => {
  const asked: string[] = []
  const runtime = () => ({ request: async (path: string) => { asked.push(path); return Response.json({ entries: [] }) } }) as unknown as RuntimeTransport
  const one = runtime()
  configureRuntimeTransport(one)
  setRuntimeSide('Ubuntu')
  configureRuntimeTransport(one)
  await fetchWorkspaceFiles('app')
  configureRuntimeTransport(runtime())
  await fetchWorkspaceFiles('app')
  expect(asked).toEqual(['/workspace/files?path=app&wsl=Ubuntu', '/workspace/files?path=app'])
})

test('each folder on a Windows computer says where its sessions run', () => {
  const at = (path: string, mode?: RuntimeMode, distributions = ['Ubuntu', 'Debian']) => groupPlace({ path }, { place: 'Windows', distributions, mode })
  const there = '\\\\wsl.localhost\\Debian\\home\\me'
  expect([at('C:\\work'), at(there), at('C:\\work', 'folder')]).toEqual(['Windows', 'Debian (WSL)', 'Windows'])
  expect([at('C:\\work', 'windows'), at(there, 'windows')]).toEqual(['Windows', 'Windows'])
  expect([at('C:\\work', 'wsl'), at(there, 'wsl')]).toEqual(['Ubuntu (WSL)', 'Debian (WSL)'])
  expect(at(there, 'folder', [])).toBe('Windows')
  expect(groupPlace({ path: '/mnt/c/work' }, { place: 'Ubuntu (WSL)', distributions: [] })).toBe('Ubuntu (WSL)')
  expect(groupPlace({ path: '/home/me' }, { distributions: [] })).toBeUndefined()
})

test('the setting never changes which folders there are, or their names', () => {
  const root = 'C:\\Users\\me', home = '\\\\wsl.localhost\\Ubuntu\\home\\me'
  const groups = (wsl?: string) => projectGroups([
    { name: 'a', cwd: root, workspace_root: root, wsl }, { name: 'b', cwd: home, workspace_root: root, wsl: wsl ?? 'Ubuntu' },
  ] as ChatSession[]).map(({ key, label, path }) => ({ key, label, path }))
  expect(groups('Ubuntu')).toEqual(groups())
  expect(groups().map(group => groupPath(group))).toEqual(['C:\\Users\\me', '/home/me'])
})

test('a folder kept from the other mode is the same folder', () => {
  const windows = { place: 'Windows', distributions: ['Ubuntu'] }, wsl = { place: 'Ubuntu (WSL)', distributions: [] }
  const kept = (path: string) => ({ key: path, label: 'app', path })
  const there = '//wsl.localhost/Ubuntu/home/me/app'
  expect(keptFolderOn(kept('/home/me/app'), windows)).toEqual(kept(there))
  expect(keptFolderOn(kept(there), windows)).toEqual(kept(there))
  expect(keptFolderOn(kept(there), wsl)).toEqual(kept('/home/me/app'))
  expect(keptFolderOn(kept('C:/work'), wsl)).toEqual(kept('/mnt/c/work'))
  expect(keptFolderOn(kept('/mnt/c/work'), windows)).toEqual(kept('C:/work'))
  expect(keptFolderOn(kept('/home/me/app'), { place: 'Windows', distributions: [] })).toBeUndefined()
  expect(keptFolderOn(kept('//wsl.localhost/Debian/home/me'), wsl)).toBeUndefined()
  expect(keptFolderOn(kept('/home/me/app'), { distributions: [] })).toEqual(kept('/home/me/app'))
  expect(groupPlace(kept(there), windows)).toBe('Ubuntu (WSL)')
})

test('a folder has one name and one place in the list, wherever sessions run', () => {
  const home = '//wsl.localhost/Ubuntu/home/me', wsl = { place: 'Ubuntu (WSL)', distributions: [] }
  // Kept while matching the folder, then shown by the runtime inside WSL, and one kept under the old name.
  const kept = [{ key: home, label: 'me', path: home }, { key: '__workspace__', label: 'Workspace', path: '/home/me' }]
  const shown = kept.flatMap(folder => keptFolderOn(folder, wsl) ?? [])
  const groups = projectGroups([{ name: 'a', cwd: '/home/me', workspace_root: '/home/me' }] as ChatSession[], undefined, shown)
  expect(groups.map(group => [group.label, group.chats.length])).toEqual([['me', 1]])
  expect(projectGroups([], undefined, shown).map(group => group.label)).toEqual(['me'])
})
