export const DEFAULT_WORKSPACE_ROOT = '/home/nubols/workspace'

export function projectDirectoryLabel(cwd: string, workspaceRoot?: string): string {
  if (!cwd || cwd === '.') return 'Workspace'
  const normalized = cwd.replace(/\\/g, '/').replace(/\/+$/, '')
  const root = workspaceRoot?.replace(/\\/g, '/').replace(/\/+$/, '')
  if (normalized === root) return 'Workspace'
  const label = normalized.split('/').filter(Boolean).at(-1) ?? 'Workspace'
  return label.toLowerCase() === 'workspace' ? 'Workspace' : label
}

const trimTrailingSlash = (path: string) => path.length > 1 ? path.replace(/[\\/]+$/, '') : path

/** A saved folder as shown to people: "." means the runtime's own folder. */
export function displayWorkspaceFolder(folder: string, workspaceRoot?: string): string {
  return folder === '.' && workspaceRoot ? workspaceRoot : folder
}

/** The reverse, so the preference keeps following a runtime that moves. */
export function savedWorkspaceFolder(folder: string, workspaceRoot?: string): string {
  const path = folder.trim()
  if (!path || (workspaceRoot && trimTrailingSlash(path) === trimTrailingSlash(workspaceRoot))) return '.'
  return path
}

export interface ResolvedWorkspaceDirectory {
  absolutePath: string
  relativePath: string
}

function normalizeAbsolutePath(path: string): string {
  const parts: string[] = []
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  return `/${parts.join('/')}`
}

export function resolveWorkspaceDirectory(path: string, workspaceRoot: string): ResolvedWorkspaceDirectory {
  const root = normalizeAbsolutePath(workspaceRoot || DEFAULT_WORKSPACE_ROOT)
  const requested = path.trim() || root
  const absolutePath = normalizeAbsolutePath(requested.startsWith('/') ? requested : `${root}/${requested}`)
  const prefix = root === '/' ? '/' : `${root}/`
  if (absolutePath !== root && !absolutePath.startsWith(prefix)) {
    throw new Error(`Choose a directory inside ${root}`)
  }
  return {
    absolutePath,
    relativePath: absolutePath === root ? '.' : absolutePath.slice(prefix.length),
  }
}

export function initialWorkspaceDirectory(cwd: string | undefined, workspaceRoot: string | undefined): ResolvedWorkspaceDirectory {
  const root = normalizeAbsolutePath(workspaceRoot || DEFAULT_WORKSPACE_ROOT)
  try {
    return resolveWorkspaceDirectory(cwd && cwd !== '.' ? cwd : root, root)
  } catch {
    // The file API intentionally confines browsing to the runtime workspace.
    return resolveWorkspaceDirectory(root, root)
  }
}
