import { createElement, memo, type ReactNode, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Bot, ChevronDown, ChevronRight, Copy, FileDiff, FilePenLine, FileSearch, FileText, Globe2, List, Loader2, Redo2, Search, Terminal, Undo2, Wrench, type LucideIcon } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { RunningText } from '#nubols/components/ui/running-text'
import { RunningFor } from './RunningFor'
import { CommandText } from './CommandText'
import { cn } from '#nubols/lib/utils'
import { DiffCodeContent } from '../ui/DiffCodeContent'
import { Switch } from '#nubols/components/ui/switch'
import { capabilityMetadata } from '../ui/capability-metadata'
import { type ContentBlock, type ToolCallBlock as ToolCallBlockType } from '#nubols/hooks/useChat'
import { fetchCombinedChangePatch, fetchWorkspaceChange, mutateWorkspaceChange, type WorkspaceChange } from '#nubols/lib/api'
import {
  changeFromResult,
  isRulesDeferral,
  fallbackToolDisplay,
  legacyEditDiff,
  parseUnifiedDiff,
  toolActivityDescription,
  commandText,
  type DiffLine,
  labelIsCommandText,
} from '#nubols/lib/toolPresentation'

const toolResultFailed = toolCallFailed

import { ToolPermissionContext } from '#nubols/lib/toolPermissionContext'
import { RunningTerminalsContext, terminalLeftRunning } from '#nubols/lib/runningTerminalsContext'
import { TOOL_ENTRANCE } from '#nubols/lib/toolMotion'
import { FileLinkContext, WorkspacePathContext } from '#nubols/lib/fileLinks'
import { openContextMenu } from '#nubols/lib/contextMenu'
import { editsByFile, singleTarget, splitLiveGroup, toolCallFailed, toolGroupSummary, type ToolGroupKind } from '#nubols/lib/toolGroups'

/** Renders a non-tool block kept inside a group (a thinking summary between calls). */
export type GroupNoteRenderer = (block: ContentBlock) => ReactNode

/** Tools whose path is one file. */
const FILE_TOOLS = new Set(['read_file', 'write_file', 'edit_file', 'Read', 'Write', 'Edit'])

export const ToolCallCard = memo(function ToolCallCard({ toolCall }: { toolCall: ToolCallBlockType }) {
  const permissionTool = useContext(ToolPermissionContext)
  const leftRunning = terminalLeftRunning(toolCall, useContext(RunningTerminalsContext))
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<'tool' | 'raw'>('tool')
  const [viewTransitioning, setViewTransitioning] = useState(false)
  const [viewBlurring, setViewBlurring] = useState(false)
  const outputScrollerRef = useRef<HTMLDivElement>(null)
  const viewStartHeightRef = useRef<number | null>(null)
  const viewAnimationFrameRef = useRef<number | null>(null)
  const viewTransitionTimerRef = useRef<number | null>(null)
  const viewBlurTimerRef = useRef<number | null>(null)
  const initialChange = changeFromResult(toolCall.result)
  const [change, setChange] = useState<WorkspaceChange | null>(null)
  const [changeError, setChangeError] = useState('')
  const [changing, setChanging] = useState(false)
  const resolvePath = useContext(WorkspacePathContext)
  const written = FILE_TOOLS.has(toolCall.name) ? toolCall.args.path ?? toolCall.args.file_path : undefined
  const filePath = (typeof written === 'string' && resolvePath?.(written)) || undefined
  const pending = toolCall.result === undefined
  const display = toolCall.display ?? fallbackToolDisplay(toolCall.name, toolCall.args)
  const changeId = initialChange?.id
  const effectiveChange = change?.id === changeId ? change : initialChange
  const deferred = isRulesDeferral(toolCall.result)
  const failed = !deferred && toolResultFailed(toolCall.result)
  const activityState = pending ? 'running' : failed ? 'failed' : 'complete'
  const activity = deferred ? 'Project rules updated · tool deferred' : toolActivityDescription(toolCall.name, toolCall.args, activityState, toolCall.result)
  // A described command reads as prose; a bare command keeps the monospace look.
  const command = display.kind === 'command' ? commandText(toolCall.args) : ''
  const editDiffLines = useMemo(() => display.kind === 'edit'
    ? effectiveChange?.patch ? parseUnifiedDiff(effectiveChange.patch) : legacyEditDiff(toolCall.args)
    : [], [display.kind, effectiveChange, toolCall.args])
  const addedLines = editDiffLines.filter(line => line.kind === 'add').length
  const removedLines = editDiffLines.filter(line => line.kind === 'remove').length

  useEffect(() => {
    if (!changeId) return
    let active = true
    fetchWorkspaceChange(changeId)
      .then(current => { if (active) setChange(current) })
      .catch(() => { /* the immutable result still renders if the backend is offline */ })
    return () => { active = false }
  }, [changeId])

  useEffect(() => () => {
    if (viewAnimationFrameRef.current !== null)
      window.cancelAnimationFrame(viewAnimationFrameRef.current)
    if (viewTransitionTimerRef.current !== null)
      window.clearTimeout(viewTransitionTimerRef.current)
    if (viewBlurTimerRef.current !== null)
      window.clearTimeout(viewBlurTimerRef.current)
  }, [])

  useLayoutEffect(() => {
    const scroller = outputScrollerRef.current
    const startHeight = viewStartHeightRef.current
    if (!scroller || startHeight === null) return
    viewStartHeightRef.current = null

    if (viewAnimationFrameRef.current !== null)
      window.cancelAnimationFrame(viewAnimationFrameRef.current)

    // Measure the destination with its real scrollbar state, then animate from
    // the exact rendered height of the previous view. This makes a scrollbar
    // appearing or disappearing part of the height transition instead of a
    // separate layout change at either end.
    scroller.style.transition = 'none'
    scroller.style.overflow = 'auto'
    scroller.style.height = 'auto'
    const targetHeight = scroller.getBoundingClientRect().height
    scroller.style.height = `${startHeight}px`
    void scroller.offsetHeight
    scroller.style.overflow = 'hidden'

    viewAnimationFrameRef.current = window.requestAnimationFrame(() => {
      scroller.style.transition = 'height 300ms cubic-bezier(0.22, 1, 0.36, 1)'
      scroller.style.height = `${targetHeight}px`
      viewAnimationFrameRef.current = null
    })
  }, [view])

  const switchView = (raw: boolean) => {
    const nextView = raw ? 'raw' : 'tool'
    if (nextView === view) return
    if (viewTransitionTimerRef.current !== null)
      window.clearTimeout(viewTransitionTimerRef.current)
    if (viewBlurTimerRef.current !== null)
      window.clearTimeout(viewBlurTimerRef.current)
    viewStartHeightRef.current = outputScrollerRef.current?.getBoundingClientRect().height ?? null
    setViewTransitioning(true)
    setViewBlurring(true)
    setView(nextView)
    viewBlurTimerRef.current = window.setTimeout(() => {
      setViewBlurring(false)
      viewBlurTimerRef.current = null
    }, 90)
    viewTransitionTimerRef.current = window.setTimeout(() => {
      const scroller = outputScrollerRef.current
      if (scroller) {
        scroller.style.transition = ''
        scroller.style.height = 'auto'
        scroller.style.overflow = ''
      }
      setViewTransitioning(false)
      viewTransitionTimerRef.current = null
    }, 340)
  }

  const mutate = async () => {
    if (!effectiveChange || changing) return
    const action = effectiveChange.status === 'reverted' ? 'unrevert' : 'revert'
    setChanging(true)
    setChangeError('')
    try {
      setChange(await mutateWorkspaceChange(effectiveChange.id, action))
    } catch (error) {
      setChangeError(error instanceof Error ? error.message : String(error))
    } finally {
      setChanging(false)
    }
  }

  const rawPayload: Record<string, unknown> = {
    id: toolCall.id,
    item_id: toolCall.itemId,
    name: toolCall.name,
    args: toolCall.args,
  }
  if (toolCall.result !== undefined) rawPayload.result = toolCall.result

  const toolView = (
    <div className="min-w-0 font-mono text-ui-xs leading-5">
      {command && (
        <div className="whitespace-pre-wrap [overflow-wrap:anywhere] px-3 pb-2 text-[var(--color-text-primary)]">
          <span className="select-none text-[var(--color-text-subtle)]">$ </span><CommandText command={command} />
        </div>
      )}
      {pending
        ? <div className="px-3 pb-3 font-mono text-[var(--color-text-disabled)]">
            {permissionTool === toolCall
              ? 'Waiting for permission…'
              : 'Waiting for output…'}
          </div>
        : <ToolOutput toolCall={toolCall} displayKind={display.kind} diffLines={editDiffLines} />}
    </div>
  )
  const changeFooter = effectiveChange && (
        <div className="flex shrink-0 items-center gap-2 bg-[var(--color-surface-panel)] p-2 pr-4">
          <button
            onClick={mutate}
            disabled={changing}
            className="inline-flex h-(--control-height-xs) items-center justify-center gap-1.5 rounded-lg bg-[var(--color-surface-recessed)] pl-1.5 pr-2.5 text-ui-xs font-medium leading-none text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] disabled:opacity-40"
          >
            {changing
              ? <Loader2 size={10} className="animate-spin" />
              : effectiveChange.status === 'reverted' ? <Redo2 size={10} /> : <Undo2 size={10} />}
            {effectiveChange.status === 'reverted' ? 'Unrevert' : 'Revert'}
          </button>
          <span className={cn(
            'text-ui-2xs font-semibold uppercase tracking-widest select-none',
            effectiveChange.status === 'reverted' ? 'text-[var(--color-status-warning)]' : 'text-[var(--color-status-success)]',
          )}>{effectiveChange.status}</span>
          {changeError && <span className="text-ui-2xs text-[var(--color-status-danger)]">{changeError}</span>}
          {display.kind === 'edit' && (
            <span className="ml-auto inline-flex shrink-0 items-center gap-2 font-mono text-xs">
              <span className="text-[var(--color-status-success)]">+{addedLines}</span>
              <span className="text-[var(--color-status-danger)]">−{removedLines}</span>
            </span>
          )}
        </div>
  )
  const rawView = (
    <pre className="w-max min-w-full bg-transparent px-3 pb-3 font-mono text-ui-xs leading-5 text-[var(--color-text-muted)] whitespace-pre">
      {JSON.stringify(rawPayload, null, 2)}
    </pre>
  )

  return (
    <div className="my-1 w-full min-w-0 max-w-full text-ui-lg leading-7">
      <button
        type="button"
        onClick={() => setOpen(current => !current)}
        aria-expanded={open}
        data-file-path={filePath}
        data-file-mention={filePath && ''}
        onContextMenu={command ? event => openContextMenu(event, [{ label: 'Copy command', icon: <Copy size={14} />, onSelect: () => { void navigator.clipboard.writeText(command) } }]) : undefined}
        className="group/tool icon-row inline-flex min-w-0 max-w-full gap-2 rounded-lg py-1 text-left outline-none focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)] focus-visible:outline-offset-1"
      >
        <ToolActivityIcon name={toolCall.name} failed={failed} />
        <span className={cn(
          'flex min-w-0 text-sm max-sm:text-base',
          failed
            ? 'text-[var(--color-status-danger)] transition-colors group-hover/tool:text-[var(--color-status-danger-strong)]'
            : 'text-[var(--color-text-muted)] transition-colors group-hover/tool:text-[var(--color-text-primary)]',
        )}>
          <ActivityText text={activity} file={readFile(toolCall)} running={pending || leftRunning !== undefined} swapKey={toolCall.id ?? toolCall.name}
            className={cn(labelIsCommandText(toolCall.name, toolCall.args) && 'font-mono text-ui-md')} />
          {pending && display.kind === 'command' && permissionTool !== toolCall && toolCall.startedAtMs !== undefined && <RunningFor since={toolCall.startedAtMs} />}
          {leftRunning && <RunningFor since={leftRunning.started_at_ms} />}
        </span>
        {open
          ? <ChevronDown size={13} className="shrink-0 text-[var(--color-text-subtle)]" />
          : <ChevronRight size={13} className="shrink-0 text-[var(--color-text-subtle)] opacity-0 group-hover/tool:opacity-100 group-focus-visible/tool:opacity-100" />}
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="tool-content"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ height: { duration: 0.24, ease: [0.22, 1, 0.36, 1] }, opacity: { duration: 0.16 } }}
            className="min-w-0 max-w-full overflow-hidden"
          >
            <div className="mt-1 min-w-0 max-w-full overflow-hidden rounded-xl bg-[var(--color-surface-panel)]">
              <div className="flex min-h-(--control-height-md) items-center justify-between gap-3 px-3 py-1">
                <span className="min-w-0 truncate font-mono text-ui-xs leading-6 text-white/40 select-none">
                  {display.label}
                </span>
                <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-ui-xs leading-6 text-white/40">
                  <Switch
                    checked={view === 'raw'}
                    onCheckedChange={switchView}
                    aria-label="Show raw tool call"
                  />
                  <span>Raw</span>
                </label>
              </div>
              <div
                ref={outputScrollerRef}
                data-transitioning={viewTransitioning || undefined}
                className="tool-output-scroller w-full max-h-[24rem] min-w-0 max-w-full overflow-auto"
              >
                <AnimatePresence initial={false} mode="popLayout">
                  <motion.div
                    key={view}
                    initial={{ opacity: 0, y: 3 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -3 }}
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                    className={cn(
                      'w-full min-w-0 max-w-full transition-[filter] duration-100 ease-out',
                      viewBlurring && 'blur-[2px]',
                    )}
                  >
                    {view === 'raw' ? rawView : toolView}
                  </motion.div>
                </AnimatePresence>
              </div>
              {view === 'tool' && changeFooter}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
})

function toolIconFor(name: string): LucideIcon {
  const normalized = name.trim().replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[-\s]+/g, '_').toLowerCase()
  if (['create_subagent', 'control_subagent', 'update_subagent'].includes(normalized)) return Bot
  if (normalized === 'list_subagents' || normalized === 'list_files') return List
  if (normalized === 'bash' || normalized === 'shell') return Terminal
  if (normalized === 'edit_file' || normalized === 'write_file') return FilePenLine
  if (normalized === 'read_file') return FileText
  if (normalized === 'search_files') return FileSearch
  if (normalized === 'workspace_changes') return FileDiff
  if (normalized === 'load_skill') return capabilityMetadata.skills.icon
  if (normalized === 'load_mcp' || normalized.startsWith('mcp:')) return capabilityMetadata.mcps.icon
  if (normalized.includes('command')) return capabilityMetadata.commands.icon
  if (normalized.includes('hook')) return capabilityMetadata.hooks.icon
  if (normalized.includes('rule') || normalized.includes('instruction')) return capabilityMetadata.rules.icon
  if (normalized === 'web_search') return Search
  if (normalized === 'web_fetch') return Globe2
  return Wrench
}

function ToolActivityIcon({ name, failed }: { name: string; failed: boolean }) {
  const Icon = toolIconFor(name)
  return createElement(Icon, {
    size: 13,
    'aria-hidden': true,
    className: cn(
      'shrink-0 transition-colors',
      failed
        ? 'text-[var(--color-status-danger)]'
        : 'text-[var(--color-text-subtle)]',
    ),
  })
}

function ToolOutput({
  toolCall,
  displayKind,
  diffLines,
}: {
  toolCall: ToolCallBlockType
  displayKind: string
  diffLines: DiffLine[]
}) {
  const result = toolCall.result
  if (!result) return <EmptyToolOutput />
  if (isRulesDeferral(result)) {
    return <div className="px-3 py-2 text-ui-sm leading-5 text-[var(--color-text-muted)]">Execution was deferred so the agent could review updated project instructions before retrying.</div>
  }
  if (typeof result.error === 'string') {
    return <div className="bg-[var(--color-status-danger-surface)] px-3 py-2 text-left font-mono text-ui-xs leading-5 text-[var(--color-status-danger)] whitespace-pre-wrap">error: {result.error}</div>
  }
  if ((toolCall.name === 'read_file' || toolCall.name === 'ReadFile') && typeof result.content === 'string') {
    return <ReadFileOutput result={result} />
  }
  if ((toolCall.name === 'load_skill' || toolCall.name === 'LoadSkill') && typeof result.content === 'string') {
    return <SkillOutput content={result.content} />
  }
  const messageTool = toolCall.name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()
  if (messageTool === 'send_message') {
    return <div className="space-y-2 px-3 py-3 text-ui-sm text-[var(--color-text-muted)]">
      <div>To <strong className="text-[var(--color-text-primary)]">{String(result.title ?? toolCall.args.session ?? '')}</strong></div>
      <div className="whitespace-pre-wrap break-words">{String(toolCall.args.message ?? '')}</div>
    </div>
  }
  if (messageTool === 'list_sessions' && Array.isArray(result.sessions)) {
    return <div className="space-y-1 px-3 py-3 text-ui-sm text-[var(--color-text-muted)]">
      {result.sessions.length ? result.sessions.map((session, index) => {
        const entry = session && typeof session === 'object' ? session as { id?: string; title?: string } : null
        return <div key={index}>{entry?.title || entry?.id || String(session)}</div>
      }) : 'No other sessions'}
    </div>
  }
  if (displayKind === 'silent') return <EmptyToolOutput />

  if (displayKind === 'edit') {
    return <DiffOutput lines={diffLines} path={changeFromResult(result)?.path ?? (typeof toolCall.args.path === 'string' ? toolCall.args.path : '')} />
  }

  if (displayKind === 'list' && Array.isArray(result.entries)) {
    return (
      <div className="min-w-max bg-transparent px-3 pb-3 font-mono text-[var(--color-text-muted)]">
        {result.entries.map((entry, index) => {
          const path = entry && typeof entry === 'object' && 'path' in entry
            ? String((entry as { path: unknown }).path)
            : JSON.stringify(entry)
          return <div key={index} className="truncate">{path}</div>
        })}
        {result.truncated === true && <div>…</div>}
      </div>
    )
  }

  const output = formatResult(result)
  if (!output) return <EmptyToolOutput />
  return (
    <pre className="bg-transparent px-3 pb-3 font-mono text-[var(--color-text-muted)] whitespace-pre-wrap [overflow-wrap:anywhere]">
      {output}
    </pre>
  )
}

function SkillOutput({ content }: { content: string }) {
  return (
    <pre className="bg-transparent px-3 pb-3 font-mono text-ui-xs leading-5 text-[var(--color-text-muted)] whitespace-pre-wrap [overflow-wrap:anywhere]">
      {content}
    </pre>
  )
}

function ReadFileOutput({ result }: { result: Record<string, unknown> }) {
  const start = typeof result.line_start === 'number' ? result.line_start : 1
  const lines = String(result.content).split(/\r?\n/)
  if (lines.length > 1 && lines.at(-1) === '') lines.pop()
  const numberWidth = Math.max(1, String(start + Math.max(0, lines.length - 1)).length)
  return (
    <div className="min-w-max bg-transparent pb-3 font-mono text-ui-xs leading-5">
      {lines.map((line, index) => (
        <div key={index} className="flex min-w-0 items-start">
          <span
            className="flex-shrink-0 border-r border-[var(--color-border-subtle)] px-2 text-right text-[var(--color-text-subtle)] select-none"
            style={{ width: `calc(${numberWidth}ch + 1rem)` }}
          >
            {start + index}
          </span>
          <span className="px-3 text-[var(--color-text-muted)] whitespace-pre">
            {line || ' '}
          </span>
        </div>
      ))}
      {result.truncated === true && (
        <div className="flex">
          <span style={{ width: `calc(${numberWidth}ch + 1rem)` }} className="flex-shrink-0 border-r border-[var(--color-border-subtle)]" />
          <span className="px-3 text-[var(--color-status-warning)]">… truncated</span>
        </div>
      )}
      </div>
  )
}

function EmptyToolOutput() {
  return <div className="px-3 pb-3 text-ui-xs italic text-[var(--color-text-disabled)]">No output</div>
}

function DiffOutput({ lines, path }: { lines: DiffLine[]; path: string }) {
  if (lines.length === 0) return <EmptyToolOutput />
  return <DiffCodeContent lines={lines} path={path} style={{ fontSize: 'var(--text-ui-xs)' }} />
}

function formatResult(result: Record<string, unknown>): string {
  if ('output' in result && typeof result.output === 'string') {
    // Moved to a background terminal: still running, no exit code yet.
    if (result.running === true) return `running in terminal '${String(result.terminal ?? '')}'\n` + result.output
    const code = 'exit_code' in result ? Number(result.exit_code) : 0
    return (code !== 0 ? `exit ${code}\n` : '') + result.output
  }
  if ('error' in result && typeof result.error === 'string') return result.error
  return JSON.stringify(result, null, 2)
}

/**
 * Consecutive explore or edit calls folded into one row ("Explored 6 files ·
 * 5 searches"). Opening it lists each call as its own row, indented.
 */
/** The file a finished read names, or undefined. */
function readFile(toolCall: ToolCallBlockType): string | undefined {
  if (toolCall.name !== 'read_file' && toolCall.name !== 'Read') return undefined
  const path = toolCall.args.path ?? toolCall.args.file_path
  return typeof path === 'string' && path && toolCall.result !== undefined && !toolCallFailed(toolCall.result) ? path : undefined
}

/**
 * The file in a "Read file" row: a click opens it in the Files panel, the rest
 * of the row still unfolds the call. It sits inside the row's button, so it is
 * for the pointer; the keyboard has the row's file menu. A file outside the
 * workspace cannot open there and stays plain.
 */
function ReadFileName({ written }: { written: string }) {
  const path = useContext(WorkspacePathContext)?.(written)
  const openFile = useContext(FileLinkContext)
  if (!path || !openFile) return written
  return (
    <span
      data-file-path={path}
      data-file-mention=""
      onClick={event => { if (openFile(written)) event.stopPropagation() }}
      className="cursor-pointer text-[var(--color-text-primary)] underline-offset-2 hover:underline"
    >{written}</span>
  )
}

/**
 * A tool row's label. A new label for the same call ("Reading" becoming
 * "Read") changes in place; a different subject fades out, then the new one
 * fades in on the same line, so two labels never overlap.
 */
function ActivityText({ text, file, running = false, swapKey, className }: { text: string; file?: string; running?: boolean; swapKey?: string; className?: string }) {
  const linked = file && !running && text.endsWith(file)
  return (
    <span className="grid min-w-0">
      <AnimatePresence initial={false} mode="wait">
        <motion.span
          key={swapKey ?? text}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.18, ease: 'easeOut' } }}
          exit={{ opacity: 0, transition: { duration: 0.1, ease: 'easeIn' } }}
          className={cn('min-w-0 truncate [grid-area:1/1]', className)}
        >
          {running ? <RunningText text={text} /> : linked ? <>{text.slice(0, -file.length)}<ReadFileName written={file} /></> : text}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}

/**
 * Groups the user opened, by their first call. A live group's summary row is
 * rebuilt as calls join it and as the run settles, so its open state lives
 * here instead of in the row, and a call moving into an open group keeps it open.
 */
const openGroups = new Set<string>()

export const ToolGroupRow = memo(function ToolGroupRow({ kind, blocks, entries, renderNote }: {
  kind: ToolGroupKind; blocks: ToolCallBlockType[]; entries?: ContentBlock[]; renderNote?: GroupNoteRenderer
}) {
  const groupId = blocks[0]?.id
  const [open, setOpenState] = useState(() => groupId !== undefined && openGroups.has(groupId))
  const setOpen = (update: (current: boolean) => boolean) => setOpenState(current => {
    const next = update(current)
    if (groupId !== undefined) {
      if (next) openGroups.add(groupId)
      else openGroups.delete(groupId)
    }
    return next
  })
  const files = useMemo(() => kind === 'edit' ? editsByFile(blocks) : [], [kind, blocks])
  const lines = useEditedFileLines(files)
  // The same call repeated reads as that call; anything else, as a summary.
  const last = blocks[blocks.length - 1]
  const single = singleTarget(blocks)
  const label = single ? toolActivityDescription(last.name, last.args, 'complete', last.result) : toolGroupSummary(kind, blocks)
  const Icon = single ? toolIconFor(last.name) : kind === 'edit' ? FilePenLine : kind === 'command' ? Terminal : FileSearch
  // Opened, a group shows its calls and the thinking between them, in order.
  const shown = entries ?? blocks
  return (
    <div data-tool-group={kind} className="my-1 w-full min-w-0 max-w-full text-ui-lg leading-7">
      <button
        type="button"
        onClick={() => setOpen(current => !current)}
        aria-expanded={open}
        className="group/tool icon-row inline-flex min-w-0 max-w-full gap-2 rounded-lg py-1 text-left outline-none focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)] focus-visible:outline-offset-1"
      >
        {createElement(Icon, { size: 13, 'aria-hidden': true, className: 'shrink-0 text-[var(--color-text-subtle)]' })}
        <span className="min-w-0 text-sm max-sm:text-base text-[var(--color-text-muted)] transition-colors group-hover/tool:text-[var(--color-text-primary)]">
          <ActivityText text={label} file={single ? readFile(last) : undefined} className={cn(single && labelIsCommandText(last.name, last.args) && 'font-mono text-ui-md')} />
        </span>
        {open
          ? <ChevronDown size={13} className="shrink-0 text-[var(--color-text-subtle)]" />
          : <ChevronRight size={13} className="shrink-0 text-[var(--color-text-subtle)] opacity-0 group-hover/tool:opacity-100 group-focus-visible/tool:opacity-100" />}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="tool-group"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ height: { duration: 0.24, ease: [0.22, 1, 0.36, 1] }, opacity: { duration: 0.16 } }}
            className="min-w-0 max-w-full overflow-hidden"
          >
            {kind === 'edit'
              ? <EditGroupContent files={files} lines={lines} />
              : <div className="ml-[6px] flex min-w-0 max-w-full flex-col border-l border-[var(--color-border-subtle)] pl-4">
                  {shown.map((block, index) => (
                    <div key={(block.type === 'tool_call' && block.id) || index} className="min-w-0 max-w-full">
                      {block.type === 'tool_call' ? <ToolCallCard toolCall={block} /> : renderNote?.(block)}
                    </div>
                  ))}
                </div>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
})

function editLines(block: ToolCallBlockType): DiffLine[] {
  const change = changeFromResult(block.result)
  return change?.patch ? parseUnifiedDiff(change.patch) : legacyEditDiff(block.args)
}

type EditedFile = { path: string; blocks: ToolCallBlockType[] }

/**
 * Each file's edits in a group as one diff: the runtime's net patch from
 * before the first edit to after the last, with three lines of context.
 * Fetched as soon as the group appears, so opening it never changes size
 * mid-animation. Older runtimes, or edits without a recorded change, show
 * each edit's own hunks one after another.
 */
function useEditedFileLines(files: EditedFile[]): Map<string, DiffLine[]> {
  const [combined, setCombined] = useState<Map<string, DiffLine[]>>(() => new Map())
  const requests = files.map(file => {
    const changes = file.blocks.map(block => changeFromResult(block.result))
    const complete = changes.every(Boolean)
    return { path: file.path, from: complete ? changes[0]!.id : '', to: complete ? changes.at(-1)!.id : '' }
  })
  const requestKey = requests.map(request => `${request.path}:${request.from}:${request.to}`).join('|')
  useEffect(() => {
    let active = true
    for (const request of requestKey.split('|').map(part => part.split(':'))) {
      const [path, from, to] = request
      if (!from || !to) continue
      fetchCombinedChangePatch(from, to)
        .then(patch => { if (active) setCombined(current => new Map(current).set(path, parseUnifiedDiff(patch))) })
        .catch(() => { /* keep the per-edit hunks */ })
    }
    return () => { active = false }
  }, [requestKey])
  return useMemo(() => new Map(files.map(file => [file.path, combined.get(file.path)
    ?? file.blocks.flatMap((block, index) => [...(index > 0 ? [{ kind: 'meta' as const, text: '…' }] : []), ...editLines(block)])])),
  [files, combined])
}

function EditedFileDiff({ path, lines }: { path: string; lines: DiffLine[] }) {
  const added = lines.filter(line => line.kind === 'add').length
  const removed = lines.filter(line => line.kind === 'remove').length
  return (
    <div data-edited-file className="min-w-0 max-w-full overflow-hidden rounded-xl bg-[var(--color-surface-panel)]">
      <div className="flex min-h-(--control-height-md) items-center justify-between gap-3 px-3 py-1">
        <span className="min-w-0 truncate font-mono text-ui-xs leading-6 text-white/40 select-none">{path}</span>
        <span className="inline-flex shrink-0 items-center gap-2 font-mono text-xs">
          <span className="text-[var(--color-status-success)]">+{added}</span>
          <span className="text-[var(--color-status-danger)]">−{removed}</span>
        </span>
      </div>
      <div className="max-h-[24rem] min-w-0 max-w-full overflow-auto">
        <DiffCodeContent lines={lines} path={path} style={{ fontSize: 'var(--text-ui-xs)' }} />
      </div>
    </div>
  )
}

/** "Edited selector.cc" inside a multi-file group; opening it shows that file's diff. */
function EditedFileRow({ path, lines }: { path: string; lines: DiffLine[] }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="my-1 w-full min-w-0 max-w-full text-ui-lg leading-7">
      <button
        type="button"
        onClick={() => setOpen(current => !current)}
        aria-expanded={open}
        className="group/tool icon-row inline-flex min-w-0 max-w-full gap-2 rounded-lg py-1 text-left outline-none focus-visible:[outline:var(--focus-ring-width)_solid_var(--focus-ring-color-strong)] focus-visible:outline-offset-1"
      >
        <FilePenLine size={13} aria-hidden="true" className="shrink-0 text-[var(--color-text-subtle)]" />
        <span className="min-w-0 truncate text-sm max-sm:text-base text-[var(--color-text-muted)] transition-colors group-hover/tool:text-[var(--color-text-primary)]">
          Edited {path.split('/').filter(Boolean).pop() ?? path}
        </span>
        {open
          ? <ChevronDown size={13} className="shrink-0 text-[var(--color-text-subtle)]" />
          : <ChevronRight size={13} className="shrink-0 text-[var(--color-text-subtle)] opacity-0 group-hover/tool:opacity-100 group-focus-visible/tool:opacity-100" />}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="edited-file"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ height: { duration: 0.24, ease: [0.22, 1, 0.36, 1] }, opacity: { duration: 0.16 } }}
            className="min-w-0 max-w-full overflow-hidden"
          >
            <div className="mt-1"><EditedFileDiff path={path} lines={lines} /></div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** One file: its diff. Several: a row per file, each opening its own diff. */
function EditGroupContent({ files, lines }: { files: EditedFile[]; lines: Map<string, DiffLine[]> }) {
  if (files.length === 1)
    return <div className="mt-1"><EditedFileDiff path={files[0].path} lines={lines.get(files[0].path) ?? []} /></div>
  return (
    <div className="ml-[6px] flex min-w-0 max-w-full flex-col border-l border-[var(--color-border-subtle)] pl-4">
      {files.map(file => (
        <div key={file.path} className="min-w-0 max-w-full">
          <EditedFileRow path={file.path} lines={lines.get(file.path) ?? []} />
        </div>
      ))}
    </div>
  )
}

/**
 * A run the agent is still working through: a summary of its earlier calls,
 * and under it one line for what the agent is doing now, its current call or
 * the thinking after its last call (`activity`). The group keeps those two
 * lines while it runs, and each change crossfades in place, so a new call or
 * a pause to think never adds, removes or shifts a row.
 */
export const LiveToolGroup = memo(function LiveToolGroup({ kind, blocks, entries, renderNote, live = true, activity }: {
  kind: ToolGroupKind; blocks: ToolCallBlockType[]; entries?: ContentBlock[]; renderNote?: GroupNoteRenderer; live?: boolean
  activity?: ReactNode
}) {
  const split = splitLiveGroup(blocks)
  // While the agent thinks, every call is finished and the summary covers them all.
  const thinking = live && activity !== undefined
  const earlier = thinking ? blocks : split.earlier
  const current = thinking ? null : split.current
  // A settled run (the agent wrote text after it) is one summary row. The
  // group stays mounted when it settles, so the current line can fade out
  // without leaving its space: the text that follows takes that line.
  const call = !live ? null : earlier.length === 0 ? current : singleTarget(earlier) ? earlier[earlier.length - 1] : null
  // A settled group opens to every call and the thinking between them; a live
  // summary covers only the earlier calls.
  const first = call ? <ToolCallCard toolCall={call} />
    : <ToolGroupRow kind={kind} blocks={live ? earlier : blocks} entries={live ? undefined : entries} renderNote={renderNote} />
  // Each summary state is its own line, so a call joining it ("Read 2 files"
  // to "Read 2 files, searched 1 pattern") crossfades in place like the step
  // from a single call to the summary, instead of the text snapping.
  // A call without an id (some providers send an empty one) is keyed by its
  // place in the run: a shared key would make each new call the same line
  // with new text, skipping the crossfade.
  const callKey = (block: ToolCallBlockType) => `call:${block.id || `at${blocks.indexOf(block)}`}`
  const firstKey = call ? callKey(call) : `summary:${live ? earlier.length : blocks.length}`
  const second = !live || earlier.length === 0 ? null
    : thinking ? { key: 'thinking', node: activity }
    : current ? { key: callKey(current), node: <ToolCallCard toolCall={current} /> } : null
  // popLayout: the leaving line is lifted out of the flow at its place while
  // the arriving one takes it, so the two overlap instead of blinking.
  return (
    <div data-live-tool-group={kind} className="relative flex w-full min-w-0 max-w-full flex-col">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.div
          key={firstKey}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.2, ease: 'easeOut' } }}
          exit={{ opacity: 0, transition: { duration: 0.14, ease: 'easeIn' } }}
          className="min-w-0 max-w-full"
        >
          {first}
        </motion.div>
      </AnimatePresence>
      <AnimatePresence initial={false} mode="popLayout">
        {second && (
          <motion.div
            key={second.key}
            initial={{ opacity: 0, filter: `blur(${TOOL_ENTRANCE.blur}px)` }}
            animate={{ opacity: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, transition: { duration: 0.12, ease: 'easeIn' } }}
            transition={{ duration: TOOL_ENTRANCE.duration, ease: 'easeOut' }}
            className="min-w-0 max-w-full"
          >
            {second.node}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
})
