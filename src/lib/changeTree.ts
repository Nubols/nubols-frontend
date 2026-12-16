/** A folder of changed files, as the review lists them. */
export interface ChangeFolder<T> {
  /** The folder's path; a chain of single folders is one row: "src/lib". */
  path: string
  name: string
  folders: ChangeFolder<T>[]
  files: { name: string; item: T }[]
}

/**
 * Groups changed files by folder, like the file explorer. A folder whose only
 * content is one other folder joins it into one row, so a deep tree doesn't
 * push every file far to the right. Folders come first, each list by name.
 */
export function changeTree<T>(items: T[], pathOf: (item: T) => string): ChangeFolder<T> {
  const root: ChangeFolder<T> = { path: '', name: '', folders: [], files: [] }
  for (const item of items) {
    const parts = pathOf(item).split('/').filter(Boolean)
    const name = parts.pop() ?? pathOf(item)
    let folder = root
    for (const part of parts) {
      const path = folder.path ? `${folder.path}/${part}` : part
      let next = folder.folders.find(child => child.path === path)
      if (!next) {
        next = { path, name: part, folders: [], files: [] }
        folder.folders.push(next)
      }
      folder = next
    }
    folder.files.push({ name, item })
  }
  return compact(root, true)
}

function compact<T>(folder: ChangeFolder<T>, root = false): ChangeFolder<T> {
  let current = folder
  while (!root && current.files.length === 0 && current.folders.length === 1) {
    const only = current.folders[0]
    current = { ...only, name: `${current.name}/${only.name}` }
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
  return {
    ...current,
    folders: current.folders.map(child => compact(child)).sort(byName),
    files: [...current.files].sort(byName),
  }
}
