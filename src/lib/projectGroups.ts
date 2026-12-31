import type { RuntimeHost } from '#nubols/hooks/useRuntimePlace'
import type { ChatSession } from './api'
import { folderName } from './workspacePath'
import { pathInWsl, shownFolder, windowsPath, wslFolder, wslPlace } from './wslFolder'

/** The user's saved sidebar order: session names and project keys, first to last. */
export interface SidebarOrder {
  chats: string[]
  projects: string[]
}

export interface ProjectGroup {
  key: string
  label: string
  path: string
  chats: ChatSession[]
}

/** The runtime's own folder; with ":Ubuntu", the home folder there. */
const WORKSPACE_KEY = '__workspace__'
const workspaceKey = (distro?: string) => distro ? `${WORKSPACE_KEY}:${distro}` : WORKSPACE_KEY

/**
 * Where a folder's sessions run, on a Windows computer; nothing on others.
 * Its runtime runs in one of them, and one on Windows may also use WSL.
 */
export function groupPlace(group: Pick<ProjectGroup, 'key' | 'path' | 'chats'>, { place, distributions }: RuntimeHost): string | undefined {
  if (place !== 'Windows' || !distributions.length || group.key === WORKSPACE_KEY) return place
  const distro = wslFolder(group.path)?.distro ?? (group.chats.every(chat => chat.wsl) ? group.chats[0]?.wsl : undefined)
  return distro ? wslPlace(distro) : place
}

/** A folder's full path as its own system writes it. */
export const groupPath = ({ path }: Pick<ProjectGroup, 'path'>) => /^([a-z]:|\/\/)/i.test(shownFolder(path)) ? path.replace(/\//g, '\\') : shownFolder(path)

function normalizePath(path?: string): string {
  return (path ?? '').replace(/\\/g, '/').replace(/\/+$/, '')
}

export const sameFolder = (a: string, b: string) => normalizePath(a) === normalizePath(b)

/**
 * Sessions grouped by project folder. Within a project sessions follow the
 * saved order, and ones it doesn't list (new) come first in their default
 * order; pinning doesn't move a session. Projects follow the saved order the
 * same way. Subagents stay right below their parent. A kept folder whose
 * sessions have all moved or gone stays as an empty project, so sessions can
 * be moved back into it.
 */
export function projectGroups(chats: ChatSession[], order: SidebarOrder = { chats: [], projects: [] }, kept: KeptFolder[] = []): ProjectGroup[] {
  const groups = new Map<string, ProjectGroup>()
  const chatsByName = new Map(chats.map(chat => [chat.name, chat]))
  for (const chat of chats) {
    const projectOwner = chat.kind === 'subagent' && chat.parent_chat
      ? chatsByName.get(chat.parent_chat) ?? chat
      : chat
    const cwd = normalizePath(projectOwner.cwd)
    const root = normalizePath(projectOwner.workspace_root)
    const isWorkspace = !cwd || !root || cwd === root
    // WSL has a home folder of its own.
    const key = isWorkspace ? workspaceKey(projectOwner.wsl) : cwd
    let group = groups.get(key)
    if (!group) {
      group = {
        key,
        label: folderName(cwd || root),
        path: isWorkspace ? root || cwd : cwd,
        chats: [],
      }
      groups.set(key, group)
    }
    group.chats.push(chat)
  }
  for (const folder of kept) {
    // One folder can be kept twice: as the runtime's own, and by its path.
    if (![...groups.values()].some(group => group.key === folder.key || sameFolder(group.path, folder.path)))
      groups.set(folder.key, { ...folder, label: folderName(folder.path), chats: [] })
  }
  const chatRank = ranks(order.chats)
  for (const group of groups.values()) group.chats = savedOrder(group.chats, chatRank)
  const projectRank = ranks(order.projects)
  return [...groups.values()]
    .map((group, index) => ({ group, index }))
    .sort((a, b) => byRank(projectRank, a.group.key, b.group.key) || a.index - b.index)
    .map(({ group }) => group)
}

function ranks(names: string[]): Map<string, number> {
  return new Map(names.map((name, index) => [name, index]))
}

/** Unlisted names first, then listed ones by their saved place. */
function byRank(rank: Map<string, number>, a: string, b: string): number {
  return (rank.get(a) ?? -1) - (rank.get(b) ?? -1)
}

/** A session and the subagents listed right below it. */
export function chatFamilies(chats: ChatSession[]): ChatSession[][] {
  const families: ChatSession[][] = []
  for (const chat of chats) {
    if ((chat.depth ?? 0) > 0 && families.length > 0) families.at(-1)!.push(chat)
    else families.push([chat])
  }
  return families
}

export const isPinned = (chat: ChatSession) => (chat.pinned_at_ms ?? 0) > 0

/** Families by their saved place, unsaved ones first in their default order. */
function savedOrder(chats: ChatSession[], rank: Map<string, number>): ChatSession[] {
  return chatFamilies(chats)
    .map((family, index) => ({ family, index }))
    .sort((a, b) => byRank(rank, a.family[0].name, b.family[0].name) || a.index - b.index)
    .flatMap(({ family }) => family)
}

/** A project folder the sidebar keeps while it has no sessions. */
export type KeptFolder = Pick<ProjectGroup, 'key' | 'label' | 'path'>

/**
 * A kept folder as this runtime names it, since a Windows computer can switch
 * between Windows and WSL: \\wsl.localhost\Ubuntu\home\me and /home/me are
 * one folder. Nothing for one it cannot open.
 */
export function keptFolderOn(folder: KeptFolder, { place, distributions }: RuntimeHost): KeptFolder | undefined {
  if (!place) return folder
  const distro = place === 'Windows' ? undefined : place.replace(/ \(WSL\)$/, '')
  if (folder.key.startsWith(`${WORKSPACE_KEY}:`)) return distro ? undefined : distributions.includes(folder.key.slice(WORKSPACE_KEY.length + 1)) ? folder : undefined
  const linux = /^\/(?!\/)/.test(folder.path)
  if (folder.key === WORKSPACE_KEY) return linux === Boolean(distro) ? folder : undefined
  if (!distro && linux && !distributions.length) return undefined
  const path = normalizePath(distro ? pathInWsl(folder.path, distro) : linux ? windowsPath(folder.path, distributions[0]) : folder.path)
  if (distro && !path.startsWith('/')) return undefined
  return distro && wslFolder(path) ? undefined : path === folder.key ? folder : { ...folder, key: path, path }
}

/** A project's drag id, apart from session names. */
export const projectDragId = (key: string) => `project:${key}`

/** The order the sidebar shows now, as it would be saved. */
export function currentOrder(groups: ProjectGroup[]): SidebarOrder {
  return {
    chats: groups.flatMap(group => chatFamilies(group.chats).map(family => family[0].name)),
    projects: groups.map(group => group.key),
  }
}

/** The order after moving a session into a project, before another session (or to the end). */
export function moveChat(groups: ProjectGroup[], name: string, toGroup: string, before: string | null): SidebarOrder {
  const order = currentOrder(groups)
  const source = groups.find(group => group.chats.some(chat => chat.name === name))
  const target = groups.find(group => group.key === toGroup)
  const moved = source?.chats.find(chat => chat.name === name)
  if (!source || !target || !moved) return order
  const heads = chatFamilies(target.chats).map(family => family[0]).filter(chat => chat.name !== name)
  const at = before === null ? -1 : heads.findIndex(chat => chat.name === before)
  heads.splice(at === -1 ? heads.length : at, 0, moved)
  const placed = groups.map(group => group.key === toGroup
    ? heads.map(chat => chat.name)
    : chatFamilies(group.chats).map(family => family[0].name).filter(chatName => chatName !== name))
  return { chats: placed.flat(), projects: order.projects }
}

/** The order after moving a project before another (or to the end). */
export function moveProject(groups: ProjectGroup[], key: string, before: string | null): SidebarOrder {
  const order = currentOrder(groups)
  const projects = order.projects.filter(project => project !== key)
  const at = before === null ? -1 : projects.indexOf(before)
  projects.splice(at === -1 ? projects.length : at, 0, key)
  return { chats: order.chats, projects }
}

/**
 * The groups with a session (and its subagents) moved into another project
 * before a session there (or to the end): how the sidebar looks while a
 * session is dragged over another folder.
 */
export function previewMove(groups: ProjectGroup[], name: string, toGroup: string, before: string | null): ProjectGroup[] {
  const family = groups.flatMap(group => chatFamilies(group.chats)).find(item => item[0].name === name)
  if (!family || !groups.some(group => group.key === toGroup)) return groups
  return groups.map(group => {
    const families = chatFamilies(group.chats).filter(item => item[0].name !== name)
    if (group.key !== toGroup) return families.length === chatFamilies(group.chats).length ? group : { ...group, chats: families.flat() }
    const at = before === null ? -1 : families.findIndex(item => item[0].name === before)
    families.splice(at === -1 ? families.length : at, 0, family)
    return { ...group, chats: families.flat() }
  })
}
