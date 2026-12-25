import { OverflowText } from '../ui/overflow-text'
import { Skeleton, SkeletonWhen } from '#nubols/components/ui/skeleton'
import { PLACEHOLDER_CHANGES, PLACEHOLDER_CODE, PLACEHOLDER_FILES } from '#nubols/lib/placeholders'
import { useLayoutEffect, lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Tree, type NodeRendererProps, type TreeApi } from 'react-arborist'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  Check, ChevronDown, ChevronRight, Eye, File, FileCode2, Folder,
  History, LoaderCircle, PanelRightClose, PanelRightOpen, Pencil, Redo2, RefreshCw, Save, Undo2, WrapText,
} from 'lucide-react'
import { createElement as createSyntaxElement, type createElementProps } from 'react-syntax-highlighter'
import { refractor } from 'refractor/all'
import { SearchField } from '#nubols/components/ui/search-field'
import { ScrollArea } from '#nubols/components/ui/scroll-area'
import { Tabs, TabsList } from '#nubols/components/ui/tabs'
import { WorkspaceTab } from '#nubols/components/ui/workspace-tab'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '#nubols/components/ui/tooltip'
import { Popover, PopoverContent, PopoverTrigger } from '#nubols/components/ui/popover'
import { useEdgeFade } from '#nubols/hooks/useEdgeFade'
import { cn } from '#nubols/lib/utils'
import { menuItemVariants } from '../ui/floating-variants'
import { chooseOption } from '../ui/selection'
import { headingSlug, keepFileLinks, type FileOpenRequest } from '#nubols/lib/fileLinks'
import { isImagePath, onWorkspaceRename, renamedPath } from '#nubols/lib/workspaceFiles'
import { useWorkspaceImage } from '#nubols/hooks/useWorkspaceImage'
import { openExternalLink } from '#nubols/lib/externalLink'
import { useStoredState } from '#nubols/hooks/useStoredState'
import { DEFAULT_WORKSPACE_ROOT, initialWorkspaceDirectory, resolveWorkspaceDirectory, workspaceFileLink, type ResolvedWorkspaceDirectory } from '#nubols/lib/workspacePath'
import { useThemePreference } from '#nubols/theme/theme'
import {
  fetchSystemPrompt, fetchWorkspaceChange, fetchWorkspaceChanges, fetchWorkspaceFile,
  fetchWorkspaceFiles, mutateWorkspaceChange, saveWorkspaceFile,
  type SystemPromptPayload, type WorkspaceChange, type WorkspaceFileContent,
  type WorkspaceFileEntry,
} from '#nubols/lib/api'
import { parseUnifiedDiff } from '#nubols/lib/toolPresentation'
import { splitSyntaxNodesAtLineBreaks } from '#nubols/lib/workspaceSyntax'
import { prismSyntaxStyle, codeTypography } from '#nubols/lib/syntaxTheme'
import { DiffCodeContent } from '../ui/DiffCodeContent'
import { WorkspaceCodeEditor } from './WorkspaceCodeEditor'
import { ALL_REVIEW_TURNS, LATEST_REVIEW_TURN, changesForReviewTurn, groupReviewChangesByTurn, reviewTurnOptions, reviewTurnSelectionForChange, type ReviewTurnOption } from '#nubols/lib/reviewTurns'
import type { ReviewChangeSelectionRequest } from '#nubols/lib/turnWorkspaceChanges'
import { changeTree, type ChangeFolder } from '#nubols/lib/changeTree'

const FileIcon = lazy(() => import('@react-symbols/icons/utils').then(module => ({ default: module.FileIcon })))
const explorerLayoutStyle = { '--workbench-explorer-width': 'min(18rem, max(0px, calc(100% - var(--workbench-content-reserve, 7rem))))' } as CSSProperties

// The list slides in at its full width: widening it instead would resize its
// rows on every frame, with the scrollbar trailing behind.
const explorerClassName = 'absolute inset-y-0 right-0 z-20 w-[var(--workbench-explorer-width)] overflow-hidden border-l border-[var(--color-border-subtle)] bg-[var(--color-surface-sidebar)] shadow-[var(--shadow-sidebar-right)] transition-[translate,opacity] duration-300 ease-in-out motion-reduce:transition-none'

const decodeLink = (value: string) => { try { return decodeURIComponent(value) } catch { return value } }

function FileAction({ label, onClick, disabled, pressed, children }: { label: string; onClick?: () => void; disabled?: boolean; pressed?: boolean; children: ReactNode }) {
  return <Tooltip>
    <TooltipTrigger asChild><span className="inline-flex shrink-0">
      <button type="button" aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}
        className="grid aria-pressed:bg-[var(--color-surface-selected)] size-(--control-height-md) place-items-center rounded text-[var(--color-text-primary)] hover:bg-[var(--color-surface-hover)] disabled:opacity-40">{children}</button>
    </span></TooltipTrigger>
    <TooltipContent side="bottom">{label}</TooltipContent>
  </Tooltip>
}

/**
 * The row above the files or the diff. Its 36px buttons have the same 4px above,
 * below and at the panel's edge, which puts them under the desktop app's 44px
 * window buttons. The line is drawn inside the row, so it adds no height.
 */
function PanelHeader({ children }: { children: ReactNode }) {
  return <TooltipProvider delayDuration={400}>
    <div data-panel-header className="relative flex h-(--control-height-lg) shrink-0 items-center gap-2 pl-3 pr-1 after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-[var(--color-border-subtle)]">{children}</div>
  </TooltipProvider>
}

function PanelHeaderButton({ label, expanded, onClick, className, children }: { label: string; expanded?: boolean; onClick: () => void; className?: string; children: ReactNode }) {
  return <Tooltip>
    <TooltipTrigger asChild>
      <button type="button" aria-label={label} aria-expanded={expanded} onClick={onClick}
        className={cn('grid size-(--control-height-md) shrink-0 place-items-center rounded-md text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring-color)]', className)}>{children}</button>
    </TooltipTrigger>
    <TooltipContent side="bottom">{label}</TooltipContent>
  </Tooltip>
}

/** "Select a file…": while the list is hidden, "Select" opens it. */
function SelectPrompt({ rest, listOpen, onOpenList }: { rest: string; listOpen: boolean; onOpenList: () => void }) {
  return <p>{listOpen ? 'Select' : <button type="button" onClick={onOpenList}
    className="cursor-pointer rounded-sm text-[var(--color-text-primary)] underline underline-offset-2 outline-none hover:no-underline focus-visible:ring-1 focus-visible:ring-[var(--focus-ring-color)]">Select</button>} {rest}</p>
}

export type { WorkbenchView } from '#nubols/components/workspace/WorkbenchMenu'
import type { WorkbenchView } from '#nubols/components/workspace/WorkbenchMenu'

export const WorkspaceWorkbench = memo(function WorkspaceWorkbench({
  view,
  active,
  chatName,
  reviewRevision,
  cwd,
  workspaceRoot,
  terminalContent,
  reviewSelectionRequest,
  onReviewSelectionHandled,
  fileOpenRequest,
  onClose,
}: {
  view: WorkbenchView
  active: boolean
  chatName: string
  reviewRevision?: string
  cwd?: string
  workspaceRoot?: string
  terminalContent?: ReactNode | ((controls: { close: () => void; active: boolean }) => ReactNode)
  reviewSelectionRequest?: ReviewChangeSelectionRequest | null
  onReviewSelectionHandled?: (requestId: number) => void
  /** A workspace file to open, such as one linked in a reply; a new id opens it again. */
  fileOpenRequest?: FileOpenRequest | null
  onClose: () => void
}) {
  return (
    <div className="relative flex h-full min-w-0 flex-1 overflow-hidden bg-[var(--color-surface-sidebar)] text-[var(--color-text-primary)]">
        {view === 'system-prompt' && <SystemPromptView key={chatName} chatName={chatName} />}
        {view === 'review' && <ReviewView key={chatName} chatName={chatName} workspaceRoot={workspaceRoot} active={active} reviewRevision={reviewRevision} selectionRequest={reviewSelectionRequest} onSelectionHandled={onReviewSelectionHandled} />}
        {view === 'files' && <FilesView key={workspaceRoot || DEFAULT_WORKSPACE_ROOT} cwd={cwd} workspaceRoot={workspaceRoot} active={active} refreshRevision={reviewRevision} openRequest={fileOpenRequest} />}
        {terminalContent && (
          <div className={cn('absolute inset-0 min-h-0 min-w-0', view === 'terminal' ? 'flex' : 'hidden')}>
            <div className="flex h-full min-h-0 min-w-0 flex-1">
              {typeof terminalContent === 'function' ? terminalContent({ close: onClose, active: active && view === 'terminal' }) : terminalContent}
            </div>
          </div>
        )}
        {view === 'terminal' && !terminalContent && (
          <div className="flex min-w-0 flex-1 items-center justify-center p-4 text-center text-sm text-[var(--color-text-muted)]"><p className="max-w-xs">Terminal is not available in this runtime.</p></div>
        )}
    </div>
  )
})

function SystemPromptView({ chatName }: { chatName: string }) {
  const [payload, setPayload] = useState<SystemPromptPayload | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let active = true
    if (!chatName) return () => { active = false }
    void fetchSystemPrompt(chatName)
      .then(result => { if (active) setPayload(result) })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : String(reason)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [chatName])

  if (!chatName) return <WorkbenchEmpty>No active chat to inspect yet.</WorkbenchEmpty>
  if (loading) return <WorkbenchLoading label="Loading system prompt" />
  if (error) return <WorkbenchError error={error} />
  if (!payload) return null
  return (
    <ScrollArea className="min-h-0 flex-1" viewportClassName="!overflow-x-auto">
      <NumberedCodeContent content={payload.system_prompt} language="markdown" />
      {/* The tools follow the prompt, laid out the same, after a dividing line. */}
      <section className="border-t border-[var(--color-border-subtle)]">
        <NumberedCodeContent content={JSON.stringify(payload.tools, null, 2)} language="json" />
      </section>
    </ScrollArea>
  )
}

function ReviewView({ chatName, workspaceRoot, active, reviewRevision, selectionRequest, onSelectionHandled }: {
  chatName: string
  workspaceRoot?: string
  active: boolean
  reviewRevision?: string
  selectionRequest?: ReviewChangeSelectionRequest | null
  onSelectionHandled?: (requestId: number) => void
}) {
  const reduceMotion = useReducedMotion()
  const [changes, setChanges] = useState<WorkspaceChange[]>([])
  const [selectedTurnId, setSelectedTurnId] = useState(LATEST_REVIEW_TURN)
  const [selectedId, setSelectedId] = useState('')
  const [selected, setSelected] = useState<WorkspaceChange | null>(null)
  const [openIds, setOpenIds] = useState<string[]>([])
  const [filter, setFilter] = useState('')
  const [explorerOpen, setExplorerOpen] = useState(true)
  const [collapsedFolders, setCollapsedFolders] = useState<ReadonlySet<string>>(() => new Set())
  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [changing, setChanging] = useState(false)
  const [error, setError] = useState('')
  const turnSelectionMadeRef = useRef(false)
  const [handledSelectionRequest, setHandledSelectionRequest] = useState(0)

  const turnGroups = useMemo(() => groupReviewChangesByTurn(changes), [changes])
  const turnOptions = useMemo(() => reviewTurnOptions(turnGroups, changes.length), [turnGroups, changes.length])
  const turnChanges = useMemo(
    () => changesForReviewTurn(changes, turnGroups, selectedTurnId),
    [changes, turnGroups, selectedTurnId],
  )
  const selectedChange = selected?.id === selectedId
    ? selected
    : changes.find(change => change.id === selectedId) ?? null
  const selectedTurnOption = turnOptions.find(option => option.value === selectedTurnId)
  const turnPlaceholder = loading ? 'Loading turns…' : 'No changes yet'
  const diff = useMemo(() => parseUnifiedDiff(selectedChange?.patch ?? ''), [selectedChange?.patch])

  const requestedChange = selectionRequest?.chatName === chatName
    && selectionRequest.requestId > handledSelectionRequest
    ? changes.find(change => change.id === selectionRequest.changeId) : undefined
  const requestedTurn = requestedChange ? reviewTurnSelectionForChange(turnGroups, requestedChange.id) : null
  if (requestedChange && requestedTurn && selectionRequest) {
    setHandledSelectionRequest(selectionRequest.requestId)
    setSelectedTurnId(requestedTurn)
    setOpenIds([requestedChange.id])
    setSelectedId(requestedChange.id)
    setSelected(requestedChange)
    setFilter('')
    setExplorerOpen(true)
  } else {
    if (selectedTurnId !== LATEST_REVIEW_TURN && selectedTurnId !== ALL_REVIEW_TURNS &&
        !turnGroups.some(group => group.id === selectedTurnId)) setSelectedTurnId(LATEST_REVIEW_TURN)
    const validIds = new Set(turnChanges.map(change => change.id))
    if (openIds.some(id => !validIds.has(id))) setOpenIds(openIds.filter(id => validIds.has(id)))
    if (selectedId && !validIds.has(selectedId)) setSelectedId('')
  }

  useEffect(() => {
    if (!selectionRequest || selectionRequest.requestId !== handledSelectionRequest) return
    turnSelectionMadeRef.current = true
    onSelectionHandled?.(handledSelectionRequest)
  }, [selectionRequest, handledSelectionRequest, onSelectionHandled])

  useEffect(() => {
    let current = true
    let request = 0
    if (!chatName || !active) return () => { current = false }
    const load = () => {
      const currentRequest = ++request
      void fetchWorkspaceChanges(chatName)
      .then(next => {
        if (!current || currentRequest !== request) return
        setChanges(next)
        setError('')
        if (!turnSelectionMadeRef.current) {
          const latest = groupReviewChangesByTurn(next)[0]?.changes ?? []
          const first = latest[0]
          setSelectedId(current => latest.some(change => change.id === current)
            ? current : first?.id ?? '')
          setOpenIds(current => current.some(id => latest.some(change => change.id === id))
            ? current : first ? [first.id] : [])
          if (first) setSelected(current => latest.some(change => change.id === current?.id) ? current : first)
        }
      })
      .catch(reason => { if (current && currentRequest === request) setError(reason instanceof Error ? reason.message : String(reason)) })
      .finally(() => { if (current && currentRequest === request) setLoading(false) })
    }
    load()
    // The abort UI completes before the runtime has necessarily finished
    // recording the last edit. Retry once without polling during streaming.
    const retry = reviewRevision?.split('|')[0].endsWith(':stopped') ? window.setTimeout(load, 600) : null
    return () => { current = false; if (retry !== null) window.clearTimeout(retry) }
  }, [chatName, reviewRevision, active])
  const [previousDetail, setPreviousDetail] = useState({ selectedId, changes })
  if (previousDetail.selectedId !== selectedId || previousDetail.changes !== changes) {
    setPreviousDetail({ selectedId, changes })
    // A refreshed list (another edit landed) keeps the diff on screen while
    // its detail reloads in the background; only a different file shows the
    // loading state.
    const keep = previousDetail.selectedId === selectedId && selected?.id === selectedId && selected.patch !== undefined
    if (!keep) {
      setDetailLoading(Boolean(selectedId))
      setSelected(changes.find(change => change.id === selectedId) ?? null)
    }
  }
  useEffect(() => {
    if (!selectedId) return
    let active = true
    void fetchWorkspaceChange(selectedId)
      .then(change => { if (active && change?.id === selectedId) setSelected(change) })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : String(reason)) })
      .finally(() => { if (active) setDetailLoading(false) })
    return () => { active = false }
  }, [selectedId, changes])

  const openChange = (id: string) => {
    setOpenIds(current => current.includes(id) ? current : [...current, id])
    // The list entry has no patch; the detail fetch fills it in. Clicking the
    // open file again changes nothing, so keep the detail already loaded
    // rather than replace it with the patch-less entry.
    if (id === selectedId) return
    setSelectedId(id)
    setSelected(changes.find(change => change.id === id) ?? null)
  }

  const closeChange = (id: string) => {
    const index = openIds.indexOf(id)
    const next = openIds.filter(openId => openId !== id)
    setOpenIds(next)
    if (selectedId === id) setSelectedId(next[Math.max(0, index - 1)] ?? next[0] ?? '')
  }

  const changeStatus = async () => {
    if (!selectedChange || changing) return
    setChanging(true)
    setError('')
    try {
      const updated = await mutateWorkspaceChange(selectedChange.id, selectedChange.status === 'reverted' ? 'unrevert' : 'revert')
      setSelected(updated)
      setChanges(current => current.map(change => change.id === updated.id ? { ...change, status: updated.status } : change))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setChanging(false)
    }
  }

  if (!chatName) return <WorkbenchEmpty>No active chat to review yet.</WorkbenchEmpty>
  const changesLoading = loading && turnChanges.length === 0
  const visibleChanges = (changesLoading ? PLACEHOLDER_CHANGES : turnChanges).filter(change => change.path.toLowerCase().includes(filter.trim().toLowerCase()))
  const baseName = (path: string) => path.split('/').at(-1) || path

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <PanelHeader>
        <ReviewTurnSelector
          value={selectedTurnId}
          label={selectedTurnOption?.label ?? turnPlaceholder}
          options={turnOptions}
          onChange={value => {
            turnSelectionMadeRef.current = true
            setSelectedTurnId(value)
            setOpenIds([])
            setSelectedId('')
            setSelected(null)
            setFilter('')
          }}
        />
        {selectedChange && (
            <button
              type="button"
              onClick={() => { void changeStatus() }}
              disabled={changing}
              className="flex h-(--control-height-md) shrink-0 items-center gap-3 rounded-md px-2 text-ui-md text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
            >
              {changing
                ? <LoaderCircle size={13} className="animate-spin" />
                : selectedChange.status === 'reverted' ? <Redo2 size={13} /> : <Undo2 size={13} />}
              {changing ? 'Updating…' : selectedChange.status === 'reverted' ? 'Unrevert' : 'Revert'}
            </button>
        )}
        <PanelHeaderButton label={explorerOpen ? 'Collapse changed files' : 'Expand changed files'} expanded={explorerOpen} onClick={() => setExplorerOpen(open => !open)} className="ml-auto">
          {explorerOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
        </PanelHeaderButton>
      </PanelHeader>
      <div className="relative flex min-h-0 min-w-0 flex-1" style={explorerLayoutStyle}>
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <Tabs value={selectedId} onValueChange={openChange} className="min-w-0">
            <TabsList
              aria-label="Open changed files"
              className={cn(
                'relative flex h-12 w-full shrink-0 items-stretch overflow-x-auto overscroll-x-contain !max-w-none !rounded-none !bg-[var(--color-surface-sidebar)] scrollbar-none',
                openIds.length > 0 && 'after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:z-0 after:h-px after:bg-[var(--color-border-subtle)]',
              )}
            >
              <AnimatePresence initial={false}>
                {openIds.filter(id => turnChanges.some(change => change.id === id)).map(id => {
                  const change = changes.find(item => item.id === id)
                  if (!change) return null
                  return (
                    <motion.div
                      key={id}
                      className="flex h-full shrink-0 overflow-hidden"
                      initial={{ width: 0, opacity: 0 }}
                      animate={{ width: 'auto', opacity: 1 }}
                      exit={{ width: 0, opacity: 0, pointerEvents: 'none' }}
                      transition={{ duration: reduceMotion ? 0 : 0.26, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <WorkspaceTab
                        value={id}
                        label={baseName(change.path)}
                        filePath={change.absolute_path ?? change.path}
                        fullPath={change.absolute_path ?? `${workspaceRoot || DEFAULT_WORKSPACE_ROOT}/${change.path}`}
                        selected={selectedId === id}
                        onClose={() => closeChange(id)}
                        className={cn('max-w-56', selectedId === id && 'relative z-10')}
                      />
                    </motion.div>
                  )
                })}
              </AnimatePresence>
            </TabsList>
          </Tabs>
          {error && <div role="alert" className="border-b border-[var(--color-border-subtle)] px-4 py-2 text-xs text-[var(--color-status-danger)]">{error}</div>}
          <div className="min-h-0 flex-1 overflow-auto">
            {detailLoading || (loading && turnChanges.length === 0) ? <WorkbenchLoading label="Loading diff" className="py-4" />
              : selectedChange && diff.length > 0
                // The scrollbar lies over the diff, so a line's color reaches the edge.
                ? <ScrollArea key={selectedChange.id} type="auto" className="h-full" viewportClassName="[&>div]:!block"><DiffCodeContent lines={diff} path={selectedChange.path} className="py-4" /></ScrollArea>
                : <div className="flex h-full items-center justify-center px-6 text-center text-sm text-[var(--color-text-muted)]">
                  {loading ? 'Loading workspace changes…' : turnChanges.length === 0 ? 'No tracked file changes for this turn.' : selectedChange ? 'No diff content for this file.' : <SelectPrompt rest="a changed file to inspect its diff." listOpen={explorerOpen} onOpenList={() => setExplorerOpen(true)} />}
                </div>}
          </div>
        </main>
        <aside
          aria-label="Changed files"
          aria-hidden={!explorerOpen}
          inert={!explorerOpen}
          className={cn(
            explorerClassName,
            explorerOpen ? 'translate-x-0 opacity-100' : 'pointer-events-none translate-x-full opacity-0',
          )}
        >
          <div className="flex h-full min-w-0 w-full flex-col">
            <SearchField value={filter} onChange={setFilter} placeholder="Search changed files" className="m-2" />
            <div className="min-h-0 flex-1 px-2 pb-2">
              <ScrollArea className="h-full w-full min-w-0" viewportClassName="[&>div]:!block">
                <SkeletonWhen loading={changesLoading} label="Loading changed files">
                {visibleChanges.length > 0 ? (
                  <ChangedFileTree
                    folder={changeTree(visibleChanges, change => change.path)}
                    selectedId={selectedId}
                    collapsed={collapsedFolders}
                    onToggle={path => setCollapsedFolders(current => {
                      const next = new Set(current)
                      if (!next.delete(path)) next.add(path)
                      return next
                    })}
                    onOpen={openChange}
                  />
                ) : (
                  <div className="px-2 py-3 text-xs text-[var(--color-text-muted)]">
                    {filter ? 'No matching files.' : 'No changed files.'}
                  </div>
                )}
                </SkeletonWhen>
              </ScrollArea>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}

function ReviewTurnSelector({
  value,
  label,
  options,
  onChange,
}: {
  value: string
  label: string
  options: ReviewTurnOption[]
  onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Review turn: ${label}`}
          aria-haspopup="listbox"
          aria-expanded={open}
          className="-ml-2 flex h-(--control-height-md) min-w-0 max-w-[min(18rem,60vw)] items-center gap-1.5 rounded-md px-2 text-left text-ui-md text-[var(--color-text-secondary)] outline-none transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] focus-visible:ring-1 focus-visible:ring-[var(--focus-ring-color)]"
        >
          <History size={13} className="shrink-0 text-[var(--color-text-subtle)]" />
          <span className="ml-1.5 truncate">{label}</span>
          <ChevronDown size={12} className={cn('shrink-0 text-[var(--color-text-disabled)] transition-transform', open && 'rotate-180')} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" side="bottom" className="w-60">
        <div role="listbox" aria-label="Choose review turn">
          {options.map(option => (
            <button
              key={option.value}
              type="button"
              role="option"
              aria-selected={option.value === value}
              onClick={() => chooseOption({ selected: option.value === value, select: () => onChange(option.value), close: () => setOpen(false) })}
              className={cn(menuItemVariants({ selected: option.value === value }), 'justify-between gap-3')}
            >
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{option.label}</span>
                <span className="text-ui-2xs text-[var(--color-text-disabled)]">{option.detail}</span>
              </span>
              <Check size={13} className={cn('shrink-0', option.value === value ? 'opacity-100' : 'opacity-0')} />
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** The changed files by folder, drawn like the file explorer's rows. */
function ChangedFileTree({ folder, selectedId, collapsed, onToggle, onOpen, depth = 0 }: {
  folder: ChangeFolder<WorkspaceChange>
  selectedId: string
  collapsed: ReadonlySet<string>
  onToggle: (path: string) => void
  onOpen: (id: string) => void
  depth?: number
}) {
  const indent = { paddingLeft: `calc(0.5rem + ${depth * 15}px)` }
  return (
    <>
      {folder.folders.map(child => {
        const open = !collapsed.has(child.path)
        return (
          <div key={child.path} role="group" aria-label={child.path}>
            <div className="mb-0.5 h-(--control-height-md) w-full">
              <button
                type="button"
                aria-expanded={open}
                data-file-path={child.path}
                data-file-kind="directory"
                onClick={() => onToggle(child.path)}
                style={indent}
                className="overflow-text-row hit-gap flex h-full w-full min-w-0 cursor-pointer select-none items-center gap-1.5 rounded-xl pr-2 text-left text-xs text-[var(--color-text-secondary)] transition-colors [--gap:0.125rem] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]"
              >
                <span className="grid size-3.5 shrink-0 place-items-center text-[var(--color-text-muted)]">
                  {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </span>
                <OverflowText text={child.name} />
              </button>
            </div>
            {open && <ChangedFileTree folder={child} selectedId={selectedId} collapsed={collapsed} onToggle={onToggle} onOpen={onOpen} depth={depth + 1} />}
          </div>
        )
      })}
      {folder.files.map(({ name, item: change }) => (
        <div key={change.id} className="mb-0.5 h-(--control-height-md) w-full">
          <button
            type="button"
            aria-label={change.path}
            data-file-path={change.absolute_path ?? change.path}
            onClick={() => onOpen(change.id)}
            style={indent}
            className={cn(
              'overflow-text-row hit-gap flex h-full w-full min-w-0 cursor-pointer select-none items-center gap-1.5 rounded-xl pr-2 text-left text-xs transition-colors [--gap:0.125rem]',
              selectedId === change.id
                ? 'bg-[var(--color-surface-tab-selected)] text-[var(--color-text-primary)] hover:bg-[var(--color-surface-tab-selected)]'
                : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]',
            )}
          >
            <Suspense fallback={<FileCode2 size={14} className="shrink-0 text-[var(--color-text-subtle)]" />}>
              <FileIcon fileName={name} autoAssign width={14} height={14} aria-hidden="true" className="size-3.5 shrink-0" />
            </Suspense>
            <OverflowText text={name} />
            {/* Right inset matches the dot's vertical spacing in the row. */}
            <span className={cn('ml-auto mr-[7px] size-1.5 shrink-0 rounded-full', change.status === 'reverted' ? 'bg-[var(--color-status-warning)]' : 'bg-[var(--color-status-success)]')} />
          </button>
        </div>
      ))}
    </>
  )
}

interface FileTreeNode extends WorkspaceFileEntry {
  children?: FileTreeNode[]
}

const PLACEHOLDER_TREE: FileTreeNode[] = makeNodes(PLACEHOLDER_FILES)

function makeNodes(entries: WorkspaceFileEntry[]): FileTreeNode[] {
  return entries.map(entry => ({ ...entry, ...(entry.type === 'directory' ? { children: [] } : {}) }))
}

function updateDirectory(nodes: FileTreeNode[], path: string, children: FileTreeNode[]): FileTreeNode[] {
  if (path === '.') return children
  return nodes.map(node => node.path === path
    ? { ...node, children }
    : node.children ? { ...node, children: updateDirectory(node.children, path, children) } : node)
}

/** Fresh listings, keeping what was already loaded below their folders. */
function mergeNodes(entries: WorkspaceFileEntry[], known: FileTreeNode[]): FileTreeNode[] {
  const children = new Map(known.map(node => [node.path, node.children]))
  return makeNodes(entries).map(node => node.children ? { ...node, children: children.get(node.path) ?? [] } : node)
}
const childrenOf = (nodes: FileTreeNode[], path: string): FileTreeNode[] => {
  const node = nodes.find(item => item.path === path || path.startsWith(`${item.path}/`))
  return !node?.children ? [] : node.path === path ? node.children : childrenOf(node.children, path)
}
const renameNodes = (nodes: FileTreeNode[], from: string, to: string): FileTreeNode[] => nodes.map(node => {
  const path = renamedPath(node.path, from, to)
  return { ...node, path, name: path.split('/').at(-1)!, ...(node.children ? { children: renameNodes(node.children, from, to) } : {}) }
})
const renameKeys = <T,>(record: Record<string, T>, from: string, to: string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).map(([path, value]) => [renamedPath(path, from, to), value]))

const isSvg = (path: string) => /\.svg$/i.test(path)
/** Pictures show as such; an SVG is also text to edit. */
const isPicture = (path: string) => isImagePath(path) && !isSvg(path)
const readFile = async (path: string): Promise<WorkspaceFileContent> =>
  isPicture(path) ? { path, content: '', size: 0, binary: true } : fetchWorkspaceFile(path)

/** A picture as large as the panel allows, never larger than it is. */
function PictureView({ path, revision, right }: { path: string; revision: string; right: string }) {
  const { url, size, error } = useWorkspaceImage(path, revision)
  const [shape, setShape] = useState({ url: '', text: '' })
  if (error) return <WorkbenchError error={error} right={right} />
  if (!url) return <WorkbenchLoading label="Loading image" className="h-full" />
  const weight = size < 1024 ? `${size} B` : size < 1024 * 1024 ? `${Math.round(size / 1024)} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`
  return (
    <div data-file-path={path} className="flex h-full flex-col items-center justify-center gap-3 p-4 transition-[padding] duration-300 motion-reduce:transition-none" style={{ paddingRight: right }}>
      <img src={url} alt={path.split('/').at(-1)} onLoad={event => setShape({ url, text: `${event.currentTarget.naturalWidth} × ${event.currentTarget.naturalHeight}` })}
        className="min-h-0 max-w-full rounded-md object-contain" />
      <p className="shrink-0 text-ui-xs text-[var(--color-text-subtle)]">{shape.url === url ? `${shape.text} · ` : ''}{weight}</p>
    </div>
  )
}

// Files are not dragged here. The tree would still start react-dnd's HTML5
// engine, of which a page may only have one: a second list, or one not quite
// gone yet, took the whole app down with an error.
const release = () => {}
const noDragging = () => ({ profile: () => ({}), setup: release, teardown: release, connectDragSource: () => release, connectDragPreview: () => release, connectDropTarget: () => release })

function FileTreeRow({
  node,
  style,
  loading,
}: NodeRendererProps<FileTreeNode> & {
  loading: boolean
}) {
  const directory = node.data.type === 'directory'
  const select = (event: MouseEvent<HTMLDivElement>) => {
    event.stopPropagation()
    node.handleClick(event)
    if (directory) node.toggle()
  }
  return (
    <div
      style={style as CSSProperties}
      onClick={select}
      data-file-path={node.data.path}
      data-file-kind={node.data.type}
      data-file-listed=""
      className="h-full w-full cursor-pointer select-none pb-0.5"
    >
      <div className={cn(
        'overflow-text-row hit-gap flex h-full min-w-0 items-center gap-1.5 rounded-xl px-2 text-xs text-[var(--color-text-secondary)] transition-colors [--gap:0.125rem]',
        node.isSelected
          ? 'bg-[var(--color-surface-tab-selected)] text-[var(--color-text-primary)] hover:bg-[var(--color-surface-tab-selected)]'
          : 'hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]',
      )}>
        {directory
          ? <span className="grid size-3.5 shrink-0 place-items-center text-[var(--color-text-muted)]">
              {loading ? <LoaderCircle size={14} className="animate-spin" /> : node.isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </span>
          : <Suspense fallback={<FileCode2 size={14} className="shrink-0 text-[var(--color-text-subtle)]" />}>
              <FileIcon fileName={node.data.name} autoAssign width={14} height={14} aria-hidden="true" className="size-3.5 shrink-0" />
            </Suspense>}
        <OverflowText text={node.data.name} />
      </div>
    </div>
  )
}

function FilesView({ cwd, workspaceRoot, active, refreshRevision, openRequest }: { cwd?: string; workspaceRoot?: string; active: boolean; refreshRevision?: string; openRequest?: FileOpenRequest | null }) {
  const reduceMotion = useReducedMotion()
  const [rootDirectory, setRootDirectory] = useState(() => initialWorkspaceDirectory(cwd, workspaceRoot))
  const [pathDraft, setPathDraft] = useState(rootDirectory.absolutePath)
  const [nodes, setNodes] = useState<FileTreeNode[]>([])
  const [loaded, setLoaded] = useState<Set<string>>(() => new Set())
  const [loadingPaths, setLoadingPaths] = useState<Set<string>>(() => new Set())
  const [filter, setFilter] = useState('')
  const [rootLoading, setRootLoading] = useState(true)
  const treeLoading = rootLoading && nodes.length === 0
  const [pathError, setPathError] = useState('')
  const [selectedPath, setSelectedPath] = useState('')
  const [openPaths, setOpenPaths] = useState<string[]>([])
  const [file, setFile] = useState<WorkspaceFileContent | null>(null)
  const [fileCache, setFileCache] = useState<Record<string, WorkspaceFileContent>>({})
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [previewPath, setPreviewPath] = useState('')
  const [saving, setSaving] = useState(false)
  const [diskChanged, setDiskChanged] = useState<Set<string>>(() => new Set())
  const [manualRevision, setManualRevision] = useState(0)
  const [explorerOpen, setExplorerOpen] = useState(true)
  const selectedFileRef = useRef('')
  const [fileLoading, setFileLoading] = useState(false)
  const [error, setError] = useState('')
  const pathFade = useEdgeFade<HTMLInputElement>()
  const treeContainer = useRef<HTMLDivElement>(null)
  const tree = useRef<TreeApi<FileTreeNode>>(null)
  const rootRequest = useRef(0)
  const refreshSeen = useRef(`${refreshRevision}:${manualRevision}`)
  const latestFiles = useRef({ rootDirectory, loaded, openPaths, fileCache, drafts, selectedPath })
  useLayoutEffect(() => { latestFiles.current = { rootDirectory, loaded, openPaths, fileCache, drafts, selectedPath } }, [rootDirectory, loaded, openPaths, fileCache, drafts, selectedPath])
  const [treeSize, setTreeSize] = useState({ width: 260, height: 400 })

  useEffect(() => {
    const container = treeContainer.current
    if (!container || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      const bounds = container.getBoundingClientRect()
      setTreeSize({ width: Math.max(1, bounds.width), height: Math.max(100, bounds.height) })
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  const navigateToDirectory = useCallback(async (directory: ResolvedWorkspaceDirectory) => {
    const request = ++rootRequest.current
    setRootLoading(true)
    setPathError('')
    setError('')
    try {
      const entries = makeNodes(await fetchWorkspaceFiles(directory.relativePath))
      if (request !== rootRequest.current) return
      setRootDirectory(directory)
      setPathDraft(directory.absolutePath)
      setNodes(entries)
      setLoaded(new Set([directory.relativePath]))
      setLoadingPaths(new Set())
      setFilter('')
    } catch (reason) {
      if (request === rootRequest.current)
        setPathError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      if (request === rootRequest.current) setRootLoading(false)
    }
  }, [])

  const [previousDirectory, setPreviousDirectory] = useState({ cwd, workspaceRoot })
  if (previousDirectory.cwd !== cwd || previousDirectory.workspaceRoot !== workspaceRoot) {
    setPreviousDirectory({ cwd, workspaceRoot })
    setPathDraft(initialWorkspaceDirectory(cwd, workspaceRoot).absolutePath)
    setRootLoading(true)
    setPathError('')
    setError('')
  }
  useEffect(() => {
    const directory = initialWorkspaceDirectory(cwd, workspaceRoot)
    const request = ++rootRequest.current
    let cancelled = false
    void fetchWorkspaceFiles(directory.relativePath).then(result => {
      if (cancelled || request !== rootRequest.current) return
      setRootDirectory(directory)
      setPathDraft(directory.absolutePath)
      setNodes(makeNodes(result))
      setLoaded(new Set([directory.relativePath]))
      setLoadingPaths(new Set())
      setFilter('')
    }).catch(reason => {
      if (!cancelled && request === rootRequest.current) setPathError(reason instanceof Error ? reason.message : String(reason))
    }).finally(() => { if (!cancelled && request === rootRequest.current) setRootLoading(false) })
    return () => { cancelled = true }
  }, [cwd, workspaceRoot])

  useEffect(() => {
    const revision = `${refreshRevision}:${manualRevision}`
    if (!active || rootLoading || refreshSeen.current === revision) return
    refreshSeen.current = revision
    let current = true
    const { rootDirectory: directory, loaded: loadedPaths, openPaths: files } = latestFiles.current
    const navigation = rootRequest.current
    const paths = [directory.relativePath, ...[...loadedPaths].filter(path => path !== directory.relativePath)]
    void Promise.all(paths.map(async path => {
      try { return { path, entries: makeNodes(await fetchWorkspaceFiles(path)) } }
      catch { return null }
    })).then(results => {
      if (!current || navigation !== rootRequest.current || !results[0]) return
      let next = results[0].entries
      for (const result of results.slice(1).filter(result => result !== null)
        .sort((a, b) => a.path.split('/').length - b.path.split('/').length))
        next = updateDirectory(next, result.path, result.entries)
      setNodes(next)
    })
    void Promise.all(files.map(async path => {
      try { return { path, result: await readFile(path) } }
      catch (reason) { return { path, error: reason instanceof Error ? reason.message : String(reason) } }
    })).then(results => {
      if (!current || navigation !== rootRequest.current) return
      for (const refreshed of results) {
        const { path } = refreshed
        if ('error' in refreshed) {
          if (latestFiles.current.selectedPath === path) setError(refreshed.error ?? 'Cannot refresh file')
          continue
        }
        const { result } = refreshed
        const { drafts: currentDrafts, fileCache: cached, selectedPath: selected } = latestFiles.current
        if (currentDrafts[path] !== undefined && currentDrafts[path] !== cached[path]?.content) {
          if (result.content !== cached[path]?.content)
            setDiskChanged(previous => new Set(previous).add(path))
          continue
        }
        setFileCache(previous => ({ ...previous, [path]: result }))
        setDrafts(previous => ({ ...previous, [path]: result.content }))
        if (selected === path) { setFile(result); setError('') }
      }
    })
    return () => { current = false }
  }, [active, refreshRevision, manualRevision, rootLoading])

  const loadDirectory = useCallback(async (path: string) => {
    if (loaded.has(path) || loadingPaths.has(path)) return
    setLoadingPaths(current => new Set(current).add(path))
    setError('')
    try {
      const entries = makeNodes(await fetchWorkspaceFiles(path))
      setNodes(current => updateDirectory(current, path, entries))
      setLoaded(current => new Set(current).add(path))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setLoadingPaths(current => {
        const next = new Set(current)
        next.delete(path)
        return next
      })
    }
  }, [loaded, loadingPaths])

  const submitPath = () => {
    try {
      const directory = resolveWorkspaceDirectory(pathDraft, workspaceRoot || DEFAULT_WORKSPACE_ROOT)
      void navigateToDirectory(directory)
    } catch (reason) {
      rootRequest.current++
      setRootLoading(false)
      setPathError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  const selectFile = async (path: string) => {
    selectedFileRef.current = path
    setSelectedPath(path)
    if (isSvg(path)) setPreviewPath(path)
    setOpenPaths(current => current.includes(path) ? current : [...current, path])
    setFile(fileCache[path] ?? null)
    setError('')
    if (fileCache[path]) { setFileLoading(false); return }
    setFileLoading(true)
    try {
      const result = await readFile(path)
      if (selectedFileRef.current === path) setFile(result)
      setFileCache(current => ({ ...current, [path]: result }))
      setDrafts(current => current[path] === undefined ? { ...current, [path]: result.content } : current)
    }
    catch (reason) {
      if (selectedFileRef.current === path)
        setError(reason instanceof Error ? reason.message : String(reason))
    }
    finally { if (selectedFileRef.current === path) setFileLoading(false) }
  }

  // A file linked from a reply opens here, once per request.
  const handledOpenRequest = useRef(0)
  useEffect(() => {
    if (!openRequest || openRequest.id <= handledOpenRequest.current) return
    handledOpenRequest.current = openRequest.id
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opening a file is what the request asks
    if (openRequest.reveal !== 'directory') void selectFile(openRequest.path)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRequest])

  // Shows a path in the list: loads the folders above it, then opens them once
  // the list has them.
  const [revealed, setRevealed] = useState<{ folders: string[]; path: string } | null>(null)
  const handledReveal = useRef(0)
  useEffect(() => {
    if (!openRequest?.reveal || rootLoading || openRequest.id <= handledReveal.current) return
    const { id, path, reveal } = openRequest
    handledReveal.current = id
    let base = latestFiles.current.rootDirectory
    const same = base.relativePath === '.' || path.startsWith(`${base.relativePath}/`)
    if (!same) base = resolveWorkspaceDirectory('', workspaceRoot || DEFAULT_WORKSPACE_ROOT)
    const folders: string[] = []
    for (let slash = path.lastIndexOf('/'); slash > 0; slash = path.lastIndexOf('/', slash - 1)) {
      const folder = path.slice(0, slash)
      if (folder === base.relativePath) break
      folders.unshift(folder)
    }
    if (reveal === 'directory') folders.push(path)
    const navigation = same ? rootRequest.current : ++rootRequest.current
    void Promise.all([base.relativePath, ...folders].map(async folder => ({ folder, entries: await fetchWorkspaceFiles(folder) }))).then(listings => {
      if (navigation !== rootRequest.current) return
      setNodes(current => listings.reduce((nodes, { folder, entries }) =>
        updateDirectory(nodes, folder === base.relativePath ? '.' : folder, mergeNodes(entries, folder === base.relativePath ? nodes : childrenOf(nodes, folder))), same ? current : []))
      setLoaded(current => new Set([...(same ? current : []), base.relativePath, ...folders]))
      if (!same) { setRootDirectory(base); setPathDraft(base.absolutePath) }
      setFilter('')
      setExplorerOpen(true)
      setRevealed({ folders, path })
    }).catch(reason => setPathError(reason instanceof Error ? reason.message : String(reason)))
  }, [openRequest, rootLoading, workspaceRoot])
  useEffect(() => {
    if (!revealed) return
    for (const folder of revealed.folders) tree.current?.open(folder)
    const frame = requestAnimationFrame(() => {
      tree.current?.select(revealed.path)
      void tree.current?.scrollTo(revealed.path, 'smart')
    })
    return () => cancelAnimationFrame(frame)
  }, [revealed])

  // Renamed from a menu: open tabs and unsaved text follow the file.
  useEffect(() => onWorkspaceRename((from, to) => {
    const move = (path: string) => renamedPath(path, from, to)
    const opened = tree.current?.isOpen(from)
    selectedFileRef.current = move(selectedFileRef.current)
    setSelectedPath(move)
    setOpenPaths(current => current.map(move))
    setPreviewPath(move)
    setFile(current => current && { ...current, path: move(current.path) })
    setFileCache(current => renameKeys(current, from, to))
    setDrafts(current => renameKeys(current, from, to))
    setDiskChanged(current => new Set([...current].map(move)))
    setLoaded(current => new Set([...current].map(move)))
    setNodes(current => renameNodes(current, from, to))
    const directory = latestFiles.current.rootDirectory
    if (move(directory.relativePath) !== directory.relativePath) {
      const next = resolveWorkspaceDirectory(move(directory.relativePath), workspaceRoot || DEFAULT_WORKSPACE_ROOT)
      setRootDirectory(next)
      setPathDraft(next.absolutePath)
    }
    if (opened) setRevealed({ folders: [to], path: to })
    setManualRevision(value => value + 1)
  }), [workspaceRoot])

  const closeFile = (path: string) => {
    if (drafts[path] !== undefined && drafts[path] !== fileCache[path]?.content &&
        !window.confirm(`Discard unsaved changes to ${path}?`)) return
    setDrafts(current => { const next = { ...current }; delete next[path]; return next })
    if (previewPath === path) setPreviewPath('')
    const index = openPaths.indexOf(path)
    const next = openPaths.filter(openPath => openPath !== path)
    setOpenPaths(next)
    if (selectedPath !== path) return
    const nextPath = next[Math.max(0, index - 1)] ?? next[0] ?? ''
    selectedFileRef.current = nextPath
    setSelectedPath(nextPath)
    setFile(nextPath ? fileCache[nextPath] ?? null : null)
    setFileLoading(false)
    setError('')
    if (nextPath && !fileCache[nextPath]) void selectFile(nextPath)
  }

  const baseName = (path: string) => path.split('/').at(-1) || path

  const draft = selectedPath && file ? drafts[selectedPath] ?? file.content : ''
  const dirty = Boolean(file && draft !== file.content)
  const saveFile = async (nextContent = draft) => {
    if (!file || !selectedPath || nextContent === file.content || saving) return
    const path = selectedPath
    setSaving(true)
    setError('')
    try {
      const saved = await saveWorkspaceFile(path, nextContent, file.content)
      setFileCache(current => ({ ...current, [path]: saved }))
      setDrafts(current => ({ ...current, [path]: saved.content }))
      if (selectedFileRef.current === path) setFile(saved)
      setDiskChanged(current => { const next = new Set(current); next.delete(path); return next })
      setManualRevision(value => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally { setSaving(false) }
  }

  const reloadFile = async () => {
    if (!selectedPath) return
    if (dirty && !window.confirm(`Discard unsaved changes to ${selectedPath} and reload from disk?`)) return
    const path = selectedPath
    setFileLoading(true)
    setError('')
    try {
      const next = await readFile(path)
      setFileCache(current => ({ ...current, [path]: next }))
      setDrafts(current => ({ ...current, [path]: next.content }))
      if (selectedFileRef.current === path) setFile(next)
      setDiskChanged(current => { const updated = new Set(current); updated.delete(path); return updated })
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
    finally { setFileLoading(false) }
  }

  const ext = selectedPath.split('.').at(-1)?.toLowerCase()
  const markdown = ['md', 'mdx', 'markdown'].includes(ext ?? '')
  const svg = isSvg(selectedPath)
  const picture = isPicture(selectedPath)
  const previewable = markdown || svg
  const previewing = previewable && previewPath === selectedPath
  const editing = !previewing
  // The file list lies over the panel: what is centred makes room for it.
  const besideExplorer = explorerOpen ? 'calc(var(--workbench-explorer-width) + 1rem)' : '1rem'
  const [wrapLines, setWrapLines] = useStoredState('nubols.editor.wrap', false)
  // A document's links: other files open here, headings scroll, the Web opens outside.
  const openDocumentLink = (event: MouseEvent<HTMLAnchorElement>, href: string | undefined) => {
    if (href?.startsWith('#')) {
      event.preventDefault()
      const slug = headingSlug(decodeLink(href.slice(1)))
      const headings = event.currentTarget.closest('article')?.querySelectorAll('h1, h2, h3, h4, h5, h6') ?? []
      ;[...headings].find(heading => headingSlug(heading.textContent ?? '') === slug)?.scrollIntoView({ block: 'start' })
      return
    }
    const root = workspaceRoot || DEFAULT_WORKSPACE_ROOT
    const folder = selectedPath.includes('/') ? `${root}/${selectedPath.slice(0, selectedPath.lastIndexOf('/'))}` : root
    const path = href ? workspaceFileLink(href, folder, root) : null
    if (path) { event.preventDefault(); void selectFile(path) }
    else if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(href ?? '')) openExternalLink(event, message => setError(message))
    // Anything else (a folder, a file outside the workspace) would replace the app.
    else { event.preventDefault(); setError(`Cannot open ${href || 'this link'}: it is not a file in the workspace.`) }
  }
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <PanelHeader>
        <Folder size={13} className="shrink-0 text-[var(--color-text-subtle)]" />
        <input
          ref={pathFade}
          aria-label="Workspace directory"
          aria-invalid={Boolean(pathError)}
          value={pathDraft}
          onChange={event => { setPathDraft(event.target.value); setPathError('') }}
          onKeyDown={event => {
            if (event.key === 'Enter') { event.preventDefault(); submitPath() }
            else if (event.key === 'Escape') { setPathDraft(rootDirectory.absolutePath); setPathError('') }
          }}
          placeholder={rootDirectory.absolutePath}
          className="edge-fade h-(--control-height-sm) min-w-0 flex-1 rounded border-0 bg-transparent px-1 text-ui-md text-[var(--color-text-secondary)] outline-none shadow-none focus:border-0 focus-visible:outline-none focus-visible:ring-0 aria-invalid:text-[var(--color-status-danger)]"
        />
        {rootLoading && <LoaderCircle size={13} className="shrink-0 animate-spin text-[var(--color-text-subtle)]" aria-label="Loading directory" />}
        <PanelHeaderButton label="Refresh workspace files" onClick={() => setManualRevision(value => value + 1)}><RefreshCw size={14} /></PanelHeaderButton>
        <PanelHeaderButton label={explorerOpen ? 'Collapse file explorer' : 'Expand file explorer'} expanded={explorerOpen} onClick={() => setExplorerOpen(open => !open)}>
          {explorerOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
        </PanelHeaderButton>
      </PanelHeader>
      <div className="relative flex min-h-0 min-w-0 flex-1" style={{
        ...explorerLayoutStyle,
        // The file actions' width: 36px buttons 4px apart, the bar's 4px padding and
        // border, and its 12px margin on each side.
        '--workbench-content-reserve': `${Math.max(128, 30 + 40 * (2 + Number(editing) + Number(previewable) + Number(dirty) + Number(diskChanged.has(selectedPath))))}px`,
      } as CSSProperties}>
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <Tabs
            value={selectedPath}
            onValueChange={path => { void selectFile(path) }}
            className="min-w-0"
          >
            <TabsList
              aria-label="Open files"
              className={cn(
                'relative flex h-12 w-full shrink-0 items-stretch overflow-x-auto overscroll-x-contain !max-w-none !rounded-none !bg-[var(--color-surface-sidebar)] scrollbar-none',
                openPaths.length > 0 && 'after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:z-0 after:h-px after:bg-[var(--color-border-subtle)]',
              )}
            >
              <AnimatePresence initial={false}>
                {openPaths.map(path => (
                  <motion.div
                    key={path}
                    className="flex h-full shrink-0 overflow-hidden"
                    initial={{ width: 0, opacity: 0 }}
                    animate={{ width: 'auto', opacity: 1 }}
                    exit={{ width: 0, opacity: 0, pointerEvents: 'none' }}
                    transition={{ duration: reduceMotion ? 0 : 0.26, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <WorkspaceTab
                      value={path}
                      label={baseName(path)}
                      filePath={path}
                      fullPath={`${workspaceRoot || DEFAULT_WORKSPACE_ROOT}/${path}`}
                      selected={selectedPath === path}
                      onClose={() => closeFile(path)}
                      className={cn('max-w-56', selectedPath === path && 'relative z-10')}
                    />
                  </motion.div>
                ))}
              </AnimatePresence>
            </TabsList>
          </Tabs>
          {error && file && <div role="alert" className="border-b border-[var(--color-border-subtle)] px-4 py-2 text-xs text-[var(--color-status-danger)]">{error}</div>}
          <div className="relative min-h-0 flex-1">
            {file && !file.binary && <TooltipProvider delayDuration={250}><div
              style={{ right: explorerOpen ? 'calc(var(--workbench-explorer-width) + .75rem)' : '.75rem', maxWidth: explorerOpen ? 'calc(100% - var(--workbench-explorer-width) - 1.5rem)' : 'calc(100% - 1.5rem)' }}
              className="absolute top-3 z-10 flex flex-nowrap justify-end items-center gap-1 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-surface-panel)]/95 p-1 text-ui-xs text-[var(--color-text-muted)] shadow-sm transition-[right,max-width] duration-300 motion-reduce:transition-none">
              {diskChanged.has(selectedPath) && <Tooltip><TooltipTrigger asChild><span role="status" aria-label="Changed on disk" className="grid size-(--control-height-md) place-items-center text-[var(--color-status-danger)]"><History size={14} /></span></TooltipTrigger><TooltipContent>Changed on disk</TooltipContent></Tooltip>}
              {dirty && <FileAction label="Discard unsaved changes" onClick={() => setDrafts(current => ({ ...current, [selectedPath]: file.content }))}><Undo2 size={14} /></FileAction>}
              <FileAction label="Reload file" onClick={() => { void reloadFile() }}><RefreshCw size={14} /></FileAction>
              <FileAction label={saving ? 'Saving file' : dirty ? 'Save unsaved changes' : 'Save file'} disabled={!dirty || saving} onClick={() => { void saveFile() }}>{saving ? <LoaderCircle size={14} className="animate-spin" /> : <Save size={14} />}</FileAction>
              {editing && <FileAction label={wrapLines ? 'Stop wrapping lines' : 'Wrap lines'} pressed={wrapLines} onClick={() => setWrapLines(value => !value)}><WrapText size={14} /></FileAction>}
              {previewable && <FileAction label={previewing ? 'Edit file' : svg ? 'Preview image' : 'Preview markdown'} onClick={() => setPreviewPath(current => current === selectedPath ? '' : selectedPath)}>{previewPath === selectedPath ? <Pencil size={14} /> : <Eye size={14} />}</FileAction>}
            </div></TooltipProvider>}
            <div className={cn('h-full', file && !file.binary && !previewing ? 'overflow-hidden' : 'overflow-auto')}>
            {fileLoading ? <WorkbenchLoading label="Loading file" className="h-full" />
              : error && !file ? <WorkbenchError error={error} right={besideExplorer} />
                : !file ? <div style={{ paddingRight: besideExplorer }} className="flex h-full items-center justify-center pl-4 text-center text-sm text-[var(--color-text-muted)] transition-[padding] duration-300 motion-reduce:transition-none"><SelectPrompt rest="a file to preview it." listOpen={explorerOpen} onOpenList={() => setExplorerOpen(true)} /></div>
                  : picture ? <PictureView key={selectedPath} path={selectedPath} revision={`${refreshRevision}:${manualRevision}`} right={besideExplorer} />
                  : file.binary ? <div style={{ paddingRight: besideExplorer }} className="flex h-full flex-col items-center justify-center gap-2 pl-4 text-center text-sm text-[var(--color-text-muted)] transition-[padding] duration-300 motion-reduce:transition-none"><File size={22} />This file cannot be previewed as text.</div>
                    : svg && previewing ? <div className="flex h-full items-center justify-center p-4" style={{ paddingRight: besideExplorer }}>
                      <img src={`data:image/svg+xml,${encodeURIComponent(draft)}`} alt={baseName(selectedPath)} className="max-h-full min-w-24 max-w-full object-contain" />
                    </div>
                    : previewing ? <article className="workspace-markdown min-w-0 max-w-full px-8 py-6">
                      <ReactMarkdown remarkPlugins={[remarkGfm]} urlTransform={keepFileLinks} components={{
                        a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer" onClick={event => openDocumentLink(event, href)}>{children}</a>,
                      }}>{draft}</ReactMarkdown>
                    </article>
                      : <WorkspaceCodeEditor key={selectedPath} content={draft} path={selectedPath} readOnly={saving} wrap={wrapLines} onChange={content => setDrafts(current => ({ ...current, [selectedPath]: content }))} onSave={content => { void saveFile(content) }} />}
            </div>
          </div>
        </main>
        <aside
          aria-label="File explorer"
          aria-hidden={!explorerOpen}
          inert={!explorerOpen}
          className={cn(
            explorerClassName,
            explorerOpen ? 'translate-x-0 opacity-100' : 'pointer-events-none translate-x-full opacity-0',
          )}
        >
          <div className="flex h-full min-w-0 w-full flex-col">
            <SearchField value={filter} onChange={setFilter} placeholder="Search files" label="Search workspace files" className="m-2" />
            {pathError && <div role="alert" className="px-3 pb-2 text-ui-2xs text-[var(--color-status-danger)]">{pathError}</div>}
            <div className="min-h-0 flex-1 pb-2 pl-2">
              <div ref={treeContainer} className="h-full overflow-hidden">
                {treeSize.height > 100 && (
                  <SkeletonWhen loading={treeLoading} label="Loading files">
                  <Tree<FileTreeNode>
                    ref={tree}
                    onActivate={node => {
                      if (node.data.type === 'file') void selectFile(node.data.path)
                    }}
                    onToggle={path => {
                      if (tree.current?.isOpen(path)) void loadDirectory(path)
                    }}
                    className="file-tree"
                    rowClassName="file-tree-row"
                    openByDefault={false}
                    data={treeLoading ? PLACEHOLDER_TREE : nodes}
                    idAccessor="path"
                    width={treeSize.width}
                    height={treeSize.height}
                    rowHeight={38}
                    indent={15}
                    overscanCount={6}
                    searchTerm={filter}
                    selection={selectedPath || undefined}
                    dndBackend={noDragging}
                    disableDrag
                    disableDrop
                    disableEdit
                    disableMultiSelection
                  >
                    {props => <FileTreeRow
                      {...props}
                      loading={loadingPaths.has(props.node.data.path)}
                    />}
                  </Tree>
                  </SkeletonWhen>
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}

const NumberedCodeContent = memo(function NumberedCodeContent({ content, language }: { content: string; language: string }) {
  const { resolvedTheme } = useThemePreference()
  const syntaxStyle = prismSyntaxStyle(resolvedTheme)
  const rows = useMemo(() => {
    const syntaxTree = content.length <= 100_000 && refractor.registered(language)
      ? refractor.highlight(content, language) : null
    return syntaxTree
      ? splitSyntaxNodesAtLineBreaks(syntaxTree.children as createElementProps['node'][])
      : content.split('\n').map(line => [{ type: 'text' as const, value: line }])
  }, [content, language])
  const gutterWidth = `calc(${String(rows.length).length}ch + 1.25rem)`
  return (
    <pre
      style={{
        ...syntaxStyle['pre[class*="language-"]'],
        boxSizing: 'border-box',
        width: '100%',
        maxWidth: '100%',
        margin: 0,
        padding: '1rem 1rem 1rem 0',
        background: 'transparent',
        ...codeTypography,
        overflowX: 'hidden',
        tabSize: 4,
      }}
    >
      <code
        style={{
          ...syntaxStyle['code[class*="language-"]'],
          display: 'block',
          width: '100%',
          maxWidth: '100%',
          fontFamily: 'inherit',
          whiteSpace: 'normal',
          background: 'transparent',
        }}
      >
        {rows.map((tokens, rowIndex) => (
          <div
            key={`line-${rowIndex + 1}`}
            style={{
              display: 'grid',
              gridTemplateColumns: `${gutterWidth} minmax(0, 1fr)`,
              width: '100%',
              minWidth: 0,
              minHeight: '1.25rem',
              lineHeight: '1.25rem',
            }}
          >
            <span
              aria-hidden="true"
              style={{
                boxSizing: 'border-box',
                width: '100%',
                minWidth: 0,
                paddingLeft: '0.5rem',
                paddingRight: '0.75rem',
                color: 'var(--color-text-disabled)',
                textAlign: 'right',
                whiteSpace: 'nowrap',
                userSelect: 'none',
              }}
            >
              {rowIndex + 1}
            </span>
            <span
              style={{
                display: 'block',
                minWidth: 0,
                whiteSpace: 'pre-wrap',
                overflowWrap: 'break-word',
              }}
            >
              {tokens.map((node, nodeIndex) => createSyntaxElement({
                node,
                stylesheet: syntaxStyle,
                useInlineStyles: true,
                key: `${rowIndex}-${nodeIndex}`,
              }))}
            </span>
          </div>
        ))}
      </code>
    </pre>
  )
})

/** Code (a prompt, a diff, a file) still loading: the code view as a skeleton. */
function WorkbenchLoading({ label, className }: { label: string; className?: string }) {
  return <Skeleton label={label} className={cn('min-h-0 flex-1 overflow-hidden', className)}><NumberedCodeContent content={PLACEHOLDER_CODE} language="text" /></Skeleton>
}

function WorkbenchEmpty({ children }: { children: ReactNode }) {
  return <div className="flex flex-1 items-center justify-center text-sm text-[var(--color-text-muted)]">{children}</div>
}

/** `right`: the space a list covers beside it, so it is centered in what shows. */
function WorkbenchError({ error, right }: { error: string; right?: string }) {
  return (
    <div role="alert" style={{ paddingRight: right }} className="flex h-full min-w-0 flex-1 items-center justify-center px-4 py-8 text-center text-sm text-[var(--color-status-danger)] transition-[padding] duration-300 motion-reduce:transition-none">
      <p className="max-w-lg min-w-0 break-words">{error}</p>
    </div>
  )
}

