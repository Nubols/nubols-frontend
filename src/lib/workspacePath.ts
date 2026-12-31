import { shownFolder } from './wslFolder'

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

/** Also C:\\ and \\\\server, for a runtime on Windows. */
const isAbsolutePath = (path: string) => /^([\\/]|[a-z]:([\\/]|$))/i.test(path)

/** As its own system names it: /home/me also for a folder in WSL, C:/Users/me on Windows. */
function normalizeAbsolutePath(path: string): string {
  const parts: string[] = []
  for (const part of shownFolder(path).replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  return /^[a-z]:$/i.test(parts[0] ?? '') ? parts.join('/') : `/${parts.join('/')}`
}

export function resolveWorkspaceDirectory(path: string, workspaceRoot: string): ResolvedWorkspaceDirectory {
  const root = normalizeAbsolutePath(workspaceRoot || DEFAULT_WORKSPACE_ROOT)
  const requested = path.trim() || root
  const absolutePath = normalizeAbsolutePath(isAbsolutePath(requested) ? requested : `${root}/${requested}`)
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

/**
 * The workspace file a link in a reply points at, as a path inside the
 * workspace ("src/app.ts"), or null for a Web link. Models link files as
 * "src/app.ts", "./src/app.ts:42", "/abs/path/src/app.ts#L42" or
 * "file:///abs/path": relative paths are read from the chat's folder.
 */
export function workspaceFileLink(href: string, cwd: string | undefined, workspaceRoot: string | undefined): string | null {
  let target = href.trim()
  if (!target || target.startsWith('#') || target.startsWith('//')) return null
  // Drop a line or column suffix first, so "README.md:3" is not read as a scheme.
  target = target.replace(/(:\d+){1,2}$/, '')
  if (/^file:/i.test(target)) target = target.replace(/^file:(\/\/)?/i, '')
  else if (/^[a-z][a-z0-9+.-]+:/i.test(target)) return null
  try { target = decodeURIComponent(target) } catch { /* keep it as written */ }
  target = target.replace(/[?#].*$/, '')
  if (!target || target.endsWith('/')) return null
  const root = normalizeAbsolutePath(workspaceRoot || DEFAULT_WORKSPACE_ROOT)
  const folder = initialWorkspaceDirectory(cwd, root).absolutePath
  try {
    const file = resolveWorkspaceDirectory(isAbsolutePath(target) ? target : `${folder}/${target}`, root)
    return file.relativePath === '.' ? null : file.relativePath
  } catch {
    return null
  }
}
