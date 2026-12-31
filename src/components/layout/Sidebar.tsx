import { RuntimeConnect, RuntimeSection, type RuntimeDirectory } from './RuntimeSessions'
import { useChats } from '#nubols/hooks/useChats'
import { useRuntimeHost } from '#nubols/hooks/useRuntimePlace'
import { OverflowText } from '../ui/overflow-text'
import { AgentIcon } from '../ui/agent-icon'
import { AgentCatalogContext } from '#nubols/hooks/agentCatalog'
import { formatName } from './formatName'
import { RunSpinner } from '../ui/run-spinner'
import { HoverMenu, type HoverMenuItem } from '#nubols/components/ui/hover-menu'
import { chatFamilies, groupPath, groupPlace, keptFolderOn, isPinned, moveChat, moveProject, previewMove, projectDragId, projectGroups, type ProjectGroup, type SidebarOrder } from '#nubols/lib/projectGroups'
import { hold, layoutRect } from '#nubols/lib/dragHold'
import { SidebarDnd, Sortable, SortableList, type DragHandle, type DragItem, type DropResult } from '#nubols/components/layout/sidebarDnd'
import { arrayMove } from '@dnd-kit/sortable'
import { PLACEHOLDER_CHATS } from '#nubols/lib/placeholders'
import { SkeletonWhen } from '#nubols/components/ui/skeleton'
import { Fragment, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Blocks, Bot, Search, Settings, SquarePen, ArrowUpDown, Folder, FolderInput, FolderOpen, GripVertical, MoreHorizontal, PanelLeft, Pencil, Pin, Plus, PinOff, Trash2, FolderMinus, Monitor } from 'lucide-react'
import { useEdgeFade } from '#nubols/hooks/useEdgeFade'
import { cn } from '#nubols/lib/utils'
import { displayChatTitle, isGeneratedChatName } from '#nubols/lib/chatTitle'
import { NebulaMark } from '#nubols/components/ui/NebulaMark'
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from '#nubols/components/ui/tooltip'
import { Popover, PopoverContent, PopoverTrigger } from '#nubols/components/ui/popover'
import { ConfirmMessage } from '#nubols/components/ui/confirm-popover'
import { NARROW_QUERY } from '#nubols/hooks/usePhone'
import { SidebarDrawerContext } from '#nubols/hooks/sidebarDrawer'
import { PhoneSidebarBar } from './PhoneSidebarBar'
import { useStable } from '#nubols/hooks/useStable'
import { useMediaQuery } from '#nubols/hooks/useMediaQuery'
import { forgetFolder, rememberFolders, useKeptFolders } from '#nubols/hooks/useKeptFolders'
import { parseStrings, useStoredState } from '#nubols/hooks/useStoredState'
import { Button, IconButton, desktopSidebarExpandButtonClassName } from '#nubols/components/ui/button'
import { openContextMenu } from '#nubols/lib/contextMenu'
import { ScrollArea } from '#nubols/components/ui/scroll-area'
import type { Connection } from '#nubols/hooks/useConnection'
import type { RuntimeTransport } from '#nubols/runtime/transport'
import { type ChatSession } from '#nubols/lib/api'
import { type RuntimeIdentityMenuItem, type RuntimeNavigationItem } from '#nubols/components/workspace/WorkspaceApp'

interface Props {
  directory?: RuntimeDirectory
  /** Whether the current runtime answers, shown beside its name. */
  /** The current runtime's. */
  transport?: RuntimeTransport
  connection?: Connection
  chats: ChatSession[]
  /** The sessions are still loading: the list shows as a skeleton. */
  chatsLoading?: boolean
  activeChat: string | null
  onSelect: (name: string) => void
  onNew: () => void
  onNewInProject: (path: string) => void
  onDelete: (name: string) => Promise<void>
  onDeleteProject: (names: string[]) => Promise<void>
  onToggleHooks: (name: string, paused: boolean) => Promise<void>
  /** Sets a chat's title; the row menu shows Rename only when provided. */
  onRename?: (name: string, title: string) => Promise<void>
  /** Pins or unpins a chat; the row menu shows Pin only when provided. */
  onPin?: (name: string, pinned: boolean) => Promise<void>
  /** The saved order of sessions and projects. */
  order?: SidebarOrder
  /** Saves a new order; sessions and projects drag only when provided. */
  onReorder?: (order: SidebarOrder) => Promise<void>
  /** Moves a session to another project folder; the row menu shows Move to only when provided. */
  onMove?: (name: string, path: string) => Promise<void>
  activeView: 'sessions' | 'agents' | 'connections' | 'search' | null
  onAgents: () => void
  onConnections: () => void
  onSearch: () => void
  onSettings: () => void
  brandLabel: string
  identityLabel: string
  identityInitial: string
  identityMenuItems?: RuntimeIdentityMenuItem[]
  onBrandSelect?: () => void
  externalNavigation: RuntimeNavigationItem[]
  initialDeleteChat?: string | null
  overShader: boolean
}


const SIDEBAR_MIN_WIDTH = 240
const SIDEBAR_MAX_WIDTH = SIDEBAR_MIN_WIDTH * 2.5
const SIDEBAR_COLLAPSED_WIDTH = 56
const WORKSPACE_MIN_WIDTH = 320
const SIDEBAR_WIDTH_STORAGE_KEY = 'nubols.sidebar.width'
/** Over the page it may cover all but a strip, where a click closes it. */
function availableSidebarMaxWidth(over = false): number {
  if (typeof window === 'undefined') return SIDEBAR_MAX_WIDTH
  if (over) return Math.min(SIDEBAR_MAX_WIDTH, window.innerWidth - SIDEBAR_COLLAPSED_WIDTH)
  return Math.max(
    SIDEBAR_MIN_WIDTH,
    Math.min(SIDEBAR_MAX_WIDTH, window.innerWidth - WORKSPACE_MIN_WIDTH - (document.querySelector('[data-workbench-panel]')?.getBoundingClientRect().width ?? 0)),
  )
}

function clampSidebarWidth(width: number, over = false): number {
  return Math.min(Math.max(width, SIDEBAR_MIN_WIDTH), availableSidebarMaxWidth(over))
}


/**
 * A session row that fades in once, when it first appears. The entrance comes
 * off when it ends: a row React moves within its list (as rows do while a
 * session is dragged) would otherwise replay it, dipping and fading again.
 */
function EnterOnce({ skip, delay, style, children }: { skip: boolean; delay: number; style: CSSProperties; children: ReactNode }) {
  const [enter, setEnter] = useState(!skip)
  return (
    <div
      className={enter ? 'session-enter' : undefined}
      style={{ ...style, animationDelay: enter ? `${delay}ms` : undefined }}
      onAnimationEnd={event => { if (event.target === event.currentTarget) setEnter(false) }}
    >{children}</div>
  )
}

/**
 * A tooltip beside a sidebar row, past its right edge, for a trigger inside
 * the row (a folder's name, which ends where the row's buttons begin).
 */
function RowSideTooltip({ label, children }: { label: ReactNode; children: ReactNode }) {
  const trigger = useRef<HTMLButtonElement>(null)
  const [offset, setOffset] = useState(8)
  return (
    <Tooltip onOpenChange={open => {
      const node = trigger.current
      const row = node?.closest('.sidebar-row')
      if (open && node && row) setOffset(row.getBoundingClientRect().right - node.getBoundingClientRect().right + 8)
    }}>
      <TooltipTrigger asChild ref={trigger}>{children}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={offset}>{label}</TooltipContent>
    </Tooltip>
  )
}

/** The folders and sessions in their shown order, to compare two orders. */
const groupsKey = (groups: ProjectGroup[]) => groups.map(group => `${group.key}:${group.chats.map(chat => chat.name).join(',')}`).join('|')


interface SessionTreeProps {
  /** Scopes the stored folds and kept folders; none for the page's own runtime. */
  /** Asked where its commands run, once it can be reached. */
  transport?: RuntimeTransport
  connection: Connection
  runtimeId?: string
  chats: ChatSession[]
  chatsLoading: boolean
  activeChat: string | null
  onSelect: (name: string) => void
  /** Starts a session in a folder; the folder shows New session only when provided. */
  onNewInProject?: (path: string) => void
  onDelete: (name: string) => Promise<void>
  onDeleteProject: (names: string[]) => Promise<void>
  onToggleHooks: (name: string, paused: boolean) => Promise<void>
  onRename?: (name: string, title: string) => Promise<void>
  onPin?: (name: string, pinned: boolean) => Promise<void>
  order?: SidebarOrder
  onReorder?: (order: SidebarOrder) => Promise<void>
  onMove?: (name: string, path: string) => Promise<void>
  initialDeleteChat?: string | null
  /** Touch reorder mode, which the sidebar ends with Done. */
  reordering: boolean
  touch: boolean
  onReorderMode: () => void
  /** Runs a row's action the way the sidebar does (closing it on phones). */
  select: (action: () => void) => void
}

/** Every icon in the sidebar, as in its navigation. */
const ICON_SIZE = 15

/**
 * One runtime's project folders and sessions: folds, kept empty folders,
 * dragging to reorder or move, and every row action. The sidebar shows one
 * per runtime, the current one and every other, so they behave the same.
 */
const NO_ORDER: SidebarOrder = { chats: [], projects: [] }

const SessionTree = memo(function SessionTree({ runtimeId, transport, connection, chats, chatsLoading, activeChat, onSelect, onNewInProject, onDelete, onDeleteProject, onToggleHooks, onRename, onPin, order = NO_ORDER, onReorder, onMove, initialDeleteChat = null, reordering, touch, onReorderMode, select }: SessionTreeProps) {
  const treeRef = useRef<HTMLDivElement>(null)
  const host = useRuntimeHost(transport, connection === 'online')
  const reduceMotion = useReducedMotion()
  // Folded folders are remembered in this browser, per runtime.
  const [closedList, setClosedList] = useStoredState<string[]>(`nubols.sidebar.closed${runtimeId ? '.' + runtimeId : ''}`, [], parseStrings)
  const closedProjects = useMemo(() => new Set(closedList), [closedList])
  const setClosedProjects = useCallback((update: (current: Set<string>) => Set<string>) => setClosedList(list => [...update(new Set(list))]), [setClosedList])
  const [confirmProject, setConfirmProject] = useState<string | null>(null)
  const folderPress = useLongPress()
  const remembered = useKeptFolders(runtimeId)
  const keptFolders = useMemo(() => remembered.flatMap(folder => keptFolderOn(folder, host) ?? []), [remembered, host])
  const groupedChats = useMemo(
    () => chatsLoading ? projectGroups(PLACEHOLDER_CHATS, order) : projectGroups(chats, order, keptFolders),
    [chats, chatsLoading, order, keptFolders])
  // Folders already listed when the tree mounts (a runtime switch remounts it
  // with its kept list) appear in place; only folders that arrive later fade in.
  // Sessions too. A list still loading then fades in whole once it arrives,
  // and only what comes after that enters on its own.
  const present = () => chatsLoading ? null : { groups: new Set(groupedChats.map(group => group.key)), rows: new Set(chats.map(chat => chat.name)) }
  const [arrives] = useState(chatsLoading)
  const [first, setFirst] = useState(present)
  if (!first && !chatsLoading) setFirst(present())
  // While it loads it takes the room it had last time, so what is below it stays.
  const heightKey = `nubols.sidebar.height.${runtimeId ?? 'current'}`
  const [lastHeight] = useState(() => { try { return Number(localStorage.getItem(heightKey)) || 0 } catch { return 0 } })
  useEffect(() => {
    const tree = treeRef.current
    if (chatsLoading || !tree || typeof ResizeObserver === 'undefined') return
    let timer = 0
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (!tree.offsetHeight) return
        try { localStorage.setItem(heightKey, String(tree.offsetHeight)) } catch { /* only a loading aid */ }
      }, 300)
    })
    observer.observe(tree)
    return () => { window.clearTimeout(timer); observer.disconnect() }
  }, [chatsLoading, heightKey])
  // Remember every folder shown, so one stays after its last session leaves.
  useEffect(() => { if (!chatsLoading) rememberFolders(groupedChats, runtimeId) }, [chatsLoading, groupedChats, runtimeId])
  const [targetGroup, setTargetGroup] = useState<string | null>(null)
  // A session held over another folder shows there, opening a gap, until it drops.
  // While it shows in another folder, the folder it came from keeps its space
  // (`from`, `height`): closing it would move every folder below it, and the
  // rows under the pointer with them.
  const [dragPreview, setDragPreview] = useState<{ name: string; to: string; before: string | null; from: string; fromBefore: string | null; height: number } | null>(null)
  // After a drop, the new order shows until the saved order (and, across
  // folders, the moved session) comes back, instead of the old one flashing.
  const [dropped, setDropped] = useState<ProjectGroup[] | null>(null)
  const droppedArrived = dropped !== null && groupsKey(groupedChats) === groupsKey(dropped)
  useEffect(() => {
    if (!dropped) return
    const timer = window.setTimeout(() => setDropped(null), droppedArrived ? 0 : 5000)
    return () => window.clearTimeout(timer)
  }, [dropped, droppedArrived])
  // The order on screen before any drag: a drag starts from it, not from an
  // order still being saved.
  const placedGroups = dropped && !droppedArrived ? dropped : groupedChats
  const shownGroups = useMemo(
    () => dragPreview ? previewMove(placedGroups, dragPreview.name, dragPreview.to, dragPreview.before) : placedGroups,
    [placedGroups, dragPreview])
  // Rows that change list (into another folder, or as a drop lands) are new
  // elements, which dnd-kit cannot slide; they slide from where they were.
  const slideFrom = useRef<Map<string, number> | null>(null)
  const rememberRows = () => {
    if (slideFrom.current || reduceMotion) return
    const tops = new Map<string, number>()
    // Where each row shows now, partway through any slide still running.
    for (const node of treeRef.current?.querySelectorAll<HTMLElement>('[data-sortable-key]') ?? []) {
      const body = node.firstElementChild
      if (body) tops.set(node.dataset.sortableKey!, body.getBoundingClientRect().top)
    }
    slideFrom.current = tops
  }
  useLayoutEffect(() => {
    const tops = slideFrom.current
    if (!tops) return
    slideFrom.current = null
    for (const node of treeRef.current?.querySelectorAll<HTMLElement>('[data-sortable-key]') ?? []) {
      const before = tops.get(node.dataset.sortableKey!)
      const body = node.firstElementChild as HTMLElement | null
      if (before === undefined || !body) continue
      for (const slide of body.getAnimations()) slide.cancel()
      // It is where the pointer is, not on its way to a place.
      if (node.hasAttribute('data-following')) continue
      const by = before - body.getBoundingClientRect().top
      if (Math.abs(by) < 1) continue
      const slide = body.animate([{ transform: `translateY(${by}px)` }, { transform: 'translateY(0)' }], { duration: 200, easing: 'cubic-bezier(0.25, 1, 0.5, 1)' })
      // Applied now, not from the next frame, so a second change in the same
      // frame (a fast pointer) measures the row where it shows.
      slide.currentTime = 0
    }
  })
  const previewAt = (active: Extract<DragItem, { type: 'chat' }>, to: string, before: string | null) => {
    rememberRows()
    const height = dragPreview?.height ?? treeRef.current
      ?.querySelector(`[data-sortable-key="${CSS.escape(active.name)}"]`)?.getBoundingClientRect().height ?? 0
    // The session it showed above in its own folder as it left (after any
    // reordering there), where its space stays so no row there moves.
    let fromBefore = dragPreview ? dragPreview.fromBefore : null
    if (!dragPreview) {
      const folder = treeRef.current?.querySelector(`[data-sortable-key="${CSS.escape(projectDragId(active.group))}"]`)
      const shown = [...folder?.querySelectorAll<HTMLElement>('[data-sortable-key]') ?? []]
        .filter(node => !node.firstElementChild?.hasAttribute('inert')).map(node => node.dataset.sortableKey!)
      const from = shown.indexOf(active.name), slot = hold.current?.slot ?? from
      fromBefore = arrayMove(shown, from, slot)[slot + 1] ?? null
    }
    setDragPreview({ name: active.name, to, before, from: active.group, fromBefore, height })
  }
  // What is let go slides from under the pointer into its place.
  const isHeld = useRef(false)
  const [, redraw] = useReducer((count: number) => count + 1, 0)
  const handleOver = (active: DragItem | null, over: DragItem | null, lowerHalf = false, pointerY?: number) => {
    if (!active) {
      if (isHeld.current) { rememberRows(); redraw() }
      isHeld.current = false
      setDragPreview(null)
      return
    }
    isHeld.current = true
    if (active.type !== 'chat' || !over) return
    const target = over.type === 'chat' ? over.group : over.key
    const heads = chatFamilies(placedGroups.find(group => group.key === target)?.chats ?? [])
      .map(family => family[0].name).filter(name => name !== active.name)
    const folder = treeRef.current?.querySelector(`[data-sortable-key="${CSS.escape(projectDragId(target))}"]`)
    const header = folder?.querySelector('[aria-expanded]')?.getBoundingClientRect()
    // In the layout: the held session itself is under the pointer.
    const rows = folder?.querySelectorAll<HTMLElement>('.session-row')
    const lastBottom = rows?.length ? layoutRect(rows[rows.length - 1]).bottom : header?.bottom
    const placed = dragPreview?.name === active.name ? dragPreview : null
    const showsIn = placed ? placed.to : active.group
    // Past a folder's last session (or in the space after the folder): last in it.
    if (pointerY !== undefined && lastBottom !== undefined && pointerY > lastBottom + 8) {
      if (placed?.to !== target || placed.before !== null) {
        if (showsIn === target && heads.length === 0) return
        previewAt(active, target, null)
      }
      return
    }
    // Over a folder, its own included: first over its header, last past its
    // last session (or in the space after the folder). In between it stays
    // where it is: moving it can shift the folder under a pointer that has
    // not moved, which would otherwise send it straight to the other end.
    if (over.type === 'project') {
      if (pointerY !== undefined && header && pointerY > header.bottom && showsIn === target) return
      const before = heads[0] ?? null
      if (dragPreview?.to !== target || dragPreview.before !== before) previewAt(active, target, before)
      return
    }
    // Within the list it shows in, the list itself reorders.
    if (target === (dragPreview?.to ?? active.group)) return
    if (target === active.group) { rememberRows(); setDragPreview(null); return }
    // Entering another folder over a session: above it, or below it (and its
    // subagents) from its lower half.
    previewAt(active, target, lowerHalf ? heads[heads.indexOf(over.name) + 1] ?? null : over.name)
  }

  const projectPath = (key: string) => {
    const group = placedGroups.find(item => item.key === key)
    return !group || group.key === '__workspace__' ? '.' : group.path
  }
  const settle = (groups: ProjectGroup[]) => {
    rememberRows()
    setDropped(groupsKey(groups) === groupsKey(groupedChats) ? null : groups)
  }
  const handleDrop = ({ active, over, sameList }: DropResult) => {
    if (!onReorder) return
    let next: SidebarOrder
    if (active.type === 'project') {
      if (over.type === 'project' && over.key === active.key) return
      const keys = placedGroups.map(group => group.key)
      const overKey = over.type === 'project' ? over.key : over.group
      const moved = arrayMove(keys, keys.indexOf(active.key), keys.indexOf(overKey))
      next = moveProject(placedGroups, active.key, moved[moved.indexOf(active.key) + 1] ?? null)
      settle(moved.map(key => placedGroups.find(group => group.key === key)!))
    } else {
      // Over itself: it stays where it shows, in a folder it was held over or its own.
      const self = over.type === 'chat' && over.name === active.name
      if (self && !dragPreview) return
      const toGroup = self ? dragPreview!.to : over.type === 'chat' ? over.group : over.key
      const shown = shownGroups.find(group => group.key === toGroup)
      const heads = chatFamilies(shown?.chats ?? []).map(family => family[0])
      let before: string | null
      if (self) before = dragPreview!.before
      else if (over.type === 'project') before = heads.find(chat => chat.name !== active.name)?.name ?? null
      else if (sameList) {
        // The list being reordered: a closed folder shows only its pinned sessions and the held one.
        const zone = heads.filter(chat => !closedProjects.has(toGroup) || isPinned(chat) || chat.name === active.name).map(chat => chat.name)
        const moved = arrayMove(zone, sameList.from, sameList.to)
        before = moved[moved.indexOf(active.name) + 1] ?? null
      } else before = over.name
      next = moveChat(placedGroups, active.name, toGroup, before)
      settle(previewMove(placedGroups, active.name, toGroup, before))
      if (toGroup !== active.group && onMove) void onMove(active.name, projectPath(toGroup)).catch(() => setDropped(null))
    }
    void onReorder(next).catch(() => setDropped(null))
  }

  // The rows are drawn again only when what they show changes (SessionItem).
  const openChat = useStable((name: string) => select(() => onSelect(name)))
  const newInFolder = (group: ProjectGroup) => select(() => onNewInProject?.(group.key === '__workspace__' ? '.' : group.path))
  /** A folder's actions, for touch and the right button; with a mouse they also show on hover. */
  const folderMenu = (group: ProjectGroup): HoverMenuItem[] => [
    ...(onNewInProject ? [{ label: 'New session here', icon: <SquarePen size={14} />, onSelect: () => newInFolder(group) }] : []),
    ...(touch && onReorder ? [{ label: 'Reorder', icon: <ArrowUpDown size={14} />, onSelect: onReorderMode }] : []),
    group.chats.length === 0
      ? { label: 'Remove empty folder', icon: <FolderMinus size={14} />, onSelect: () => forgetFolder(group, runtimeId, folder => keptFolderOn(folder, host)) }
      : { label: 'Delete sessions', icon: <Trash2 size={14} />, tone: 'danger', separated: true, onSelect: () => setConfirmProject(group.key) },
  ]

  return <div ref={treeRef} style={chatsLoading && lastHeight ? { height: lastHeight, overflow: 'hidden' } : undefined}>
      <SkeletonWhen loading={chatsLoading} delayMs={400} label="Loading sessions">
      <SidebarDnd
        enabled={!chatsLoading && Boolean(onReorder)}
        reordering={reordering}
        onDrop={handleDrop}
        onTargetGroup={setTargetGroup}
        onOver={handleOver}
        renderOverlay={item => <DragPreview item={item} groups={groupedChats} />}
      >
      <SortableList id="projects" items={shownGroups.map(group => projectDragId(group.key))}>
      <div className={cn('w-0 min-w-full space-y-1', arrives && !chatsLoading && 'list-enter')}>
        {shownGroups.map((group, groupIndex) => {
          const closed = closedProjects.has(group.key)
          const families = chatFamilies(group.chats)
          // A closed folder still shows its pinned sessions, in their place,
          // and one being dragged into it.
          const shown = (family: ChatSession[]) => !closed || isPinned(family[0]) || family[0].name === dragPreview?.name
          const moveTargets = chatsLoading ? [] : groupedChats.filter(other => other.key !== group.key)
          // Every family stays mounted, and a hidden one collapses to no
          // height: adding and removing them would, while a session is
          // dragged between folders, briefly leave two items with one id.
          // Where the held session was, while it shows in another folder:
          // a block in the shape of its highlight (its rows, not the gap
          // below the last one), before the session it was above.
          const heldSpace = (before: string | null) =>
            dragPreview && dragPreview.from === group.key && dragPreview.to !== group.key && dragPreview.fromBefore === before
              ? <div aria-hidden style={{ height: dragPreview.height }} className="pb-0.5"><div className="h-full rounded-xl bg-white/[0.05]" /></div>
              : null
          const renderFamilies = (list: ChatSession[][]) => (
            <>
            <SortableList id={`${group.key}:sessions`} items={list.filter(shown).map(family => family[0].name)}>
              {list.map((family, familyIndex) => (
                <Fragment key={family[0].name}>
                {heldSpace(family[0].name)}
                <Sortable
                  key={family[0].name}
                  id={family[0].name}
                  item={{ type: 'chat', name: family[0].name, group: group.key }}
                  disabled={!onReorder || chatsLoading || !shown(family)}
                >
                  {/* It clips only while collapsed or sliding: a drag moves the
                      whole family, and clipping would hide the rows it moves. */}
                  {(handle, held) => <motion.div
                    initial={false}
                    animate={shown(family)
                      ? { height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }
                      : { height: 0, opacity: 0, overflow: 'hidden' }}
                    transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
                    aria-hidden={!shown(family) || undefined}
                    inert={!shown(family) || undefined}
                  >{family.map((chat, index) => (
                    <EnterOnce
                      key={chat.name}
                      // A held session moving between folders is the same
                      // session, so it shows at once.
                      skip={held || !first || first.rows.has(chat.name)}
                      delay={familyIndex * 20}
                      // Subagent connectors reach into the gap so their lines stay continuous.
                      // Padding, not margin, so the row's gap hit area stays inside the clip.
                      style={{ overflow: (chat.depth ?? 0) > 0 ? 'visible' : 'hidden', paddingBottom: 2 }}
                    >
                      <SessionItem
                        chat={chat}
                        treeGuides={treeGuides(chat, group.chats)}
                        initialConfirmOpen={chat.name === initialDeleteChat}
                        active={chat.name === activeChat}
                        reordering={reordering}
                        handle={index === 0 ? handle : null}
                        touch={touch}
                        onSelect={openChat}
                        onDelete={onDelete}
                        onToggleHooks={onToggleHooks}
                        onRename={onRename}
                        onPin={onPin}
                        moveTargets={index === 0 && onMove ? moveTargets : NO_TARGETS}
                        onMove={onMove}
                        onReorderMode={touch && onReorder && !chatsLoading ? onReorderMode : undefined}
                      />
                    </EnterOnce>
                  ))}</motion.div>}
                </Sortable>
                </Fragment>
              ))}
            {heldSpace(null)}
            </SortableList>
            </>
          )
          return (
            <Sortable
              key={group.key}
              id={projectDragId(group.key)}
              item={{ type: 'project', key: group.key }}
              disabled={!onReorder || chatsLoading}
              handleOnly
            >
              {projectHandle => (
            <motion.section
              initial={reduceMotion || !first || first.groups.has(group.key) ? false : { opacity: 0, y: -5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reduceMotion ? { duration: 0 } : { duration: 0.22, delay: groupIndex * 0.025 }}
            >
              <div // The gap below and the section gap above (space-y-1) both hover this header.
              className={cn(
                'sidebar-row pl-0 group/project hit-gap mb-0.5 flex select-none items-center rounded-xl transition-colors hover:bg-white/[0.04] hover:duration-0 [--gap-above:0.25rem] [--gap:0.125rem] [-webkit-touch-callout:none]',
                targetGroup === group.key && 'bg-white/[0.06]',
              )}
              ref={projectHandle && !reordering ? projectHandle.attach : undefined}
              {...(projectHandle && !reordering ? projectHandle.listeners : {})}
              {...folderPress.row(touch && !reordering && !chatsLoading, at => openContextMenu({ ...at, preventDefault: () => {} }, folderMenu(group)))}
              onContextMenu={event => {
                if (reordering || chatsLoading) return
                if (folderPress.held()) event.preventDefault()
                else openContextMenu(event, folderMenu(group))
              }}>
                <RowSideTooltip label={<>
                    <span className="block break-all">{groupPath(group)}</span>
                    {groupPlace(group, host) && <span className="block text-[var(--color-text-muted)]">{groupPlace(group, host)}</span>}
                  </>}>
                    <Button
                      variant="ghost"
                      onClick={() => setClosedProjects(current => {
                        const next = new Set(current)
                        if (next.has(group.key)) next.delete(group.key)
                        else next.add(group.key)
                        return next
                      })}
                      aria-expanded={!closed}
                      className="h-full min-w-0 flex-1 items-center justify-start gap-0 rounded-xl border-0 p-0 text-left text-ui-md font-medium text-white/70 hover:bg-transparent hover:text-white/90"
                    >
                      <span className="sidebar-icon-slot">
                        {closed
                          ? <Folder size={ICON_SIZE} className="text-white/45" />
                          : <FolderOpen size={ICON_SIZE} className="text-white/45" />}
                      </span>
                      <span className="truncate">{group.label}</span>
                    </Button>
                </RowSideTooltip>

                {reordering && projectHandle ? <DragGrip handle={projectHandle} label={`Move ${group.label}`} /> : (
                <div className={cn(
                  'mr-[var(--sidebar-row-out)] flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover/project:opacity-100 group-hover/project:duration-0',
                  confirmProject === group.key && 'opacity-100',
                )}>
                  {onNewInProject && <Tooltip>
                    <TooltipTrigger asChild>
                      <IconButton
                        label={`New session in ${group.label}`}
                        variant="ghost"
                        size="compact"
                        onClick={event => {
                          event.stopPropagation()
                          newInFolder(group)
                        }}
                        className="h-5 w-5 p-0 text-white/35"
                      >
                        <SquarePen size={ICON_SIZE} />
                      </IconButton>
                    </TooltipTrigger>
                    <TooltipContent>New session here</TooltipContent>
                  </Tooltip>}

                  {group.chats.length === 0 ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <IconButton
                          label={`Remove ${group.label}`}
                          variant="ghost"
                          size="compact"
                          onClick={event => { event.stopPropagation(); forgetFolder(group, runtimeId, folder => keptFolderOn(folder, host)) }}
                          className="h-5 w-5 p-0 text-white/35"
                        >
                          <FolderMinus size={ICON_SIZE} />
                        </IconButton>
                      </TooltipTrigger>
                      <TooltipContent>Remove empty folder</TooltipContent>
                    </Tooltip>
                  ) : (
                  <Popover open={confirmProject === group.key} onOpenChange={open => setConfirmProject(open ? group.key : null)}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <PopoverTrigger asChild>
                          <IconButton
                            label={`Delete sessions in ${group.label}`}
                            variant="ghost"
                            size="compact"
                            onClick={event => { event.stopPropagation(); setConfirmProject(group.key) }}
                            className={cn(
                              'group/delete h-5 w-5 p-0 text-white/35 hover:bg-[var(--color-status-danger-surface-muted)] hover:text-[var(--color-status-danger)]',
                              confirmProject === group.key && 'bg-[var(--color-status-danger-surface-muted)] text-[var(--color-status-danger)]',
                            )}
                          >
                            <Trash2 size={ICON_SIZE} className="transition-colors group-hover/delete:text-[var(--color-status-danger)]" />
                          </IconButton>
                        </PopoverTrigger>
                      </TooltipTrigger>
                      <TooltipContent>Delete project sessions</TooltipContent>
                    </Tooltip>
                    <PopoverContent side="right" align="center" sideOffset={8} className="w-44 min-w-0 p-0" onOpenAutoFocus={event => event.preventDefault()}>
                      <ConfirmMessage
                        title="Delete project sessions?"
                        onCancel={() => setConfirmProject(null)}
                        onConfirm={() => {
                          setConfirmProject(null)
                          void onDeleteProject(group.chats.map(chat => chat.name))
                            .catch(() => setConfirmProject(group.key))
                        }}
                      >
                        Removes all {group.chats.length} chat {group.chats.length === 1 ? 'history' : 'histories'} in {group.label}.
                        The folder and agent definitions are not affected.
                      </ConfirmMessage>
                    </PopoverContent>
                  </Popover>
                  )}
                </div>
                )}
              </div>


              {renderFamilies(families)}
            </motion.section>
              )}
            </Sortable>
          )
        })}
      </div>
      </SortableList>
      </SidebarDnd>
      </SkeletonWhen>
  </div>
})

/** Another runtime's sessions: the same tree, with that runtime's data and actions. */
function PeerSessions({ peer, tree, onOpen, onNewInProject }: {
  peer: RuntimeDirectory['peers'][number]
  tree: Pick<SessionTreeProps, 'reordering' | 'touch' | 'onReorderMode' | 'select'>
  onOpen: (chat: string) => void
  onNewInProject?: (path: string) => void
}) {
  const data = useChats(peer.transport, peer.id)
  const openChat = useStable(onOpen), newInProject = useStable(onNewInProject)
  // Open by default, as the current runtime is: a runtime keeps its fold when
  // it becomes current or stops being so.
  const [open, setOpen] = useStoredState(`nubols.sidebar.runtime.${peer.id}.open`, true)
  return <RuntimeSection label={peer.label} connection={data.status} unread={data.loading} open={open} onToggle={() => setOpen(value => !value)}>
    <SessionTree {...tree} runtimeId={peer.id} transport={peer.transport} connection={data.status} chats={data.chats} chatsLoading={data.loading} activeChat={null}
      onSelect={openChat} onNewInProject={newInProject} onDelete={data.remove} onDeleteProject={data.removeMany} onToggleHooks={data.toggleHooks}
      onRename={data.rename} onPin={data.pin} order={data.order} onReorder={data.reorder} onMove={data.move} />
  </RuntimeSection>
}

/** While the sidebar is only icons, its dots elsewhere (Settings, Machines) stay true. */
function PeerStatus({ peer }: { peer: RuntimeDirectory['peers'][number] }) {
  useChats(peer.transport, peer.id)
  return null
}

// The sidebar slides in once, when the app opens; a runtime switch remounts
// it, and it must stay put.
let sidebarEntered = false

// Kept across the remount of a runtime switch. With runtime headers every
// runtime is in the one list, so its position holds whichever is current.
const sidebarScroll = new Map<string, number>()

/** Kept as it is while a reply is written: its props only change with the chats or the view. */
export const Sidebar = memo(function Sidebar({ directory, transport, connection = 'online', chats, chatsLoading = false, activeChat, onSelect, onNew, onNewInProject, onDelete, onDeleteProject, onToggleHooks, onRename, onPin, order, onReorder, onMove, activeView, onAgents, onConnections, onSearch, onSettings, brandLabel, identityLabel, identityInitial, identityMenuItems = [], onBrandSelect, externalNavigation, initialDeleteChat = null, overShader }: Props) {
  // On a phone it is a drawer, which `SidebarLayout` opens and closes.
  // In a narrow window it opens over the page, whatever was chosen in a wide one.
  const { phone, narrow: over, open: drawerOpen, setOpen: setDrawerOpen } = useContext(SidebarDrawerContext)
  const [narrow, setNarrow] = useState(false)
  const collapsed = phone || over ? !drawerOpen : narrow
  const collapse = (next: boolean) => { if (over) setDrawerOpen(!next); else setNarrow(next) }
  // The icon rail is a desktop layout; a phone drawer always shows its full content.
  const rail = collapsed && !phone
  const sessionsArea = useRef<HTMLDivElement>(null)
  const sessionsFade = useEdgeFade<HTMLDivElement>('y')
  const scrollKey = directory ? 'runtimes' : 'current'
  useLayoutEffect(() => {
    const viewport = sessionsArea.current?.querySelector<HTMLElement>('[data-scroll-viewport]')
    if (!viewport) return
    const saved = sidebarScroll.get(scrollKey) ?? 0
    let restored = false
    const restore = () => {
      if (restored || viewport.scrollHeight - viewport.clientHeight < saved) return
      viewport.scrollTop = saved
      restored = true
    }
    const remember = () => { if (restored) sidebarScroll.set(scrollKey, viewport.scrollTop) }
    const observer = new ResizeObserver(restore)
    observer.observe(viewport)
    if (viewport.firstElementChild) observer.observe(viewport.firstElementChild)
    viewport.addEventListener('scroll', remember)
    restore()
    return () => {
      remember()
      observer.disconnect()
      viewport.removeEventListener('scroll', remember)
    }
  }, [scrollKey, rail])

  const [sidebarWidth, setSidebarWidth] = useState(() => {
    if (typeof window === 'undefined') return SIDEBAR_MIN_WIDTH
    const storedWidth = Number.parseFloat(window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY) ?? '')
    return Number.isFinite(storedWidth) ? clampSidebarWidth(storedWidth) : SIDEBAR_MIN_WIDTH
  })
  const [isResizing, setIsResizing] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [showExpandHint, setShowExpandHint] = useState(false)
  // With other runtimes listed, the current one's sessions fold under its
  // name. Alone it has no header, so its list always shows.
  const [runtimeOpen, setRuntimeOpen] = useStoredState(`nubols.sidebar.runtime.${directory?.id ?? 'current'}.open`, true)
  const footerLabel = directory ? directory.device?.label ?? directory.label : identityLabel
  const footerIcon = <span aria-hidden="true" className="text-white/50 [&>svg]:size-[15px]">{directory?.device?.icon ?? <Monitor />}</span>
  const [identityMenuOpen, setIdentityMenuOpen] = useState(false)
  const reduceMotion              = useReducedMotion()
  const [entering] = useState(() => !sidebarEntered)
  useEffect(() => { sidebarEntered = true }, [])
  // Touch screens: holding a session opens its menu, and Reorder in that menu
  // shows drag handles until Done.
  const touch = useMediaQuery('(hover: none)')
  const [reorderMode, setReordering] = useState(false)
  // Reorder mode is a touch screen thing; a mouse drags directly.
  const reordering = reorderMode && touch
  // Hiding the sidebar ends reorder mode, like tapping Done.
  if (collapsed && reorderMode) setReordering(false)
  const footerIdentityMenuItems = useMemo<RuntimeIdentityMenuItem[]>(() => {
    if (identityMenuItems.some(item => item.label.toLowerCase() === 'settings')) {
      return identityMenuItems
    }
    return [
      { label: 'Settings', icon: <Settings size={14} />, onSelect: onSettings },
      ...identityMenuItems,
    ]
  }, [identityMenuItems, onSettings])
  const sidebarRef = useRef<HTMLDivElement>(null)
  const resizeStart = useRef({ pointerX: 0, width: SIDEBAR_MIN_WIDTH })
  const liveResizeWidth = useRef(sidebarWidth)

  const selectFromSidebar = useStable((action: () => void) => {
    action()
    setDrawerOpen(false)
  })
  const treeShared = { reordering, touch, onReorderMode: useCallback(() => setReordering(true), []), select: selectFromSidebar }
  // The list of sessions, the largest part here, is drawn again only when it changes.
  const tree = {
    onSelect: useStable(onSelect), onNewInProject: useStable(onNewInProject), onDelete: useStable(onDelete), onDeleteProject: useStable(onDeleteProject),
    onToggleHooks: useStable(onToggleHooks), onRename: useStable(onRename), onPin: useStable(onPin), onReorder: useStable(onReorder), onMove: useStable(onMove),
  }
  // The current runtime and the others, in the host's fixed order: switching
  // runtime does not move them.
  const runtimes = useMemo(() => {
    const current = { id: directory?.id ?? 'current', peer: null }
    const all = [current, ...(directory?.peers ?? []).map(peer => ({ id: peer.id, peer }))]
    const rank = (id: string) => directory?.order?.indexOf(id) ?? -1
    return directory?.order ? all.sort((a, b) => rank(a.id) - rank(b.id)) : all
  }, [directory])


  const updateSidebarWidth = (width: number) => {
    setSidebarWidth(clampSidebarWidth(width, over))
  }

  useEffect(() => {
    if (!showExpandHint) return

    const timeout = window.setTimeout(() => setShowExpandHint(false), 3000)
    return () => window.clearTimeout(timeout)
  }, [showExpandHint])

  const finishResizing = () => {
    setSidebarWidth(liveResizeWidth.current)
    setIsResizing(false)
  }

  const stopResizing = (event?: ReactPointerEvent<HTMLDivElement>) => {
    if (event?.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    finishResizing()
  }

  const handleResizeStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (collapsed || event.button !== 0) return
    event.preventDefault()
    resizeStart.current = { pointerX: event.clientX, width: sidebarWidth }
    liveResizeWidth.current = sidebarWidth
    event.currentTarget.setPointerCapture(event.pointerId)
    setIsResizing(true)
  }

  const handleResizeMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!isResizing) return
    const nextWidth = clampSidebarWidth(
      resizeStart.current.width + event.clientX - resizeStart.current.pointerX, over,
    )
    liveResizeWidth.current = nextWidth
    sidebarRef.current?.style.setProperty('width', `${nextWidth}px`)
    if (over) sidebarRef.current?.style.setProperty('margin-right', `${SIDEBAR_COLLAPSED_WIDTH - nextWidth}px`)
  }

  const handleResizeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (collapsed) return

    const step = event.shiftKey ? 48 : 16
    if (event.key === 'ArrowLeft') updateSidebarWidth(sidebarWidth - step)
    else if (event.key === 'ArrowRight') updateSidebarWidth(sidebarWidth + step)
    else if (event.key === 'Home') updateSidebarWidth(SIDEBAR_MIN_WIDTH)
    else if (event.key === 'End') updateSidebarWidth(availableSidebarMaxWidth(over))
    else return

    event.preventDefault()
  }

  useEffect(() => {
    window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(sidebarWidth))
  }, [sidebarWidth])

  useEffect(() => {
    // Making the window narrow does not forget the width chosen for a wide one.
    const handleWindowResize = () => setSidebarWidth(current => clampSidebarWidth(current, over || window.matchMedia(NARROW_QUERY).matches))
    window.addEventListener('resize', handleWindowResize)
    return () => window.removeEventListener('resize', handleWindowResize)
  }, [over])

  useEffect(() => {
    if (!isResizing) return

    const previousCursor = document.body.style.cursor
    const previousUserSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    return () => {
      document.body.style.cursor = previousCursor
      document.body.style.userSelect = previousUserSelect
    }
  }, [isResizing])

  return (
    <TooltipProvider delayDuration={400}>
      {over && drawerOpen && <button type="button" aria-label="Close sidebar" tabIndex={-1} onClick={() => setDrawerOpen(false)} className="fixed inset-0 z-[19] cursor-default" />}
      <div
        ref={sidebarRef}
        data-navigation-sidebar
        className={cn(
          'relative h-full flex-shrink-0',
          // Above the main pane (z-10), so the resize edge's outer half is reachable.
          phone ? 'w-full' : 'z-20',
        )}
        style={phone ? undefined : {
          // macOS draws its window buttons over the top-left corner; start below them.
          paddingTop: 'var(--desktop-sidebar-top-inset, 0px)',
          background: over && !collapsed ? 'var(--color-surface-sidebar)' : undefined, // the page is behind them
          width: collapsed ? SIDEBAR_COLLAPSED_WIDTH : sidebarWidth,
          // Over the page it takes the room of its icons: the page does not move.
          marginRight: over && !collapsed ? SIDEBAR_COLLAPSED_WIDTH - sidebarWidth : 0,
          transition: isResizing
            ? 'none'
            : 'width 260ms cubic-bezier(0.4,0,0.2,1), margin-right 260ms cubic-bezier(0.4,0,0.2,1)',
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 transition-opacity duration-300 ease-out max-sm:hidden"
          style={{
            boxShadow: 'var(--shadow-sidebar)',
            opacity: overShader || (over && !collapsed) ? 1 : 0,
          }}
        />
        {/* Outside the aside, which clips: just past its border, over the
            page, so the list's scrollbar at the sidebar's edge stays clickable. */}
        {!collapsed && !phone && (
          <div
            role="separator"
            aria-label="Resize sidebar"
            aria-orientation="vertical"
            aria-valuemin={SIDEBAR_MIN_WIDTH}
            aria-valuemax={availableSidebarMaxWidth(over)}
            aria-valuenow={Math.round(sidebarWidth)}
            tabIndex={0}
            className="sidebar-resize-handle"
            data-resizing={isResizing ? 'true' : 'false'}
            onPointerDown={handleResizeStart}
            onPointerMove={handleResizeMove}
            onPointerUp={stopResizing}
            onPointerCancel={stopResizing}
            onLostPointerCapture={finishResizing}
            onDoubleClick={() => updateSidebarWidth(SIDEBAR_MIN_WIDTH)}
            onKeyDown={handleResizeKeyDown}
          />
        )}
        <motion.aside
          initial={reduceMotion || phone || !entering ? false : { opacity: 0, x: -14 }}
          animate={{ opacity: 1, x: 0 }}
          transition={reduceMotion
            ? { duration: 0 }
            : { duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          className={cn(
            'relative z-10 flex h-full w-full flex-col overflow-hidden',
            // The logo's row, 4rem high, is level with the page's round button.
            phone ? 'pt-[calc(var(--page-top)+var(--page-button)/2-2rem)]' : 'ui-border-sidebar',
          )}
          style={{ background: 'var(--color-surface-sidebar)' }}
        >


        {/* ── Header — fixed h-16 so nav buttons never shift ── */}
        {rail ? (
          <div className="px-2 h-16 flex items-center flex-shrink-0">
            <IconButton
              label="Expand sidebar"
              variant="ghost"
              onClick={() => {
                setShowExpandHint(false)
                collapse(false)
              }}
              className={cn(desktopSidebarExpandButtonClassName, 'relative ml-0.5')}
            >
              <AnimatePresence initial={false}>
                {showExpandHint || hovered ? (
                  <motion.span
                    key="expand"
                    className="absolute inset-0 flex items-center justify-center"
                    initial={reduceMotion ? false : { opacity: 0, scale: 0.82 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.82 }}
                    transition={reduceMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
                  >
                    <PanelLeft size={ICON_SIZE} />
                  </motion.span>
                ) : (
                  <motion.span
                    key="nubols"
                    className="absolute inset-0 flex items-center justify-center"
                    initial={reduceMotion ? false : { opacity: 0, scale: 0.82 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.82 }}
                    transition={reduceMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
                  >
                    <NebulaMark />
                  </motion.span>
                )}
              </AnimatePresence>
            </IconButton>
          </div>
        ) : (
          <div className={cn('flex items-center justify-between h-16 pr-3 flex-shrink-0',
            // On a phone the logo starts where the icons below do.
            phone ? '-mb-1 pl-[23px]' : 'pl-4')}>
            <Button
              variant="ghost"
              onClick={onBrandSelect ? () => selectFromSidebar(onBrandSelect) : undefined}
              disabled={!onBrandSelect}
              className="h-auto min-w-0 items-center justify-start gap-[6.5px] rounded-none border-0 p-0 text-left hover:!bg-transparent disabled:pointer-events-none disabled:opacity-100"
              aria-label={`${brandLabel} workspace`}
            >
              <NebulaMark />
              <span className="nubols-wordmark select-none whitespace-nowrap">
                {brandLabel}
              </span>
            </Button>
            {!phone && <IconButton
              label="Collapse sidebar"
              variant="ghost"
              size="small"
              onClick={() => {
                setShowExpandHint(true)
                collapse(true)
              }}
              className="text-[var(--color-text-subtle)] hover:!bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]"
            >
              <PanelLeft size={ICON_SIZE} />
            </IconButton>}
          </div>
        )}

        {/* ── Nav buttons ── */}
        {!phone && <div className="flex flex-col gap-0.5 px-2 pb-3 flex-shrink-0">
          <NavBtn icon={<SquarePen size={15} />}         label="New Session" collapsed={rail} active={activeView === 'sessions' && activeChat === null} onClick={() => selectFromSidebar(onNew)} />
          <NavBtn icon={<Bot size={15} />}              label="Agents"      collapsed={rail} active={activeView === 'agents'} onClick={() => selectFromSidebar(onAgents)} />
          <NavBtn icon={<Blocks size={15} />}            label="Capabilities" collapsed={rail} active={activeView === 'connections'} onClick={() => selectFromSidebar(onConnections)} />
          <NavBtn icon={<Search size={15} />}           label="Search"      collapsed={rail} active={activeView === 'search'} onClick={() => selectFromSidebar(onSearch)} />
          {externalNavigation.map(item => (
            <NavBtn
              key={item.id}
              icon={item.icon}
              label={item.label}
              collapsed={rail}
              active={item.active ?? false}
              onClick={() => selectFromSidebar(item.onSelect)}
            />
          ))}
        </div>}

        {/* ── Sessions list (expanded only) ── */}
        {rail && directory?.peers.map(peer => !peer.connect && <PeerStatus key={peer.id} peer={peer} />)}
        {!rail ? (
          // The bottom spacing scrolls with the list (the end spacer below): on the
          // clipping box it would cut rows off above the footer's line.
          <ScrollArea ref={sessionsArea} viewportRef={sessionsFade} viewportClassName={cn('group/sessions', !reordering && 'edge-fade-top')} className="flex-1 px-2">
              {reordering && <div className="sticky top-0 z-10 flex items-center justify-end bg-[var(--color-surface-sidebar)] px-3 py-1.5 select-none after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-5 after:bg-linear-to-b after:from-[var(--color-surface-sidebar)] after:to-transparent after:opacity-0 after:transition-opacity group-data-[fade-start]/sessions:after:opacity-100">
                <button
                  type="button"
                  onClick={() => setReordering(false)}
                  className="-my-1 rounded-lg px-2 py-1 text-ui-sm font-medium text-white/85 hover:bg-white/[0.06]"
                >
                  Done
                </button>
              </div>}

            {runtimes.map(runtime => runtime.peer?.connect
              ? <RuntimeConnect key={runtime.id} label={runtime.peer.label} onConnect={runtime.peer.connect} />
              : runtime.peer
              ? <PeerSessions key={runtime.id} peer={runtime.peer} tree={treeShared}
                  onOpen={chat => directory!.open(runtime.id, chat)}
                  onNewInProject={directory!.startIn && (path => directory!.startIn!(runtime.id, path))} />
              : <RuntimeSection key={runtime.id} label={directory?.label ?? 'Local'} connection={connection} unread={chatsLoading} open={runtimeOpen} onToggle={() => setRuntimeOpen(value => !value)}>
                  <SessionTree {...treeShared} {...tree} runtimeId={directory?.id} transport={transport} connection={connection} chats={chats} chatsLoading={chatsLoading}
                    activeChat={activeChat} order={order} initialDeleteChat={initialDeleteChat} />
                </RuntimeSection>)}
            <div aria-hidden="true" className="h-2" />
          </ScrollArea>
        ) : (
          <div className="flex-1" />
        )}

        {/* ── Footer ── */}
        {phone ? <PhoneSidebarBar
          pages={[
            { id: 'agents', label: 'Agents', icon: <Bot />, active: activeView === 'agents', onSelect: () => selectFromSidebar(onAgents) },
            { id: 'connections', label: 'Capabilities', icon: <Blocks />, active: activeView === 'connections', onSelect: () => selectFromSidebar(onConnections) },
            ...externalNavigation.map(item => ({ id: item.id, label: item.label, icon: item.icon, active: item.active ?? false, onSelect: () => selectFromSidebar(item.onSelect) })),
          ]}
          machine={footerLabel}
          menu={[
            ...footerIdentityMenuItems.filter(item => item.label !== 'Settings')
              .map(item => item.opensPage ? { ...item, onSelect: () => selectFromSidebar(() => item.onSelect?.()) } : item),
            ...directory?.add ? [{ label: 'Add machine', icon: <Plus size={14} />, onSelect: directory.add }] : [],
          ]}
          // At once, still within the tap: a phone shows its keyboard for nothing later.
          onSearch={() => flushSync(onSearch)}
          // Over the sidebar, which is still there after it.
          onSettings={onSettings}
          onNew={() => selectFromSidebar(onNew)} /> : <div
          className="flex shrink-0 items-center px-2 py-2"
          style={{ borderTop: '1px solid var(--color-border-default)' }}
        >
          {footerIdentityMenuItems.length > 0 ? <Popover open={identityMenuOpen} onOpenChange={setIdentityMenuOpen}>
            <Tooltip>
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>
                  <Button variant="ghost" className={cn(
                    'min-w-0 items-center border-0 text-left',
                    directory
                      // Like the nav buttons: a fixed icon column, so the icon stays put.
                      ? cn('ml-0.5 h-(--control-height-row) justify-start gap-0 p-0', rail ? 'w-9' : 'flex-1')
                      : rail
                        ? 'ml-0.5 h-(--control-height-row) w-9 gap-2.5 p-0'
                        : 'h-(--control-height-row) flex-1 justify-start gap-2.5 px-2 py-0',
                  )}>
                    {directory ? <span className="flex h-(--control-height-row) w-(--control-height-row) shrink-0 items-center justify-center">{footerIcon}</span> : <div className="flex h-6 w-6 min-w-[24px] flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500/70 to-indigo-600/70">
                      <span className="text-ui-2xs font-semibold text-white leading-none">{identityInitial.slice(0, 1).toUpperCase()}</span>
                    </div>}
                    {!rail && (
                      <span className="min-w-0 flex-1 truncate text-ui-md text-white/65">{footerLabel}</span>
                    )}
                  </Button>
                </PopoverTrigger>
              </TooltipTrigger>
              {rail && <TooltipContent side="right">{footerLabel}</TooltipContent>}
            </Tooltip>
            <PopoverContent
              // Settings, opened from here, may already hold the focus.
              onCloseAutoFocus={event => { if (document.activeElement?.closest('[aria-modal="true"]')) event.preventDefault() }}
              side={rail ? 'right' : 'top'} align="start" sideOffset={8} className="w-56 p-1.5">
              <div className="mb-1 border-b border-[var(--color-border-subtle)] px-2 py-2">
                <p className="truncate text-ui-sm font-medium text-white/80">{footerLabel}</p>
              </div>
              <HoverMenu
                items={footerIdentityMenuItems}
                onDone={() => setIdentityMenuOpen(false)}
              />
            </PopoverContent>
          </Popover> : (
            <Tooltip>
              <TooltipTrigger asChild>
                <div className={cn(
                  'flex min-w-0 items-center rounded-xl transition-colors duration-150',
                  directory
                    ? cn('ml-0.5 h-(--control-height-row) gap-0', rail ? 'w-9' : 'flex-1')
                    : rail ? 'ml-0.5 h-(--control-height-row) w-9 justify-center gap-2.5' : 'h-(--control-height-row) flex-1 gap-2.5 px-2',
                )}>
                  {directory ? <span className="flex h-(--control-height-row) w-(--control-height-row) shrink-0 items-center justify-center">{footerIcon}</span> : <div className="flex h-6 w-6 min-w-[24px] flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500/70 to-indigo-600/70">
                    <span className="text-ui-2xs font-semibold text-white leading-none">{identityInitial.slice(0, 1).toUpperCase()}</span>
                  </div>}
                  {!rail && <span className="min-w-0 flex-1 truncate text-ui-md text-white/65">{footerLabel}</span>}
                </div>
              </TooltipTrigger>
              {rail && <TooltipContent side="right">{footerLabel}</TooltipContent>}
            </Tooltip>
          )}
          {!rail && directory?.add && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" aria-label="Add machine" onClick={directory.add}
                  className="flex h-(--control-height-row) w-(--control-height-row) shrink-0 items-center justify-center border-0 p-0 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]">
                  <Plus aria-hidden="true" className="!size-[15px] shrink-0" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top">Add machine</TooltipContent>
            </Tooltip>
          )}
        </div>}

        </motion.aside>
      </div>
    </TooltipProvider>
  )
})

// ── Nav button ────────────────────────────────────────────────────────────────

function NavBtn({
  icon, label, collapsed, active, onClick,
}: {
  icon: React.ReactNode
  label: string
  collapsed: boolean
  onClick: () => void
  active: boolean
}) {
  const btn = (
    <Button
      variant="ghost"
      onClick={onClick}
      className={cn(
        // Its own icon column and label: no `control` padding or baseline.
        'hit-gap ml-0.5 h-(--control-height-row) items-center justify-start gap-0 border-0 p-0 [--gap:0.125rem]',
        collapsed ? 'w-9' : 'w-[calc(100%-0.125rem)]',
        active
          ? 'bg-[var(--color-surface-selected)] text-[var(--color-text-primary)]'
          : 'text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]',
      )}
    >
      <span className="flex h-(--control-height-row) w-(--control-height-row) flex-shrink-0 items-center justify-center [&_svg]:size-[15px]">{icon}</span>
      <span
        className="flex h-(--control-height-row) items-center overflow-hidden whitespace-nowrap transition-all duration-[260ms] ease-[cubic-bezier(0.4,0,0.2,1)]"
        style={{
          maxWidth: collapsed ? 0 : 160,
          opacity: collapsed ? 0 : 1,
        }}
      >
        <span className="-translate-y-px text-ui-md font-medium leading-none">{label}</span>
      </span>
    </Button>
  )

  if (!collapsed) return btn

  return (
    <Tooltip>
      <TooltipTrigger asChild>{btn}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  )
}

// ── Session item ──────────────────────────────────────────────────────────────

/**
 * For each ancestor level of a subagent, whether that ancestor has a later
 * sibling, so its vertical guide continues past this row.
 */
function treeGuides(chat: ChatSession, chats: ChatSession[]): boolean[] {
  const depth = chat.depth ?? 0
  if (depth <= 1) return []
  const byName = new Map(chats.map(entry => [entry.name, entry]))
  const guides = Array<boolean>(depth - 1).fill(false)
  let ancestor = chat.parent_chat ? byName.get(chat.parent_chat) : undefined
  while (ancestor && (ancestor.depth ?? 0) > 0) {
    guides[(ancestor.depth ?? 1) - 1] = !ancestor.last_child
    ancestor = ancestor.parent_chat ? byName.get(ancestor.parent_chat) : undefined
  }
  return guides
}

/** Thin connectors from a subagent to its parent: one column per level. */
function TreeConnector({ depth, last, guides }: { depth: number; last: boolean; guides: boolean[] }) {
  return (
    <span aria-hidden="true" className="relative mr-1.5 flex h-(--control-height-row) shrink-0 self-stretch">
      {Array.from({ length: depth }, (_, level) => {
        const own = level === depth - 1
        return (
          <span key={level} className="tree-connector relative w-3.5 shrink-0">
            {own
              ? last
                ? <span className="tree-connector-elbow" />
                : <><span className="tree-connector-through" /><span className="tree-connector-branch" /></>
              : guides[level] && <span className="tree-connector-guide" />}
          </span>
        )
      })}
    </span>
  )
}

function SessionName({ name, isSubagent }: {
  name: string
  isSubagent: boolean
}) {
  return <OverflowText
    text={displayChatTitle(name)}
    className={cn('text-ui-md font-medium', isSubagent && 'text-white/45')}
  />
}

function needsInput(chat: ChatSession): boolean {
  return chat.run?.status === 'needs_input' ||
    Boolean(chat.run?.input_prompt) ||
    Boolean(chat.run?.input_options?.length)
}

function RunIndicator({ chat, onSelect }: { chat: ChatSession; onSelect: () => void }) {
  if (!chat.run && !chat.background_terminals) return null

  const waitingForInput = needsInput(chat)
  const label = waitingForInput
    ? 'Needs input'
    : !chat.run ? 'Running a command'
    : chat.run.status === 'cancelling' ? 'Stopping' : 'Thinking'

  return (
    <span className="relative h-5 w-5 shrink-0">
      <Tooltip>
        <TooltipTrigger asChild>
          <IconButton
            label={label}
            variant="ghost"
            size="compact"
            className={cn(
              'absolute inset-0 h-5 w-5 p-0 text-ui-xs leading-none',
              waitingForInput
                ? 'text-amber-300/90 hover:bg-amber-400/10 hover:text-amber-200'
                : 'text-white/45 hover:bg-white/[0.08] hover:text-white/90',
            )}
            onClick={e => {
              e.stopPropagation()
              onSelect()
            }}
          >
            {waitingForInput
              ? <span aria-hidden="true">✵</span>
              : <RunSpinner />}
          </IconButton>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </span>
  )
}

function HookIndicator({ chat, onToggleHooks }: {
  chat: ChatSession
  onToggleHooks: () => Promise<void>
}) {
  const label = chat.hooks_paused ? 'Enable hooks' : 'Stop hooks'

  return (
    <span className="relative h-5 w-5 shrink-0">
      <Tooltip>
        <TooltipTrigger asChild>
          <IconButton
            label={label}
            variant="ghost"
            size="compact"
            onClick={event => {
              event.stopPropagation()
              void onToggleHooks()
            }}
            className="absolute inset-0 h-5 w-5 p-0 text-[var(--color-status-info)] hover:bg-[var(--color-status-info-surface)] hover:text-[var(--color-status-info-strong)]"
          >
            {chat.hooks_paused
              ? <span className="hook-paused" aria-hidden="true" />
              : <span className="hook-listening" aria-hidden="true" />}
          </IconButton>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </span>
  )
}

/** The touch reorder handle. */
function DragGrip({ handle: { attach, attributes, listeners }, label, className }: { handle: DragHandle; label: string; className?: string }) {
  return (
    <button
      type="button"
      ref={attach}
      aria-label={label}
      {...attributes}
      {...listeners}
      onClick={event => event.stopPropagation()}
      className={cn('mr-[calc((var(--sidebar-row-height)-var(--control-height-xs))/2-var(--sidebar-row-inset))] flex size-(--control-height-xs) shrink-0 touch-none items-center justify-center rounded-lg text-white/45', className)}
    >
      <GripVertical size={15} />
    </button>
  )
}

/** What follows the pointer while dragging a session, unseen. */
function DragPreview({ item, groups }: { item: Extract<DragItem, { type: 'chat' }>; groups: ProjectGroup[] }) {
  const chat = groups.find(entry => entry.key === item.group)?.chats.find(entry => entry.name === item.name)
  const label = chat && displayChatTitle(isGeneratedChatName(chat.name) ? (chat.display_name ?? 'New chat') : (chat.display_name ?? chat.name))
  return (
    <div className="flex h-(--control-height-row) cursor-grabbing items-center rounded-xl bg-[var(--color-surface-raised,#1c1c1c)] pr-2.5 font-medium text-ui-md text-white/90 shadow-lg ring-1 ring-white/[0.08]">
      <span className="sidebar-icon-slot" />
      <span className="truncate">{label}</span>
    </div>
  )
}

/** A touch held this long without moving opens the row's menu. */
const LONG_PRESS_MS = 450

/** Holding a row on a touch screen. The touch that opened its menu does not also click the row. */
function useLongPress() {
  const press = useRef<{ timer: number; x: number; y: number; held: boolean } | null>(null)
  const cancel = () => { if (press.current) window.clearTimeout(press.current.timer) }
  useEffect(() => cancel, [])
  return {
    /** The row's handlers; `onHold` gets where the finger is. */
    row: (enabled: boolean, onHold: (at: { clientX: number; clientY: number }) => void) => ({
      onPointerDown: (event: ReactPointerEvent) => {
        cancel()
        press.current = null
        if (!enabled || event.pointerType === 'mouse') return
        const started: { timer: number; x: number; y: number; held: boolean } = press.current = {
          x: event.clientX, y: event.clientY, held: false,
          timer: window.setTimeout(() => {
            started.held = true
            onHold({ clientX: started.x, clientY: started.y })
            navigator.vibrate?.(8)
          }, LONG_PRESS_MS),
        }
      },
      onPointerMove: (event: ReactPointerEvent) => {
        const start = press.current
        if (start && !start.held && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) cancel()
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      // Lifting the finger would focus the row, which closes the menu.
      onMouseDownCapture: (event: ReactMouseEvent) => { if (press.current?.held) event.preventDefault() },
      onClickCapture: (event: ReactMouseEvent) => {
        if (!press.current?.held) return
        press.current = null
        event.preventDefault()
        event.stopPropagation()
      },
    }),
    /** Android also reports a held touch as a right click. */
    held: () => press.current?.held === true,
  }
}

const NO_TARGETS: ProjectGroup[] = []
const sameTarget = (a: ProjectGroup, b: ProjectGroup) => a === b || (a.key === b.key && a.label === b.label && a.path === b.path)

/** Whether a row would look and work the same: the lists it gets are made anew each time. */
function sameRow(previous: SessionItemProps, next: SessionItemProps) {
  return (Object.keys({ ...previous, ...next }) as (keyof SessionItemProps)[]).every(key => {
    if (key === 'treeGuides') return previous.treeGuides.join() === next.treeGuides.join()
    if (key === 'moveTargets') return previous.moveTargets.length === next.moveTargets.length && previous.moveTargets.every((target, index) => sameTarget(target, next.moveTargets[index]))
    return Object.is(previous[key], next[key])
  })
}

interface SessionItemProps {
  chat: ChatSession
  treeGuides: boolean[]
  active: boolean
  initialConfirmOpen: boolean
  onSelect: (name: string) => void
  onDelete: (name: string) => Promise<void>
  onToggleHooks: (name: string, paused: boolean) => Promise<void>
  onRename?: (name: string, title: string) => Promise<void>
  onPin?: (name: string, pinned: boolean) => Promise<void>
  /** Touch reorder mode: the row shows its drag handle instead of its menu. */
  reordering?: boolean
  handle?: DragHandle | null
  /** A touch screen: holding the row opens its menu. */
  touch?: boolean
  /** Projects this session can move to. */
  moveTargets: ProjectGroup[]
  onMove?: (name: string, path: string) => Promise<void>
  onReorderMode?: () => void
}

const SessionItem = memo(function SessionItem({
  chat, treeGuides, active, initialConfirmOpen, onSelect: select, onDelete, onToggleHooks, onRename, onPin,
  reordering = false, handle = null, touch = false, moveTargets, onMove, onReorderMode,
}: SessionItemProps) {
  const onSelect = () => select(chat.name)
  const [menuOpen, setMenuOpen] = useState(false)
  const press = useLongPress()
  const [confirmOpen, setConfirmOpen] = useState(initialConfirmOpen)
  const [renaming, setRenaming] = useState(false)
  const agentName = chat.agent?.toLowerCase() === 'default' ? '' : (chat.agent ?? '')
  // The catalog is the open session's; one in WSL has agents of its own.
  const known = useContext(AgentCatalogContext).find(item => item.name === agentName)
  const agent = known && !chat.wsl ? known : { name: agentName, icon: chat.agent_icon ?? known?.icon, color: chat.agent_color ?? known?.color }
  const isSubagent = chat.kind === 'subagent'
  const pinned = (chat.pinned_at_ms ?? 0) > 0
  const displayName = isGeneratedChatName(chat.name)
    ? (chat.display_name ?? 'New chat')
    : (chat.display_name ?? chat.name)
  const open = menuOpen || confirmOpen

  const menuItems: HoverMenuItem[] = [
    ...(onPin && (chat.depth ?? 0) === 0 ? [{
      label: pinned ? 'Unpin' : 'Pin',
      icon: pinned ? <PinOff size={14} /> : <Pin size={14} />,
      onSelect: () => { void onPin(chat.name, !pinned).catch(() => {}) },
    }] : []),
    ...(onRename ? [{
      label: 'Rename',
      icon: <Pencil size={14} />,
      onSelect: () => setRenaming(true),
    }] : []),
    ...(onMove && moveTargets.length > 0 ? [{
      label: 'Move to',
      icon: <FolderInput size={14} />,
      submenu: moveTargets.map(target => ({
        label: target.label,
        icon: <Folder size={14} />,
        onSelect: () => { void onMove(chat.name, target.key === '__workspace__' ? '.' : target.path).catch(() => {}) },
      })),
    }] : []),
    ...(onReorderMode && (chat.depth ?? 0) === 0 ? [{
      label: 'Reorder',
      icon: <ArrowUpDown size={14} />,
      onSelect: onReorderMode,
    }] : []),
    {
      label: 'Delete',
      icon: <Trash2 size={14} />,
      tone: 'danger' as const,
      separated: Boolean(onPin || onRename),
      onSelect: () => setConfirmOpen(true),
    },
  ]

  return (
    <div
      // The whole row opens the session for the pointer; the name's button
      // is its keyboard and screen-reader control (it stops its own click).
      onClick={() => {
        if (renaming || reordering) return
        onSelect()
      }}
      onContextMenu={event => {
        if (renaming || reordering) return
        event.preventDefault()
        setConfirmOpen(false)
        setMenuOpen(true)
      }}
      {...press.row(touch && !renaming && !reordering, () => { setConfirmOpen(false); setMenuOpen(true) })}
      className={cn(
        // Titles aren't selectable text: selecting one by holding or dragging got in the way.
        'sidebar-row session-row pl-0 hit-gap group flex items-center rounded-xl select-none transition-colors duration-150 hover:duration-0 [--gap:2px] [-webkit-touch-callout:none]',
        renaming ? 'cursor-text' : reordering ? 'cursor-default' : 'cursor-pointer',
        active || open || renaming
          ? 'bg-white/[0.06] text-white'
          : 'text-white/55 hover:text-white/90 hover:bg-white/[0.06]',
      )}
    >
      {/* Under the folder's icon, so names line up with the folder's name. */}
      <span className="sidebar-icon-slot">
        {chat.run || chat.background_terminals
          ? <RunIndicator chat={chat} onSelect={onSelect} />
          : chat.unread && !active
          ? <span role="img" aria-label="Unread" className="unread-dot" />
          : chat.has_hooks
            ? <HookIndicator chat={chat} onToggleHooks={() => onToggleHooks(chat.name, !chat.hooks_paused)} />
            : agentName
              ? <Tooltip>
                  <TooltipTrigger asChild>
                    <span role="img" aria-label={`Agent: ${formatName(agentName)}`} className="flex text-white/40">
                      <AgentIcon agent={agent} size={ICON_SIZE} />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{formatName(agentName)}</TooltipContent>
                </Tooltip>
              : null}
      </span>
      <span className="flex min-w-0 flex-1 items-center self-stretch text-left">
        {(chat.depth ?? 0) > 0 && (
          <TreeConnector depth={chat.depth ?? 0} last={Boolean(chat.last_child)} guides={treeGuides} />
        )}
        {renaming && onRename
          ? <RenameField
              initial={displayChatTitle(displayName)}
              onDone={async title => {
                if (title && title !== displayChatTitle(displayName)) await onRename(chat.name, title)
                setRenaming(false)
              }}
              onCancel={() => setRenaming(false)}
            />
          : <button
              type="button"
              data-session-select
              aria-label={displayChatTitle(displayName)}
              aria-current={active ? 'page' : undefined}
              disabled={reordering}
              onClick={event => {
                event.stopPropagation()
                onSelect()
              }}
              className="flex min-w-0 flex-1 items-center self-stretch rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-status-info)]"
            >
              <SessionName name={displayName} isSubagent={isSubagent} />
            </button>}
      </span>
      {pinned && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span aria-label="Pinned" className={cn(
              'ml-1 flex size-5 shrink-0 items-center justify-center text-white/40 transition-[margin] duration-150 group-hover:duration-0',
              // At the row's end until the menu's button takes that place.
              !reordering && (open ? 'mr-0' : 'mr-[var(--sidebar-row-out)] group-hover:mr-0'),
            )}>
              <Pin size={ICON_SIZE} />
            </span>
          </TooltipTrigger>
          <TooltipContent>Pinned</TooltipContent>
        </Tooltip>
      )}
      {reordering && handle && <DragGrip handle={handle} label={`Move ${displayChatTitle(displayName)}`} className="ml-1" />}
      {!renaming && !reordering && (
        <span className={cn(
          'ml-0 flex w-0 shrink-0 overflow-hidden opacity-0 transition-[width,margin,opacity] duration-150 group-hover:ml-1.5 group-hover:mr-[var(--sidebar-row-out)] group-hover:w-5 group-hover:opacity-100 group-hover:duration-0',
          open && 'ml-1.5 mr-[var(--sidebar-row-out)] w-5 opacity-100',
        )}>
          <Popover
            open={open}
            onOpenChange={next => {
              if (!next) { setMenuOpen(false); setConfirmOpen(false) }
            }}
          >
            <Tooltip>
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>
                  <IconButton
                    label="Chat options"
                    variant="ghost"
                    size="compact"
                    onClick={e => { e.stopPropagation(); setConfirmOpen(false); setMenuOpen(value => !value) }}
                    className="h-5 w-5 p-0 text-white/45 hover:bg-white/[0.08] hover:text-white/90"
                  >
                    <MoreHorizontal size={14} />
                  </IconButton>
                </PopoverTrigger>
              </TooltipTrigger>
              <TooltipContent>Chat options</TooltipContent>
            </Tooltip>
            <PopoverContent
              // Held on a touch screen, the menu opens below the row instead of over it.
              side={touch ? 'bottom' : 'right'}
              align={touch ? 'end' : 'start'}
              sideOffset={touch ? 4 : 8}
              className={cn('w-44 min-w-0', confirmOpen ? 'p-0' : 'p-1.5')}
              onOpenAutoFocus={e => e.preventDefault()}
              onClick={e => e.stopPropagation()}
            >
              {confirmOpen ? (
                <ConfirmMessage
                  title="Delete session?"
                  onCancel={() => setConfirmOpen(false)}
                  onConfirm={() => {
                    setConfirmOpen(false)
                    void onDelete(chat.name).catch(() => setConfirmOpen(true))
                  }}
                >
                  Removes the chat history and its agent config link.
                  The agent definition itself is not affected.
                </ConfirmMessage>
              ) : (
                <HoverMenu items={menuItems} onDone={() => setMenuOpen(false)} />
              )}
            </PopoverContent>
          </Popover>
        </span>
      )}
    </div>
  )
}, sameRow)

/** Edits a chat's title in place: Enter or leaving the field saves, Escape cancels. */
function RenameField({ initial, onDone, onCancel }: {
  initial: string
  onDone: (title: string) => Promise<void>
  onCancel: () => void
}) {
  const [value, setValue] = useState(initial)
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const finished = useRef(false)
  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])
  const save = () => {
    if (finished.current) return
    finished.current = true
    setSaving(true)
    void onDone(value.trim()).catch(() => {
      finished.current = false
      setSaving(false)
      inputRef.current?.focus()
    })
  }
  return (
    <input
      ref={inputRef}
      value={value}
      disabled={saving}
      maxLength={120}
      aria-label="Chat title"
      onChange={event => setValue(event.target.value)}
      // Dragging in it selects text: the row around it must not start to move.
      onMouseDown={event => event.stopPropagation()}
      onTouchStart={event => event.stopPropagation()}
      onClick={event => event.stopPropagation()}
      onKeyDown={event => {
        event.stopPropagation()
        if (event.key === 'Enter') save()
        if (event.key === 'Escape') { finished.current = true; onCancel() }
      }}
      onBlur={save}
      className="h-6 min-w-0 flex-1 select-text rounded-md border border-white/15 bg-white/[0.04] px-1.5 text-ui-md text-white outline-none focus:border-white/30"
    />
  )
}
