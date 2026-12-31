import { useCallback, useSyncExternalStore } from 'react'
import { sameFolder, type KeptFolder } from '#nubols/lib/projectGroups'

// Project folders the sidebar has shown. A folder stays, empty, after its
// last session moves out or is deleted, so sessions can be moved back into
// it; forgetting it removes it. Kept in this browser only, per runtime: the
// runtime the page serves (no scope) keeps the original key.
const STORAGE_KEY = 'nubols.sidebar.folders'
const NONE: KeptFolder[] = []
const listeners = new Set<() => void>()
const cache = new Map<string, KeptFolder[]>()

const storageKey = (scope?: string) => scope ? `${STORAGE_KEY}.${scope}` : STORAGE_KEY

function read(scope?: string): KeptFolder[] {
  const key = storageKey(scope)
  const cached = cache.get(key)
  if (cached) return cached
  let folders: KeptFolder[]
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(key) ?? '[]')
    folders = Array.isArray(value)
      ? value.filter((folder): folder is KeptFolder => typeof folder?.key === 'string' && typeof folder.label === 'string' && typeof folder.path === 'string')
      : []
  } catch {
    folders = []
  }
  cache.set(key, folders)
  return folders
}

function write(next: KeptFolder[], scope?: string) {
  const key = storageKey(scope)
  cache.set(key, next)
  try { window.localStorage.setItem(key, JSON.stringify(next)) } catch { /* storage full or blocked: keep it for this visit */ }
  listeners.forEach(listener => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Adds the folders not kept yet. */
export function rememberFolders(shown: KeptFolder[], scope?: string) {
  const known = new Set(read(scope).map(folder => folder.key))
  const added = shown.filter(folder => !known.has(folder.key)).map(({ key, label, path }) => ({ key, label, path }))
  if (added.length > 0) write([...read(scope), ...added], scope)
}

/** `named` gives a kept folder the name the sidebar shows it by. */
export function forgetFolder({ key, path }: Pick<KeptFolder, 'key' | 'path'>, scope?: string, named: (folder: KeptFolder) => KeptFolder | undefined = folder => folder) {
  write(read(scope).filter(folder => {
    const shown = named(folder)
    return folder.key !== key && shown?.key !== key && !(shown && sameFolder(shown.path, path))
  }), scope)
}

export function useKeptFolders(scope?: string): KeptFolder[] {
  const snapshot = useCallback(() => read(scope), [scope])
  return useSyncExternalStore(subscribe, snapshot, () => NONE)
}
