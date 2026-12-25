const KEY = 'nubols-rule-folders'
const LIMIT = 40

const isAbsolute = (path: string) => /^(\/|[a-z]:[\\/])/i.test(path)
const trimmed = (path: string) => path.length > 1 ? path.replace(/[\\/]+$/, '') : path

/** Projects picked for a rule before, so theirs stay listed without a chat there. */
export function savedRuleFolders(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
  } catch { return [] }
}

export function rememberRuleFolder(folder: string): void {
  try { localStorage.setItem(KEY, JSON.stringify([folder, ...savedRuleFolders().filter(item => item !== folder)].slice(0, LIMIT))) } catch { /* Only a convenience. */ }
}

/** The projects of the chats, then the ones picked before; not the runtime's own folder. */
export function ruleFolders(chatFolders: Array<string | undefined>, saved: string[], runtimeFolder?: string): string[] {
  const own = runtimeFolder && trimmed(runtimeFolder)
  const folders = [...chatFolders, ...saved].flatMap(folder => folder && isAbsolute(folder) ? [trimmed(folder)] : [])
  return [...new Set(folders)].filter(folder => folder !== own).slice(0, LIMIT)
}
