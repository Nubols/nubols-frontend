/** A folder inside WSL, as "\\wsl.localhost\Ubuntu\home\me" names it to Windows. */
export function wslFolder(path: string | undefined): { distro: string; path: string } | undefined {
  const match = path?.replace(/\\/g, '/').match(/^\/\/wsl(?:\.localhost|\$)\/([^/]+)(\/.*)?$/i)
  return match ? { distro: match[1], path: match[2]?.replace(/(.)\/+$/, '$1') || '/' } : undefined
}

/** The reverse: a Linux path of `distro` as Windows opens it. */
export function windowsPath(path: string, distro: string): string {
  const drive = path.match(/^\/mnt\/([a-z])(\/.*)?$/i)
  return drive ? `${drive[1].toUpperCase()}:${(drive[2] ?? '/').replace(/\//g, '\\')}` : `\\\\wsl.localhost\\${distro}${path.replace(/\//g, '\\')}`
}

/** A Windows path as programs in `distro` open it; other distributions' files stay as they are. */
export function pathInWsl(path: string, distro: string): string {
  const folder = wslFolder(path)
  if (folder) return folder.distro.toLowerCase() === distro.toLowerCase() ? folder.path : path
  const drive = path.match(/^([a-z]):[\\/]?(.*)$/i)
  return drive ? `/mnt/${drive[1].toLowerCase()}/${drive[2].replace(/\\/g, '/')}` : path
}

/** The distribution a session in this folder runs in; nothing when it runs on Windows itself. */
export function runsIn(folder: string | undefined, { distributions, mode }: { distributions: string[]; mode?: string }): string | undefined {
  if (!distributions.length || mode === 'windows') return undefined
  return wslFolder(folder)?.distro ?? (mode === 'wsl' ? distributions[0] : undefined)
}

export const wslPlace = (distro: string) => `${distro} (WSL)`

/** A folder as people write it: a Linux path when it is in WSL. */
export const shownFolder = (path: string) => wslFolder(path)?.path ?? path

/** What was typed, as the runtime on Windows takes it: a Linux path is `distro`'s. */
export function typedFolder(text: string, distro: string | undefined): string {
  const path = text.trim()
  return distro && /^\/(?!\/)/.test(path) ? windowsPath(path, distro) : path
}
