import { useSyncExternalStore } from 'react'
import type { KeptFolder } from '#nubols/lib/projectGroups'

// Project folders the sidebar has shown. A folder stays, empty, after its
// last session moves out or is deleted, so sessions can be moved back into
// it; forgetting it removes it. Kept in this browser only.
const STORAGE_KEY = 'nubols.sidebar.folders'
const NONE: KeptFolder[] = []
const listeners = new Set<() => void>()
let folders: KeptFolder[] | null = null

function read(): KeptFolder[] {
  if (folders) return folders
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]')
    folders = Array.isArray(value)
      ? value.filter((folder): folder is KeptFolder => typeof folder?.key === 'string' && typeof folder.label === 'string' && typeof folder.path === 'string')
      : []
  } catch {
    folders = []
  }
  return folders
}

function write(next: KeptFolder[]) {
  folders = next
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next)) } catch { /* storage full or blocked: keep it for this visit */ }
  listeners.forEach(listener => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Adds the folders not kept yet. */
export function rememberFolders(shown: KeptFolder[]) {
  const known = new Set(read().map(folder => folder.key))
  const added = shown.filter(folder => !known.has(folder.key)).map(({ key, label, path }) => ({ key, label, path }))
  if (added.length > 0) write([...read(), ...added])
}

export function forgetFolder(key: string) {
  write(read().filter(folder => folder.key !== key))
}

export function useKeptFolders(): KeptFolder[] {
  return useSyncExternalStore(subscribe, read, () => NONE)
}
