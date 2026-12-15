import { describe, expect, test } from 'bun:test'
import { changeTree } from '../src/lib/changeTree'

describe('changeTree', () => {
  test('groups files by folder and joins single-folder chains', () => {
    const paths = [
      'project-c/research/sweep/probe.py',
      'project-c/research/x/cover.py',
      'project-c/research/mapping/fixpoint.py',
      'project-c/research/lean/Core.lean',
      'project-c/research/mapping/fixpoint.py',
      'README.md',
    ]
    const tree = changeTree(paths, path => path)
    expect(tree.files.map(file => file.name)).toEqual(['README.md'])
    expect(tree.folders.map(folder => folder.name)).toEqual(['project-c/research'])
    const research = tree.folders[0]
    expect(research.path).toBe('project-c/research')
    expect(research.folders.map(folder => folder.name)).toEqual(['lean', 'mapping', 'sweep', 'x'])
    expect(research.folders[1].files.map(file => file.name)).toEqual(['fixpoint.py', 'fixpoint.py'])
  })

  test('keeps a folder with files as its own row', () => {
    const tree = changeTree(['a/one.ts', 'a/b/two.ts'], path => path)
    expect(tree.folders[0].name).toBe('a')
    expect(tree.folders[0].files.map(file => file.name)).toEqual(['one.ts'])
    expect(tree.folders[0].folders[0].path).toBe('a/b')
  })
})
