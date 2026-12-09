import { HoverMenu, type HoverMenuItem } from '#nubols/components/ui/hover-menu'
import { projectGroups } from '#nubols/lib/projectGroups'
import { PLACEHOLDER_CHATS } from '#nubols/lib/placeholders'
import { SkeletonWhen } from '#nubols/components/ui/skeleton'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  Blocks, Bot, Search, Settings, SquarePen,
  Folder, FolderOpen, Menu, MoreHorizontal, PanelLeft, Pencil, Pin, PinOff, Trash2,
} from 'lucide-react'
import { cn } from '#nubols/lib/utils'
import { displayChatTitle } from '#nubols/lib/chatTitle'
import { NebulaMark } from '#nubols/components/ui/NebulaMark'
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from '#nubols/components/ui/tooltip'
import { Popover, PopoverContent, PopoverTrigger } from '#nubols/components/ui/popover'
import { Button, IconButton, desktopSidebarExpandButtonClassName, mobileSidebarToggleButtonClassName } from '#nubols/components/ui/button'
import { ScrollArea } from '#nubols/components/ui/scroll-area'
import { type ChatSession } from '#nubols/lib/api'
import { type RuntimeIdentityMenuItem, type RuntimeNavigationItem } from '#nubols/components/workspace/WorkspaceApp'

interface Props {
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
const MOBILE_SIDEBAR_QUERY = '(max-width: 639px)'

function isMobileSidebar(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.(MOBILE_SIDEBAR_QUERY).matches
}

function availableSidebarMaxWidth(): number {
  if (typeof window === 'undefined') return SIDEBAR_MAX_WIDTH
  return Math.max(
    SIDEBAR_MIN_WIDTH,
    Math.min(SIDEBAR_MAX_WIDTH, window.innerWidth - WORKSPACE_MIN_WIDTH - (document.querySelector('[data-workbench-panel]')?.getBoundingClientRect().width ?? 0)),
  )
}

function clampSidebarWidth(width: number): number {
  return Math.min(Math.max(width, SIDEBAR_MIN_WIDTH), availableSidebarMaxWidth())
}


export function Sidebar({ chats, chatsLoading = false, activeChat, onSelect, onNew, onNewInProject, onDelete, onDeleteProject, onToggleHooks, onRename, onPin, activeView, onAgents, onConnections, onSearch, onSettings, brandLabel, identityLabel, identityInitial, identityMenuItems = [], onBrandSelect, externalNavigation, initialDeleteChat = null, overShader }: Props) {
  const [mobile, setMobile] = useState(isMobileSidebar)
  const [collapsed, setCollapsed] = useState(isMobileSidebar)
  // The icon rail is a desktop layout; a phone drawer always shows its full content.
  const rail = collapsed && !mobile
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    if (typeof window === 'undefined') return SIDEBAR_MIN_WIDTH
    const storedWidth = Number.parseFloat(window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY) ?? '')
    return Number.isFinite(storedWidth) ? clampSidebarWidth(storedWidth) : SIDEBAR_MIN_WIDTH
  })
  const [isResizing, setIsResizing] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [showExpandHint, setShowExpandHint] = useState(false)
  const [closedProjects, setClosedProjects] = useState<Set<string>>(() => new Set())
  const [confirmProject, setConfirmProject] = useState<string | null>(null)
  const [identityMenuOpen, setIdentityMenuOpen] = useState(false)
  const reduceMotion              = useReducedMotion()
  const groupedChats = useMemo(() => projectGroups(chatsLoading ? PLACEHOLDER_CHATS : chats), [chats, chatsLoading])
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
  const desktopCollapsed = useRef(false)

  const setSidebarCollapsed = (next: boolean) => {
    if (!mobile) desktopCollapsed.current = next
    setCollapsed(next)
  }

  const selectFromSidebar = (action: () => void) => {
    action()
    if (mobile) setCollapsed(true)
  }

  const updateSidebarWidth = (width: number) => {
    setSidebarWidth(clampSidebarWidth(width))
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
      resizeStart.current.width + event.clientX - resizeStart.current.pointerX,
    )
    liveResizeWidth.current = nextWidth
    sidebarRef.current?.style.setProperty('width', `${nextWidth}px`)
  }

  const handleResizeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (collapsed) return

    const step = event.shiftKey ? 48 : 16
    if (event.key === 'ArrowLeft') updateSidebarWidth(sidebarWidth - step)
    else if (event.key === 'ArrowRight') updateSidebarWidth(sidebarWidth + step)
    else if (event.key === 'Home') updateSidebarWidth(SIDEBAR_MIN_WIDTH)
    else if (event.key === 'End') updateSidebarWidth(availableSidebarMaxWidth())
    else return

    event.preventDefault()
  }

  useEffect(() => {
    window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(sidebarWidth))
  }, [sidebarWidth])

  useEffect(() => {
    const handleWindowResize = () => setSidebarWidth(current => clampSidebarWidth(current))
    window.addEventListener('resize', handleWindowResize)
    return () => window.removeEventListener('resize', handleWindowResize)
  }, [])

  useEffect(() => {
    const media = window.matchMedia(MOBILE_SIDEBAR_QUERY)
    const handleMobileChange = (event: MediaQueryListEvent | MediaQueryList) => {
      const nextMobile = event.matches
      setMobile(previousMobile => {
        if (nextMobile && !previousMobile) {
          setCollapsed(current => {
            desktopCollapsed.current = current
            return true
          })
        } else if (!nextMobile && previousMobile) {
          setCollapsed(desktopCollapsed.current)
        }
        return nextMobile
      })
    }
    handleMobileChange(media)
    media.addEventListener('change', handleMobileChange)
    return () => media.removeEventListener('change', handleMobileChange)
  }, [])

  useEffect(() => {
    if (!mobile || collapsed) return
    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setCollapsed(true)
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [collapsed, mobile])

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
      {mobile && (
        <button
          type="button"
          aria-label="Close sidebar"
          aria-hidden={collapsed}
          tabIndex={collapsed ? -1 : 0}
          className={cn(
            'absolute inset-0 z-20 cursor-default bg-black/45 backdrop-blur-[1px] transition-opacity duration-300 ease-out motion-reduce:transition-none',
            collapsed ? 'pointer-events-none opacity-0' : 'opacity-100',
          )}
          onClick={() => setCollapsed(true)}
        />
      )}

      {mobile && collapsed && (
        <IconButton
          label="Open sidebar"
          variant="ghost"
          onClick={() => setCollapsed(false)}
          className={cn(mobileSidebarToggleButtonClassName, 'absolute left-2 top-2 z-30')}
        >
          <Menu size={18} />
        </IconButton>
      )}

      <div
        ref={sidebarRef}
        data-navigation-sidebar
        className={cn(
          'h-full flex-shrink-0',
          mobile ? 'absolute inset-y-0 left-0 z-30' : 'relative z-[1]',
        )}
        style={mobile ? {
          // On phones the drawer keeps its width and slides; shrinking it
          // would squeeze its content while it closes. It hides only once
          // the slide has finished.
          paddingTop: 'var(--desktop-sidebar-top-inset, 0px)',
          width: `min(${sidebarWidth}px, calc(100vw - 3rem))`,
          transform: collapsed ? 'translateX(-100%)' : 'translateX(0)',
          visibility: collapsed ? 'hidden' : 'visible',
          transition: reduceMotion
            ? 'none'
            : collapsed
              ? 'transform 300ms cubic-bezier(0.32,0.72,0,1), visibility 0s linear 300ms'
              : 'transform 300ms cubic-bezier(0.32,0.72,0,1), visibility 0s',
        } : {
          // macOS draws its window buttons over the top-left corner; start below them.
          paddingTop: 'var(--desktop-sidebar-top-inset, 0px)',
          width: collapsed ? SIDEBAR_COLLAPSED_WIDTH : sidebarWidth,
          transition: isResizing
            ? 'none'
            : 'width 260ms cubic-bezier(0.4,0,0.2,1)',
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 transition-opacity duration-300 ease-out"
          style={{
            boxShadow: 'var(--shadow-sidebar)',
            opacity: overShader ? 1 : 0,
          }}
        />
        <motion.aside
          initial={reduceMotion ? false : { opacity: 0, x: -14 }}
          animate={{ opacity: 1, x: 0 }}
          transition={reduceMotion
            ? { duration: 0 }
            : { duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          className={cn(
            'relative z-10 flex h-full w-full flex-col overflow-hidden ui-border-sidebar',
            mobile && collapsed && 'pointer-events-none',
          )}
          style={{ background: 'var(--color-surface-sidebar)' }}
        >

        {!collapsed && !mobile && (
          <div
            role="separator"
            aria-label="Resize sidebar"
            aria-orientation="vertical"
            aria-valuemin={SIDEBAR_MIN_WIDTH}
            aria-valuemax={availableSidebarMaxWidth()}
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

        {/* ── Header — fixed h-16 so nav buttons never shift ── */}
        {rail ? (
          <div className="px-2 h-16 flex items-center flex-shrink-0">
            <IconButton
              label="Expand sidebar"
              variant="ghost"
              onClick={() => {
                setShowExpandHint(false)
                setSidebarCollapsed(false)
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
                    <PanelLeft size={14} />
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
          <div className="flex items-center justify-between h-16 pl-4 pr-3 flex-shrink-0">
            <Button
              variant="ghost"
              onClick={onBrandSelect ? () => selectFromSidebar(onBrandSelect) : undefined}
              disabled={!onBrandSelect}
              className="h-auto min-w-0 items-center justify-start gap-2 overflow-hidden border-0 p-0 text-left hover:!bg-transparent disabled:pointer-events-none disabled:opacity-100"
              aria-label={`${brandLabel} workspace`}
            >
              <NebulaMark />
              <span className="nubols-wordmark font-semibold tracking-tight select-none whitespace-nowrap">
                {brandLabel}
              </span>
            </Button>
            <IconButton
              label="Collapse sidebar"
              variant="ghost"
              size="small"
              onClick={() => {
                setShowExpandHint(true)
                setSidebarCollapsed(true)
              }}
              className="text-[var(--color-text-subtle)] hover:!bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]"
            >
              <PanelLeft size={14} />
            </IconButton>
          </div>
        )}

        {/* ── Nav buttons ── */}
        <div className="flex flex-col gap-0.5 px-2 pb-3 flex-shrink-0">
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
        </div>

        {/* ── Sessions list (expanded only) ── */}
        {!rail ? (
          <ScrollArea className="flex-1 px-2 pb-2">
              <p className="sticky top-0 z-10 bg-[var(--color-surface-sidebar)] px-3 py-1.5 text-[10px] font-semibold text-white/35 uppercase tracking-widest select-none">
              Sessions
            </p>

            <SkeletonWhen loading={chatsLoading} label="Loading sessions">
            <div className="w-0 min-w-full space-y-1">
              {groupedChats.map((group, groupIndex) => {
                const closed = closedProjects.has(group.key)
                return (
                  <motion.section
                    key={group.key}
                    initial={reduceMotion ? false : { opacity: 0, y: -5 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reduceMotion ? { duration: 0 } : { duration: 0.22, delay: groupIndex * 0.025 }}
                  >
                    <div // The gap below and the section gap above (space-y-1) both hover this header.
                    className="group/project hit-gap mb-0.5 flex h-9 w-full items-center rounded-xl transition-colors hover:bg-white/[0.04] hover:duration-0 [--gap-above:0.25rem] [--gap:0.125rem]">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            onClick={() => setClosedProjects(current => {
                              const next = new Set(current)
                              if (next.has(group.key)) next.delete(group.key)
                              else next.add(group.key)
                              return next
                            })}
                            aria-expanded={!closed}
                            className="h-full min-w-0 flex-1 items-center justify-start gap-2 rounded-xl px-2.5 py-0 text-left text-[12px] text-white/70 hover:bg-transparent hover:text-white/90"
                          >
                            {closed
                              ? <Folder size={13} className="shrink-0 text-white/45" />
                              : <FolderOpen size={13} className="shrink-0 text-white/45" />}
                            <span className="truncate">{group.label}</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="top" align="start">{group.path}</TooltipContent>
                      </Tooltip>

                      <div className={cn(
                        'mr-2 flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover/project:opacity-100 group-hover/project:duration-0',
                        confirmProject === group.key && 'opacity-100',
                      )}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <IconButton
                              label={`New session in ${group.label}`}
                              variant="ghost"
                              size="compact"
                              onClick={event => {
                                event.stopPropagation()
                                selectFromSidebar(() => onNewInProject(group.key === '__workspace__' ? '.' : group.path))
                              }}
                              className="h-5 w-5 p-0 text-white/35"
                            >
                              <SquarePen size={12} />
                            </IconButton>
                          </TooltipTrigger>
                          <TooltipContent>New session here</TooltipContent>
                        </Tooltip>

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
                                  <Trash2 size={12} className="transition-colors group-hover/delete:text-[var(--color-status-danger)]" />
                                </IconButton>
                              </PopoverTrigger>
                            </TooltipTrigger>
                            <TooltipContent>Delete project sessions</TooltipContent>
                          </Tooltip>
                          <PopoverContent side="right" align="center" sideOffset={8} className="w-44 min-w-0" onOpenAutoFocus={event => event.preventDefault()}>
                            <div className="space-y-3 px-1 py-0.5">
                              <div>
                                <p className="text-[12px] font-semibold text-white/90">Delete project sessions?</p>
                                <p className="mt-1 text-[11px] leading-relaxed text-white/45">
                                  Removes all {group.chats.length} chat {group.chats.length === 1 ? 'history' : 'histories'} in {group.label}.
                                  The folder and agent definitions are not affected.
                                </p>
                              </div>
                              <div className="flex gap-2">
                                <Button
                                  variant="ghost"
                                  size="compact"
                                  onClick={event => { event.stopPropagation(); setConfirmProject(null) }}
                                  className="flex-1 text-[11px]"
                                >
                                  Cancel
                                </Button>
                                <Button
                                  variant="danger"
                                  size="compact"
                                  onClick={event => {
                                    event.stopPropagation()
                                    setConfirmProject(null)
                                    void onDeleteProject(group.chats.map(chat => chat.name))
                                      .catch(() => setConfirmProject(group.key))
                                  }}
                                  className="flex-1 bg-[var(--color-status-danger-surface)] text-[11px]"
                                >
                                  Delete
                                </Button>
                              </div>
                            </div>
                          </PopoverContent>
                        </Popover>
                      </div>
                    </div>

                    <AnimatePresence initial={false}>
                      {!closed && (
                        <motion.div
                          key="sessions"
                          initial={reduceMotion ? false : { height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
                          className="overflow-hidden"
                        >
                          {group.chats.map((chat, index) => (
                            <motion.div
                              key={chat.name}
                              initial={reduceMotion ? false : { opacity: 0, y: -5 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={reduceMotion ? { duration: 0 } : { duration: 0.2, delay: index * 0.02 }}
                              // Subagent connectors reach into the gap so their lines stay continuous.
                              // Padding, not margin, so the row's gap hit area stays inside the clip.
                              style={{ overflow: (chat.depth ?? 0) > 0 ? 'visible' : 'hidden', paddingBottom: 2 }}
                            >
                              <SessionItem
                                chat={chat}
                                treeGuides={treeGuides(chat, group.chats)}
                                grouped
                                initialConfirmOpen={chat.name === initialDeleteChat}
                                active={chat.name === activeChat}
                                onSelect={() => selectFromSidebar(() => onSelect(chat.name))}
                                onDelete={() => onDelete(chat.name)}
                                onToggleHooks={() => onToggleHooks(chat.name, !chat.hooks_paused)}
                                onRename={onRename && (title => onRename(chat.name, title))}
                                onPin={onPin && (pinned => onPin(chat.name, pinned))}
                              />
                            </motion.div>
                          ))}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.section>
                )
              })}
            </div>
            </SkeletonWhen>
          </ScrollArea>
        ) : (
          <div className="flex-1" />
        )}

        {/* ── Footer ── */}
        <div
          // Phones with rounded corners and a home indicator: keep the footer above them.
          className="px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex-shrink-0"
          style={{ borderTop: '1px solid var(--color-border-default)' }}
        >
          {footerIdentityMenuItems.length > 0 ? <Popover open={identityMenuOpen} onOpenChange={setIdentityMenuOpen}>
            <Tooltip>
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>
                  <Button variant="ghost" className={cn(
                    'min-w-0 items-center gap-2.5 border-0 text-left',
                    rail
                      ? 'ml-0.5 h-9 w-9 p-0'
                      : 'h-9 w-full justify-start px-2 py-0',
                  )}>
                    <div className="flex h-6 w-6 min-w-[24px] flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500/70 to-indigo-600/70">
                      <span className="text-[10px] font-semibold text-white leading-none">{identityInitial.slice(0, 1).toUpperCase()}</span>
                    </div>
                    {!rail && (
                      <span className="min-w-0 flex-1 truncate text-[13px] text-white/65">{identityLabel}</span>
                    )}
                  </Button>
                </PopoverTrigger>
              </TooltipTrigger>
              {rail && <TooltipContent side="right">{identityLabel}</TooltipContent>}
            </Tooltip>
            <PopoverContent side={rail ? 'right' : 'top'} align="start" sideOffset={8} className="w-56 p-1.5">
              <div className="mb-1 border-b border-[var(--color-border-subtle)] px-2 py-2">
                <p className="truncate text-[12px] font-medium text-white/80">{identityLabel}</p>
              </div>
              <HoverMenu
                items={footerIdentityMenuItems}
                onDone={() => {
                  setIdentityMenuOpen(false)
                  if (mobile) setCollapsed(true)
                }}
              />
            </PopoverContent>
          </Popover> : (
            <Tooltip>
              <TooltipTrigger asChild>
                <div className={cn(
                  'flex min-w-0 items-center gap-2.5 rounded-xl transition-colors duration-150',
                  rail ? 'ml-0.5 h-9 w-9 justify-center' : 'h-9 w-full px-2',
                )}>
                  <div className="flex h-6 w-6 min-w-[24px] flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500/70 to-indigo-600/70">
                    <span className="text-[10px] font-semibold text-white leading-none">{identityInitial.slice(0, 1).toUpperCase()}</span>
                  </div>
                  {!rail && <span className="min-w-0 flex-1 truncate text-[13px] text-white/65">{identityLabel}</span>}
                </div>
              </TooltipTrigger>
              {rail && <TooltipContent side="right">{identityLabel}</TooltipContent>}
            </Tooltip>
          )}
        </div>

        </motion.aside>
      </div>
    </TooltipProvider>
  )
}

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
        'hit-gap ml-0.5 h-9 items-center justify-start gap-0 border-0 p-0 [--gap:0.125rem]',
        collapsed ? 'w-9' : 'w-[calc(100%-0.125rem)]',
        active
          ? 'bg-[var(--color-surface-selected)] text-[var(--color-text-primary)]'
          : 'text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]',
      )}
    >
      <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center">{icon}</span>
      <span
        className="flex h-9 items-center overflow-hidden whitespace-nowrap transition-all duration-[260ms] ease-[cubic-bezier(0.4,0,0.2,1)]"
        style={{
          maxWidth: collapsed ? 0 : 160,
          opacity: collapsed ? 0 : 1,
        }}
      >
        <span className="-translate-y-px text-[13px] font-medium leading-none">{label}</span>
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

function formatChatName(chatName: string): string {
  return chatName
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, char => char.toUpperCase())
}

function isGeneratedChatName(chatName: string): boolean {
  return /^chat-\d{13}-[a-f0-9]{8}$/i.test(chatName) ||
    /^\d{4}-\d{2}-\d{2}-\d{6}$/.test(chatName)
}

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
    <span aria-hidden="true" className="relative mr-1.5 flex h-9 shrink-0 self-stretch">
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
  const viewportRef = useRef<HTMLSpanElement>(null)
  const contentRef = useRef<HTMLSpanElement>(null)
  const [overflowing, setOverflowing] = useState(false)
  const formattedName = displayChatTitle(name)

  useEffect(() => {
    const viewport = viewportRef.current
    const content = contentRef.current
    if (!viewport || !content) return

    const updateOverflow = () => {
      const nextOverflowing = content.scrollWidth > viewport.clientWidth + 1
      const loopDistance = content.scrollWidth + 20
      setOverflowing(nextOverflowing)
      viewport.style.setProperty('--session-loop-offset', `${-loopDistance}px`)
      viewport.style.setProperty(
        '--session-scroll-duration',
        `${Math.max(4.2, loopDistance / 28).toFixed(2)}s`,
      )
    }

    updateOverflow()
    const observer = new ResizeObserver(updateOverflow)
    observer.observe(viewport)
    observer.observe(content)
    return () => observer.disconnect()
  }, [name])

  return (
    <span
      ref={viewportRef}
      className={cn(
        'session-name-viewport min-w-0 flex-1 overflow-hidden text-[13px] font-medium',
        isSubagent && 'text-white/45',
      )}
      data-overflow={overflowing ? 'true' : 'false'}
    >
      <span className="session-name-track">
        <span ref={contentRef} className="session-name-copy">
          {formattedName}
        </span>
        {overflowing && (
          <span aria-hidden="true" className="session-name-copy">
            {formattedName}
          </span>
        )}
      </span>
    </span>
  )
}

function needsInput(chat: ChatSession): boolean {
  return chat.run?.status === 'needs_input' ||
    Boolean(chat.run?.input_prompt) ||
    Boolean(chat.run?.input_options?.length)
}

function RunIndicator({ chat, onSelect }: { chat: ChatSession; onSelect: () => void }) {
  if (!chat.run) return null

  const waitingForInput = needsInput(chat)
  const label = waitingForInput
    ? 'Needs input'
    : chat.run.status === 'cancelling' ? 'Stopping' : 'Thinking'

  return (
    <span className="relative ml-1.5 h-5 w-[13px] shrink-0">
      <Tooltip>
        <TooltipTrigger asChild>
          <IconButton
            label={label}
            variant="ghost"
            size="compact"
            className={cn(
              'absolute left-1/2 top-0 h-5 w-5 -translate-x-1/2 p-0 text-[10px] leading-none hover:bg-amber-400/10 hover:text-amber-200',
              waitingForInput ? 'text-amber-300/90' : 'text-sky-300/85',
            )}
            onClick={e => {
              e.stopPropagation()
              onSelect()
            }}
          >
            {waitingForInput
              ? <span aria-hidden="true">✵</span>
              : <span className="run-spinner" aria-hidden="true" />}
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
    <span className="relative ml-1.5 h-5 w-[13px] shrink-0">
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
            className="absolute left-1/2 top-0 h-5 w-5 -translate-x-1/2 p-0 text-[var(--color-status-info)] hover:bg-[var(--color-status-info-surface)] hover:text-[var(--color-status-info-strong)]"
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

function SessionItem({
  chat, treeGuides = [], active, grouped = false, initialConfirmOpen, onSelect, onDelete, onToggleHooks, onRename, onPin,
}: {
  chat: ChatSession
  treeGuides?: boolean[]
  active: boolean
  grouped?: boolean
  initialConfirmOpen: boolean
  onSelect: () => void
  onDelete: () => Promise<void>
  onToggleHooks: () => Promise<void>
  onRename?: (title: string) => Promise<void>
  onPin?: (pinned: boolean) => Promise<void>
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(initialConfirmOpen)
  const [renaming, setRenaming] = useState(false)
  const label = chat.agent?.toLowerCase() === 'default' ? '' : (chat.agent ?? '')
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
      onSelect: () => { void onPin(!pinned).catch(() => {}) },
    }] : []),
    ...(onRename ? [{
      label: 'Rename',
      icon: <Pencil size={14} />,
      onSelect: () => setRenaming(true),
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
      onClick={renaming ? undefined : onSelect}
      className={cn(
        'session-row hit-gap group flex items-center w-full h-9 rounded-xl transition-colors duration-150 hover:duration-0 [--gap:2px]',
        renaming ? 'cursor-text' : 'cursor-pointer',
        grouped ? 'pl-2.5 pr-2' : 'px-3',
        active || open || renaming
          ? 'bg-white/[0.06] text-white'
          : 'text-white/55 hover:text-white/90 hover:bg-white/[0.06]',
      )}
    >
      <span className="flex min-w-0 flex-1 items-center text-left">
        {(chat.depth ?? 0) > 0 && (
          <TreeConnector depth={chat.depth ?? 0} last={Boolean(chat.last_child)} guides={treeGuides} />
        )}
        {renaming && onRename
          ? <RenameField
              initial={displayChatTitle(displayName)}
              onDone={async title => {
                if (title && title !== displayChatTitle(displayName)) await onRename(title)
                setRenaming(false)
              }}
              onCancel={() => setRenaming(false)}
            />
          : <SessionName name={displayName} isSubagent={isSubagent} />}
      </span>
      {label && !renaming && (
        <span className={cn(
          'text-[11px] text-white/30 ml-2 flex-shrink-0 group-hover:hidden',
          open && 'hidden',
        )}>
          {formatChatName(label)}
        </span>
      )}
      {chat.run
        ? <RunIndicator chat={chat} onSelect={onSelect} />
        : chat.has_hooks
          ? <HookIndicator chat={chat} onToggleHooks={onToggleHooks} />
          : null}
      {pinned && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="ml-1.5 flex h-5 w-[13px] shrink-0 items-center justify-center text-white/40" aria-label="Pinned">
              <Pin size={11} />
            </span>
          </TooltipTrigger>
          <TooltipContent>Pinned</TooltipContent>
        </Tooltip>
      )}
      {!renaming && (
        <span className={cn(
          'ml-0 flex w-0 shrink-0 overflow-hidden opacity-0 transition-[width,margin,opacity] duration-150 group-hover:ml-1.5 group-hover:w-5 group-hover:opacity-100 group-hover:duration-0',
          open && 'ml-1.5 w-5 opacity-100',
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
              side="right"
              align="start"
              sideOffset={8}
              className={cn('min-w-0', confirmOpen ? 'w-44' : 'w-44 p-1.5')}
              onOpenAutoFocus={e => e.preventDefault()}
              onClick={e => e.stopPropagation()}
            >
              {confirmOpen ? (
                <div className="space-y-3 px-1 py-0.5">
                  <div>
                    <p className="text-[12px] font-semibold text-white/90">Delete session?</p>
                    <p className="text-[11px] text-white/45 mt-1 leading-relaxed">
                      Removes the chat history and its agent config link.
                      The agent definition itself is not affected.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="ghost"
                      size="compact"
                      onClick={e => { e.stopPropagation(); setConfirmOpen(false) }}
                      className="flex-1 text-[11px]"
                    >
                      Cancel
                    </Button>
                    <Button
                      variant="danger"
                      size="compact"
                      onClick={e => {
                        e.stopPropagation()
                        setConfirmOpen(false)
                        void onDelete().catch(() => setConfirmOpen(true))
                      }}
                      className="flex-1 bg-[var(--color-status-danger-surface)] text-[11px]"
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              ) : (
                <HoverMenu items={menuItems} onDone={() => setMenuOpen(false)} />
              )}
            </PopoverContent>
          </Popover>
        </span>
      )}
    </div>
  )
}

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
      onClick={event => event.stopPropagation()}
      onKeyDown={event => {
        event.stopPropagation()
        if (event.key === 'Enter') save()
        if (event.key === 'Escape') { finished.current = true; onCancel() }
      }}
      onBlur={save}
      className="h-6 min-w-0 flex-1 rounded-md border border-white/15 bg-white/[0.04] px-1.5 text-[13px] text-white outline-none focus:border-white/30"
    />
  )
}
