import { describe, expect, test } from 'bun:test'
import { workspaceFileLink } from '../src/lib/workspacePath'

const root = '/home/nubols/workspace'

describe('workspaceFileLink', () => {
  test('reads relative links from the chat folder', () => {
    expect(workspaceFileLink('src/app.ts', `${root}/project`, root)).toBe('project/src/app.ts')
    expect(workspaceFileLink('./src/app.ts:42', `${root}/project`, root)).toBe('project/src/app.ts')
    expect(workspaceFileLink('README.md', '.', root)).toBe('README.md')
    expect(workspaceFileLink('README.md:3', '.', root)).toBe('README.md')
    expect(workspaceFileLink('main.py:3:7', '.', root)).toBe('main.py')
  })

  test('accepts absolute and file links inside the workspace', () => {
    expect(workspaceFileLink(`${root}/project/main.py#L3`, undefined, root)).toBe('project/main.py')
    expect(workspaceFileLink(`file://${root}/notes%20one.md`, undefined, root)).toBe('notes one.md')
  })

  test('leaves Web links and paths outside the workspace alone', () => {
    expect(workspaceFileLink('https://nubols.com/docs', undefined, root)).toBeNull()
    expect(workspaceFileLink('mailto:someone@example.com', undefined, root)).toBeNull()
    expect(workspaceFileLink('#section', undefined, root)).toBeNull()
    expect(workspaceFileLink('http://localhost:8080', undefined, root)).toBeNull()
    expect(workspaceFileLink('/etc/passwd', undefined, root)).toBeNull()
    expect(workspaceFileLink('../../outside.txt', root, root)).toBeNull()
  })
})
