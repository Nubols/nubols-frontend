import { EMPTY_PROFILE, startFolder } from '../src/lib/localProfile'
import { configureRuntimeHostServices } from '../src/runtime/hostServices'
import { describe, expect, test } from 'bun:test'
import { DEFAULT_WORKSPACE_ROOT, displayWorkspaceFolder, savedWorkspaceFolder, initialWorkspaceDirectory, resolveWorkspaceDirectory, projectDirectoryLabel } from '../src/lib/workspacePath'

test('a folder is always shown by its own name, also the one Nubols starts in', () => {
  const cwd = '/mnt/c/Users/Jorge/NebulaWorkspace'
  expect(projectDirectoryLabel(cwd, cwd)).toBe('NebulaWorkspace')
  expect(projectDirectoryLabel(cwd + '/', cwd)).toBe('NebulaWorkspace')
  expect(projectDirectoryLabel('C:\\Users\\Jorge\\NebulaWorkspace\\', 'C:/Users/Jorge/NebulaWorkspace')).toBe('NebulaWorkspace')
  expect(projectDirectoryLabel('.', cwd)).toBe('NebulaWorkspace')
  expect(projectDirectoryLabel('/', '/')).toBe('/')
  expect(projectDirectoryLabel(cwd + '/my-project', cwd)).toBe('my-project')
  expect(projectDirectoryLabel(cwd + '/NebulaWorkspace', cwd)).toBe('NebulaWorkspace')
})

describe('workspace file paths', () => {
  test('defaults an unset chat directory to the runtime workspace root', () => {
    expect(initialWorkspaceDirectory(undefined, undefined)).toEqual({
      absolutePath: DEFAULT_WORKSPACE_ROOT,
      relativePath: '.',
    })
    expect(initialWorkspaceDirectory('.', DEFAULT_WORKSPACE_ROOT).absolutePath).toBe(DEFAULT_WORKSPACE_ROOT)
  })

  test('uses the active chat directory as a workspace-relative browser root', () => {
    expect(initialWorkspaceDirectory('/home/nubols/workspace/project/nested', DEFAULT_WORKSPACE_ROOT)).toEqual({
      absolutePath: '/home/nubols/workspace/project/nested',
      relativePath: 'project/nested',
    })
    expect(resolveWorkspaceDirectory('project/../other', DEFAULT_WORKSPACE_ROOT)).toEqual({
      absolutePath: '/home/nubols/workspace/other',
      relativePath: 'other',
    })
  })

  test('rejects paths outside the runtime workspace and falls back for an external chat cwd', () => {
    expect(() => resolveWorkspaceDirectory('/etc', DEFAULT_WORKSPACE_ROOT)).toThrow('inside /home/nubols/workspace')
    expect(initialWorkspaceDirectory('/tmp/project', DEFAULT_WORKSPACE_ROOT).relativePath).toBe('.')
  })
})


test('filesystem-root workspaces can browse children without losing the first path character', () => {
  expect(resolveWorkspaceDirectory('/etc/config', '/')).toEqual({
    absolutePath: '/etc/config', relativePath: 'etc/config',
  })
  expect(resolveWorkspaceDirectory('project/../other', '/')).toEqual({
    absolutePath: '/other', relativePath: 'other',
  })
  expect(initialWorkspaceDirectory('/home/nubols', '/')).toEqual({
    absolutePath: '/home/nubols', relativePath: 'home/nubols',
  })
  expect(resolveWorkspaceDirectory('/', '/')).toEqual({ absolutePath: '/', relativePath: '.' })
})

test('workspace confinement rejects sibling prefixes and parent traversal', () => {
  expect(() => resolveWorkspaceDirectory('/workspace-other/project', '/workspace')).toThrow('inside /workspace')
  expect(() => resolveWorkspaceDirectory('../private', '/workspace')).toThrow('inside /workspace')
  expect(resolveWorkspaceDirectory('/workspace/nested/../project', '/workspace')).toEqual({
    absolutePath: '/workspace/project', relativePath: 'project',
  })
})

test('the folder for new chats shows the real path and still saves "."', () => {
  const root = '/home/nebula/workspace'
  expect(displayWorkspaceFolder('.', root)).toBe(root)
  expect(displayWorkspaceFolder('.', undefined)).toBe('.')
  expect(displayWorkspaceFolder('site', root)).toBe('site')
  for (const same of ['', ' ', '.', root, root + '/']) expect(savedWorkspaceFolder(same, root)).toBe('.')
  expect(savedWorkspaceFolder(root + '/site', root)).toBe(root + '/site')
  expect(savedWorkspaceFolder('C:\\work\\', 'C:\\work')).toBe('.')
  expect(savedWorkspaceFolder('/', '/')).toBe('.')
})

test('new chats start in the app\'s own folder until another is chosen', () => {
  const chosen = (workspace: string) => ({ ...EMPTY_PROFILE, workspace })
  configureRuntimeHostServices({ defaultFolder: '/home/me/Nubols' })
  try {
    expect(startFolder(EMPTY_PROFILE, 'local')).toBe('/home/me/Nubols')
    expect(startFolder(chosen('/home/me/app'), 'local')).toBe('/home/me/app')
    // Another machine has its own.
    expect(startFolder(EMPTY_PROFILE, 'remote')).toBe('.')
  } finally { configureRuntimeHostServices({}) }
  expect(startFolder(EMPTY_PROFILE, 'local')).toBe('.')
})
