import { expect, test } from 'bun:test'
import { configureRuntimeTransport, fetchWorkspaceFiles, setRuntimeSide } from '../src/lib/api'
import { groupPlace } from '../src/lib/projectGroups'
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
  const chat = (wsl?: string) => ({ name: 'a', wsl }) as ChatSession
  const windows = { place: 'Windows', distributions: ['Ubuntu'] }
  expect(groupPlace({ path: 'C:\\work', chats: [chat()] }, windows)).toBe('Windows')
  expect(groupPlace({ path: 'C:\\work', chats: [chat('Ubuntu')] }, windows)).toBe('WSL')
  expect(groupPlace({ path: '\\\\wsl.localhost\\Ubuntu\\home\\me', chats: [] }, windows)).toBe('WSL')
  expect(groupPlace({ path: '\\\\wsl.localhost\\Ubuntu\\home\\me', chats: [chat()] }, { place: 'Windows', distributions: [] })).toBe('Windows')
  expect(groupPlace({ path: '/mnt/c/work', chats: [chat()] }, { place: 'Ubuntu (WSL)', distributions: [] })).toBe('WSL')
  expect(groupPlace({ path: '/home/me', chats: [chat()] }, { distributions: [] })).toBeUndefined()
})
