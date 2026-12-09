import type { ChatSession } from './api'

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

function normalizePath(path?: string): string {
  return (path ?? '').replace(/\\/g, '/').replace(/\/+$/, '')
}

/**
 * Sessions grouped by project folder. Pinned sessions come first in their
 * project, then the rest; within each, sessions follow the saved order, and
 * ones it doesn't list (new or newly pinned) come first in their default
 * order. Projects follow the saved order the same way. Subagents stay right
 * below their parent.
 */
export function projectGroups(chats: ChatSession[], order: SidebarOrder = { chats: [], projects: [] }): ProjectGroup[] {
  const groups = new Map<string, ProjectGroup>()
  const chatsByName = new Map(chats.map(chat => [chat.name, chat]))
  for (const chat of chats) {
    const projectOwner = chat.kind === 'subagent' && chat.parent_chat
      ? chatsByName.get(chat.parent_chat) ?? chat
      : chat
    const cwd = normalizePath(projectOwner.cwd)
    const root = normalizePath(projectOwner.workspace_root)
    const isWorkspace = !cwd || !root || cwd === root
    const key = isWorkspace ? '__workspace__' : cwd
    let group = groups.get(key)
    if (!group) {
      group = {
        key,
        label: isWorkspace
          ? 'Workspace'
          : (cwd.split('/').filter(Boolean).at(-1) ?? 'Workspace'),
        path: isWorkspace ? (root || 'Workspace') : cwd,
        chats: [],
      }
      groups.set(key, group)
    }
    group.chats.push(chat)
  }
  const chatRank = ranks(order.chats)
  for (const group of groups.values()) group.chats = pinnedFirst(group.chats, chatRank)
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

/** Pinned families first (newest pin first unless saved), then the rest. */
function pinnedFirst(chats: ChatSession[], rank: Map<string, number>): ChatSession[] {
  const pinnedAt = (family: ChatSession[]) => family[0].pinned_at_ms ?? 0
  return chatFamilies(chats)
    .map((family, index) => ({ family, index }))
    .sort((a, b) =>
      Number(isPinned(b.family[0])) - Number(isPinned(a.family[0]))
      || byRank(rank, a.family[0].name, b.family[0].name)
      || pinnedAt(b.family) - pinnedAt(a.family)
      || a.index - b.index)
    .flatMap(({ family }) => family)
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

/**
 * The order after moving a session into a project, before another session
 * (or to the end). A session stays on its side of the pinned line: dropped
 * among the other side, it goes to the nearest end of its own.
 */
export function moveChat(groups: ProjectGroup[], name: string, toGroup: string, before: string | null): SidebarOrder {
  const order = currentOrder(groups)
  const source = groups.find(group => group.chats.some(chat => chat.name === name))
  const target = groups.find(group => group.key === toGroup)
  const moved = source?.chats.find(chat => chat.name === name)
  if (!source || !target || !moved) return order
  const pinned = isPinned(moved)
  const heads = chatFamilies(target.chats).map(family => family[0]).filter(chat => chat.name !== name)
  const firstUnpinned = heads.findIndex(chat => !isPinned(chat))
  const zoneEnd = firstUnpinned === -1 ? heads.length : firstUnpinned
  const beforeIndex = before === null ? -1 : heads.findIndex(chat => chat.name === before)
  let at = beforeIndex === -1 ? (pinned ? zoneEnd : heads.length) : beforeIndex
  if (pinned) at = Math.min(at, zoneEnd)
  else at = Math.max(at, zoneEnd)
  heads.splice(at, 0, moved)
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
