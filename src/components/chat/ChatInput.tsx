import { createElement, useLayoutEffect, useState, useRef, useCallback, useEffect, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowUp, Square, Paperclip, ChevronDown, Bot, Folder, LoaderCircle, SquareTerminal } from 'lucide-react'
import { uploadAttachment, deleteAttachment, fetchCommands, type QueueItem, type RuntimeCommand, type TerminalItem } from '#nubols/lib/api'
import { matchingCommands, slashCommandToken } from '#nubols/lib/commandPalette'
import { cn } from '#nubols/lib/utils'
import { composerEnterSubmits, touchComposerInput } from '#nubols/lib/composerKeyboard'
import { Popover, PopoverContent, PopoverTrigger } from '#nubols/components/ui/popover'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '#nubols/components/ui/tooltip'
import { RuntimeModelSelector } from '../ui/runtime-model-selector'
import { HoverMenu } from '#nubols/components/ui/hover-menu'
import { AgentDetailPanel } from './AgentDetailPanel'
import { getRuntimeHostServices } from '../../runtime/hostServices'
import { AttachmentPreview } from './AttachmentPreview'
import { hookIcon } from '../../lib/hookPresentation'
import { runningTerminalsSummary, runningTime, terminalLabel } from '../../lib/runningTerminals'
import { editImageTokens, imageSpans } from '../../lib/imageInput'
import { projectDirectoryLabel as projectLabel } from '../../lib/workspacePath'
import { FormMessage } from '#nubols/components/ui/form'
import { SecurityModeSelect } from '#nubols/components/ui/security-mode-select'
import { type AgentInfo, type ModelInfo, type ReasoningEffort, type ReasoningEffortChoice, type SecurityMode, type SessionInfo } from '#nubols/lib/api'

interface Props {
  onSend: (text: string, files?: File[]) => void | Promise<void>
  onAbort: () => void
  streaming: boolean
  disabled?: boolean
  placeholder?: string
  session: SessionInfo | null
  agents: AgentInfo[]
  pendingAgent: string | null
  onSwitchAgent: (name: string | null) => void
  lockedAgent?: string
  securityMode?: SecurityMode
  securityModeOverride?: Exclude<SecurityMode, 'default'> | null
  onSwitchSecurityMode?: (mode: SecurityMode) => void
  cwd?: string
  workspaceRoot?: string
  onSwitchCwd?: (path: string) => Promise<void>
  reasoningEffort?: ReasoningEffort
  reasoningEffortOverride?: ReasoningEffort | null
  inheritedReasoningEffort?: ReasoningEffort
  onSwitchReasoningEffort?: (effort: ReasoningEffortChoice) => void
  models?: ModelInfo[]
  model?: string
  modelOverride?: string | null
  inheritedModel?: string
  onSwitchModel?: (model: string | 'default') => void
  priorityPanel?: ReactNode
  onPriorityPanelHeightChange?: (height: number) => void
  /** A turn is running: sending queues the message. */
  busy?: boolean
  /** What waits to run next: the user's messages and hooks, in order. */
  queue?: QueueItem[]
  onSteerQueued?: (id: string) => Promise<void>
  onTakeBackQueued?: (id: string) => Promise<string>
  /** The chat's running terminals (background commands, REPLs). */
  terminals?: TerminalItem[]
  onStopTerminal?: (name: string) => Promise<void>
}

/** The chat's running terminals: one line that opens to each with its running time and Stop. */
function RunningTerminals({ items, onStop }: { items: TerminalItem[]; onStop?: (name: string) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [stopping, setStopping] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!open) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [open])
  const stop = (name: string) => {
    setStopping(name)
    void onStop?.(name).catch(() => {}).finally(() => setStopping(current => current === name ? null : current))
  }
  return (
    <div className="flex flex-col" aria-label="Running terminals">
      <button type="button" onClick={() => { setNow(Date.now()); setOpen(value => !value) }} aria-expanded={open}
        className="flex min-w-0 items-center gap-2 px-4 py-1.5 text-left text-[12px] text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]">
        <SquareTerminal size={12} className="shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{runningTerminalsSummary(items)}</span>
        <ChevronDown size={12} className={cn('shrink-0 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && items.map(item => (
        <div key={item.name} className="flex min-w-0 items-center gap-2 px-4 py-1.5 text-[13px]">
          <span className="max-w-[35%] shrink-0 truncate font-mono text-[12px] text-[var(--color-text-muted)]">{item.name}</span>
          <span className="min-w-0 flex-1 truncate text-[var(--color-text-secondary)]" title={item.command}>{terminalLabel(item)}</span>
          <span className="shrink-0 text-[11px] tabular-nums text-[var(--color-text-muted)]">{runningTime(item.started_at_ms, now)}</span>
          <button type="button" onClick={() => stop(item.name)} disabled={stopping === item.name} title="Stop this terminal"
            className="shrink-0 rounded-md px-2 py-0.5 text-[11px] text-[var(--color-text-muted)] hover:bg-white/[0.07] hover:text-[var(--color-text-primary)] disabled:opacity-50">
            {stopping === item.name ? 'Stopping…' : 'Stop'}
          </button>
        </div>
      ))}
    </div>
  )
}

/** The chat's queue above the composer, like the TUI's: your messages and hooks, in run order. */
function QueueList({ items, onSteer, onTakeBack, heldCommand, onCancelHeld }: {
  items: QueueItem[]
  onSteer?: (id: string) => void
  onTakeBack?: (id: string) => void
  /** A slash command typed during a reply; the composer sends it when the reply ends. */
  heldCommand?: string | null
  onCancelHeld?: () => void
}) {
  return (
    <div className="flex flex-col" aria-label="Queued">
      {/* The panel has pt-2; pt-2 more puts the heading as far from the top as the rows are from the sides (16px). */}
      <p className="px-4 pb-1 pt-2 text-[11px] text-[var(--color-text-muted)]">Queued · runs after the current reply</p>
      {heldCommand && (
        <div className="flex min-w-0 items-center gap-2 px-4 py-1.5 text-[13px]">
          <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-[var(--color-text-secondary)]">{heldCommand}</span>
          <button type="button" onClick={onCancelHeld} title="Take it back to edit"
            className="shrink-0 rounded-md px-2 py-0.5 text-[11px] text-[var(--color-text-muted)] hover:bg-white/[0.07] hover:text-[var(--color-text-primary)]">
            Edit
          </button>
        </div>
      )}
      {items.map(item => item.kind === 'hook' ? (
        <div key={item.id} className="flex min-w-0 items-center gap-2 px-4 py-1.5 text-[12px] text-[var(--color-text-muted)]">
          <QueuedHookIcon source={item.source} hook={item.label} />
          <span className="min-w-0 truncate">{item.label}</span>
        </div>
      ) : (
        <div key={item.id} className="flex min-w-0 items-center gap-2 px-4 py-1.5 text-[13px]">
          <span className="min-w-0 flex-1 truncate text-[var(--color-text-secondary)]">{item.label}</span>
          {item.steer
            ? <span className="shrink-0 text-[11px] text-[var(--color-text-muted)]">Next</span>
            : (
              <>
                <button type="button" onClick={() => onSteer?.(item.id)} title="Send this into the current reply now, without stopping it"
                  className="shrink-0 rounded-md px-2 py-0.5 text-[11px] text-[var(--color-text-muted)] hover:bg-white/[0.07] hover:text-[var(--color-text-primary)]">
                  Steer
                </button>
                <button type="button" onClick={() => onTakeBack?.(item.id)} title="Take it back to edit"
                  className="shrink-0 rounded-md px-2 py-0.5 text-[11px] text-[var(--color-text-muted)] hover:bg-white/[0.07] hover:text-[var(--color-text-primary)]">
                  Edit
                </button>
              </>
            )}
        </div>
      ))}
    </div>
  )
}

/** The same icon the chat shows for this hook once it runs. */
function QueuedHookIcon({ source, hook }: { source?: string; hook: string }) {
  return createElement(hookIcon({ source, hook }), { size: 12, className: 'shrink-0', 'aria-hidden': true })
}

function isImageFile(file: File) {
  return file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(file.name)
}

function formatAgentName(agentName: string): string {
  return agentName
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, char => char.toUpperCase())
}

async function pickProjectDirectory(): Promise<string | null> {
  return getRuntimeHostServices().chooseDirectory?.() ?? null
}

export function ChatInput({ onSend, onAbort, streaming, disabled, placeholder, agents, pendingAgent, onSwitchAgent, lockedAgent, securityMode = 'default', securityModeOverride, onSwitchSecurityMode, cwd = '.', workspaceRoot, onSwitchCwd, reasoningEffort = 'medium', reasoningEffortOverride = null, inheritedReasoningEffort = 'medium', onSwitchReasoningEffort, models = [], model = '', modelOverride = null, inheritedModel = '', onSwitchModel, priorityPanel, onPriorityPanelHeightChange, busy = streaming, queue = [], onSteerQueued, onTakeBackQueued, terminals = [], onStopTerminal }: Props) {
  const reduceMotion = useReducedMotion()
  const priorityPanelRef = useRef<HTMLDivElement>(null)
  // Panels that stay above the composer (an approval, the queue) reserve
  // room under the last message; the slash-command list is a passing popup.
  const reservedPanel = priorityPanel ? 'priority' : queue.length || terminals.length ? 'queue' : null
  useEffect(() => {
    const panel = priorityPanelRef.current
    if (!reservedPanel || !panel) {
      onPriorityPanelHeightChange?.(0)
      return
    }
    const measure = () => onPriorityPanelHeightChange?.(Math.ceil(panel.getBoundingClientRect().height))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(panel)
    return () => observer.disconnect()
  }, [reservedPanel, onPriorityPanelHeightChange])
  const [value, setValue]     = useState('')
  const [files, setFiles]     = useState<File[]>([])
  const filesRef = useRef(files)
  useLayoutEffect(() => { filesRef.current = files }, [files])
  const [uploading, setUploading] = useState(false)
  const [pickingFiles, setPickingFiles] = useState(false)
  const [attachmentStatusReady, setAttachmentStatusReady] = useState(false)
  const attachmentStatusActive = uploading && !pickingFiles
  // Fast local updates should not insert a loading row into the image animation.
  useEffect(() => {
    const timer = window.setTimeout(() => setAttachmentStatusReady(attachmentStatusActive), attachmentStatusActive ? 250 : 0)
    return () => window.clearTimeout(timer)
  }, [attachmentStatusActive])
  const showAttachmentStatus = attachmentStatusActive && attachmentStatusReady

  const [sendError, setSendError] = useState('')
  const [attachmentError, setAttachmentError] = useState('')
  const attachmentOperation = useRef<AbortController | null>(null)
  useEffect(() => () => { attachmentOperation.current?.abort(); attachmentOperation.current = null }, [])
  const uploadedPaths = useRef(new Map<File, string>())
  const localFiles = useRef(new Set<File>())
  const pastedImages = useRef(new Map<File, string>())
  const clipboardFiles = useRef(new Set<File>())
  const nextImage = useRef(1)
  const [agentOpen, setAgentOpen] = useState(false)
  const [projectOpen, setProjectOpen] = useState(false)
  const [projectPath, setProjectPath] = useState(cwd)
  const [projectError, setProjectError] = useState('')
  const [projectPicking, setProjectPicking] = useState(false)
  const [commands, setCommands] = useState<RuntimeCommand[]>([])
  const [commandIndex, setCommandIndex] = useState(-1)
  const [cursor, setCursor] = useState(0)
  const [dismissedCommand, setDismissedCommand] = useState<string | null>(null)

  useEffect(() => {
    void fetchCommands().then(setCommands).catch(() => setCommands([]))
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => setProjectPath(cwd), 0)
    return () => window.clearTimeout(timer)
  }, [cwd])
  useEffect(() => {
    if (!streaming) return
    const timer = window.setTimeout(() => {
      setAgentOpen(false)
      setProjectOpen(false)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [streaming])

  const selectedAgent = lockedAgent ?? pendingAgent
  const effectiveSecurityOverride = securityModeOverride === undefined
    ? (securityMode === 'default' ? null : securityMode)
    : securityModeOverride
  const defaultAgent = agents.find(agent => agent.name === 'Default')
  const configuredAgents = agents.filter(agent => agent.name !== 'Default')

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const activeAgentRef = useRef<HTMLButtonElement>(null)
  const attachmentStripRef = useCallback((row: HTMLDivElement | null) => {
    if (!row) return
    const scroll = (event: WheelEvent) => {
      if (!event.shiftKey || row.scrollWidth <= row.clientWidth) return
      event.preventDefault()
      const delta = event.deltaX || event.deltaY
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? row.clientWidth : 1
      row.scrollLeft += delta * unit
    }
    row.addEventListener('wheel', scroll, { passive: false })
    return () => row.removeEventListener('wheel', scroll)
  }, [])

  useEffect(() => {
    if (agentOpen) requestAnimationFrame(() => activeAgentRef.current?.focus())
  }, [agentOpen])

  const [heldCommand, setHeldCommand] = useState<string | null>(null)
  const submit = useCallback(() => {
    const text = value.trim()
    // While a turn runs, the message queues; attachment paths travel in its text.
    if (!text || uploading || files.some(file => !uploadedPaths.current.has(file))) return
    // The runtime runs slash commands only as a direct send, not from its queue:
    // hold a command typed during a reply and send it when the reply ends.
    if (busy && text.startsWith('/') && !files.length) {
      setHeldCommand(text)
      setValue('')
      if (textareaRef.current) textareaRef.current.style.height = 'auto'
      return
    }
    setSendError('')
    setValue('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
    const attachments = files.length ? [...files] : undefined
    const imageLabels = new Map(pastedImages.current)
    pastedImages.current.clear()
    nextImage.current = 1
    setFiles([])
    void (async () => {
      const paths = (attachments ?? []).map(file => `${imageLabels.has(file) ? imageLabels.get(file) + '\t' : ''}${uploadedPaths.current.get(file)!}`)
      await onSend(paths.length ? `${text}\n\nAttached files:\n${paths.join('\n')}` : text)
      for (const file of attachments ?? []) { uploadedPaths.current.delete(file); localFiles.current.delete(file); clipboardFiles.current.delete(file) }
    })().catch(error => {
      setValue(text)
      if (attachments) setFiles(attachments)
      pastedImages.current = imageLabels
      nextImage.current = Math.max(1, ...[...imageLabels.values()].map(label => Number(label.match(/\d+/)?.[0]) + 1))
      setSendError(error instanceof Error ? error.message : String(error))
    })
  }, [value, busy, uploading, files, onSend])

  useEffect(() => {
    if (busy || !heldCommand) return
    const command = heldCommand
    let cancelled = false
    // Sent from a microtask so a re-run effect (Strict Mode) cancels the first.
    void Promise.resolve().then(() => {
      if (cancelled) return
      setHeldCommand(null)
      return onSend(command)
    }).catch(error => {
      setValue(current => current || command)
      setSendError(error instanceof Error ? error.message : String(error))
    })
    return () => { cancelled = true }
  }, [busy, heldCommand, onSend])
  const cancelHeld = () => {
    if (heldCommand) setValue(current => current || heldCommand)
    setHeldCommand(null)
  }

  const commandToken = slashCommandToken(value, cursor)
  const commandMatches = commandToken ? matchingCommands(commands, commandToken.query) : []
  const commandKey = commandToken ? `${commandToken.start}:${commandToken.query}` : null
  const commandOpen = Boolean(!priorityPanel && commandToken && commandMatches.length && dismissedCommand !== commandKey && !disabled)

  const [previousCommandKey, setPreviousCommandKey] = useState(commandKey)
  if (previousCommandKey !== commandKey) {
    setPreviousCommandKey(commandKey)
    setCommandIndex(-1)
  }

  const chooseCommand = useCallback((command: RuntimeCommand) => {
    const textarea = textareaRef.current
    const caret = textarea?.selectionStart ?? cursor
    const token = slashCommandToken(value, caret)
    if (!token) return
    const replacement = `/${command.name} `
    const next = value.slice(0, token.start) + replacement + value.slice(token.end)
    const nextCursor = token.start + replacement.length
    setValue(next)
    setCursor(nextCursor)
    setDismissedCommand(null)
    requestAnimationFrame(() => {
      textarea?.focus()
      textarea?.setSelectionRange(nextCursor, nextCursor)
    })
  }, [cursor, value])

  const onKeyDown = (e: React.KeyboardEvent) => {
    // An input method still composing owns Enter and the arrows.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    const key = { key: e.key, shiftKey: e.shiftKey, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey }
    // Phones: Enter adds a line and the send button sends.
    const enterSubmits = composerEnterSubmits(key, touchComposerInput())
    const textarea = textareaRef.current
    if (textarea && !e.shiftKey && textarea.selectionStart === textarea.selectionEnd) {
      const position = textarea.selectionStart
      const spans = imageSpans(value, pastedImages.current.values())
      const span = spans.find(span => e.key === 'ArrowLeft' || e.key === 'Backspace'
        ? position > span.start && position <= span.end : position >= span.start && position < span.end)
      if (span && ['ArrowLeft', 'ArrowRight', 'Backspace', 'Delete'].includes(e.key)) {
        e.preventDefault()
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          const target = e.key === 'ArrowLeft' ? span.start : span.end
          textarea.setSelectionRange(target, target); setCursor(target)
        } else updateDraft(value.slice(0, span.start) + value.slice(span.end), span.start)
        return
      }
    }
    if (commandOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault()
      setCommandIndex(index => e.key === 'ArrowDown'
        ? (index + 1) % commandMatches.length
        : index < 0 ? commandMatches.length - 1 : (index - 1 + commandMatches.length) % commandMatches.length)
      return
    }
    // In the command list Enter picks the highlighted command, phones included.
    if (commandOpen && (e.key === 'Tab' || composerEnterSubmits(key, false))) {
      e.preventDefault()
      chooseCommand(commandMatches[commandIndex < 0 ? 0 : commandIndex] ?? commandMatches[0])
      return
    }
    if (commandOpen && e.key === 'Escape') {
      e.preventDefault()
      setDismissedCommand(commandKey)
      return
    }
    if (enterSubmits) { e.preventDefault(); submit() }
  }

  const updateDraft = (next: string, position: number) => {
    for (const [file, label] of pastedImages.current) {
      if (next.includes(label)) continue
      pastedImages.current.delete(file)
      setFiles(current => current.filter(entry => entry !== file))
      const path = uploadedPaths.current.get(file)
      uploadedPaths.current.delete(file)
      if (path && !localFiles.current.delete(file)) { clipboardFiles.current.delete(file); void deleteAttachment(path).catch(() => {}) }
    }
    setValue(next); setCursor(position)
    requestAnimationFrame(() => textareaRef.current?.setSelectionRange(position, position))
  }

  const onTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const edit = editImageTokens(value, e.target.value, pastedImages.current.values())
    if (edit.value !== e.target.value) updateDraft(edit.value, edit.cursor)
    else updateDraft(e.target.value, e.target.selectionStart)
    setDismissedCommand(null)
    const ta = e.target
    ta.style.height = 'auto'
    ta.style.height = Math.min(ta.scrollHeight, 240) + 'px'
  }

  const addFiles = (picked: File[]) => {
    if (!picked.length) return false
    if (attachmentOperation.current) return false
    const allFiles = [...filesRef.current, ...picked]
    if (allFiles.length > 10 || allFiles.reduce((sum, f) => sum + f.size, 0) > 25 * 1024 * 1024 || picked.some(f => !f.size || f.size > 10 * 1024 * 1024)) {
      setAttachmentError('Maximum 10 files, 10 MiB per file and 25 MiB total.')
      return false
    }
    setFiles(prev => [...prev, ...picked])
    setUploading(true)
    setAttachmentError('')
    const operation = new AbortController()
    attachmentOperation.current = operation
    void (async () => {
      for (const file of picked) {
        try {
          const path = await uploadAttachment(file, cwd, operation.signal)
          if (clipboardFiles.current.has(file) && !pastedImages.current.has(file)) { await deleteAttachment(path); clipboardFiles.current.delete(file) }
          else if (attachmentOperation.current === operation) uploadedPaths.current.set(file, path)
        }
        catch (error) {
          if (attachmentOperation.current !== operation) return
          setAttachmentError(error instanceof Error ? error.message : String(error))
          setFiles(prev => prev.filter(f => !picked.includes(f) || uploadedPaths.current.has(f)))
          for (const entry of picked) {
            if (uploadedPaths.current.has(entry)) continue
            const label = pastedImages.current.get(entry)
            if (label) setValue(current => current.replace(label, ''))
            pastedImages.current.delete(entry); clipboardFiles.current.delete(entry)
          }
          return
        }
      }
    })().finally(() => {
      if (attachmentOperation.current !== operation) return
      attachmentOperation.current = null
      setUploading(false)
    })
    return true
  }
  /** Give images their [Image N] label and insert the labels at the cursor, so the prompt can refer to them. */
  const labelImages = (images: File[], owned: boolean) => {
    const labels = images.map((file, index) => {
      const label = `[Image ${nextImage.current + index}]`
      pastedImages.current.set(file, label); if (owned) clipboardFiles.current.add(file)
      return label
    })
    return {
      undo: () => { for (const file of images) { pastedImages.current.delete(file); clipboardFiles.current.delete(file) } },
      insert: () => {
        if (!labels.length) return
        nextImage.current += labels.length
        const textarea = textareaRef.current
        const current = textarea?.value ?? value
        const start = textarea?.selectionStart ?? current.length, end = textarea?.selectionEnd ?? start
        const inserted = labels.join(' ')
        updateDraft(current.slice(0, start) + inserted + current.slice(end), start + inserted.length)
      },
    }
  }
  /** Pasted or picked files: images get labels in the text, other files are attached as they are. */
  const attachWithLabels = (picked: File[]) => {
    if (attachmentOperation.current) { setAttachmentError('Wait for the current attachment update before adding another file.'); return }
    // Each image owns a separate reference, even if the clipboard or picker reuses a File.
    const images = picked.filter(isImageFile).map(file => new File([file], file.name, { type: file.type, lastModified: file.lastModified }))
    const labelled = labelImages(images, true)
    if (!addFiles([...picked.filter(file => !isImageFile(file)), ...images])) { labelled.undo(); return }
    labelled.insert()
  }
  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    attachWithLabels(Array.from(e.target.files ?? [])); e.target.value = ''
  }
  const pasteImages = (images: File[], textarea: HTMLTextAreaElement) => {
    if (textareaRef.current !== textarea) return
    attachWithLabels(images)
  }
  const onPaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const images = Array.from(event.clipboardData.items).filter(item => item.type.startsWith('image/')).map(item => item.getAsFile()).filter((file): file is File => Boolean(file))
    if (images.length) { event.preventDefault(); pasteImages(images, event.currentTarget); return }
    const read = getRuntimeHostServices().readClipboardImage
    if (!read || event.clipboardData.getData('text/plain')) return
    event.preventDefault()
    const textarea = event.currentTarget
    void read().then(file => {
      if (file && textareaRef.current === textarea && document.activeElement === textarea) pasteImages([file], textarea)
    }).catch(error => setAttachmentError(error instanceof Error ? error.message : String(error)))
  }

  const chooseFiles = async () => {
    const choose = getRuntimeHostServices().chooseAttachments
    if (!choose) { fileInputRef.current?.click(); return }
    if (attachmentOperation.current) return
    const operation = new AbortController()
    attachmentOperation.current = operation
    setUploading(true)
    setPickingFiles(true)
    setAttachmentError('')
    try {
      const picked = await choose()
      if (attachmentOperation.current !== operation || operation.signal.aborted) return
      if (files.length + picked.length > 10 || files.reduce((sum, file) => sum + file.size, 0) + picked.reduce((sum, entry) => sum + entry.file.size, 0) > 25 * 1024 * 1024) throw new Error('Maximum 10 files and 25 MiB total.')
      for (const { file, path } of picked) {
        localFiles.current.add(file)
        uploadedPaths.current.set(file, path)
      }
      setFiles(current => [...current, ...picked.map(entry => entry.file)])
      labelImages(picked.map(entry => entry.file).filter(isImageFile), false).insert()
    } catch (error) {
      if (attachmentOperation.current === operation) setAttachmentError(error instanceof Error ? error.message : String(error))
    } finally {
      if (attachmentOperation.current === operation) {
        attachmentOperation.current = null
        setUploading(false)
        setPickingFiles(false)
      }
    }
  }

  const removeFile = async (idx: number) => {
    if (attachmentOperation.current) return
    const file = files[idx]
    const path = uploadedPaths.current.get(file)
    setUploading(true)
    setAttachmentError('')
    const operation = new AbortController()
    attachmentOperation.current = operation
    try {
      if (path && !localFiles.current.has(file)) await deleteAttachment(path, operation.signal)
      if (attachmentOperation.current !== operation) return
      uploadedPaths.current.delete(file)
      localFiles.current.delete(file)
      const label = pastedImages.current.get(file)
      if (label) setValue(current => current.replace(label, ''))
      pastedImages.current.delete(file); clipboardFiles.current.delete(file)
      setFiles(prev => prev.filter(f => f !== file))
    } catch (error) {
      if (attachmentOperation.current === operation) setAttachmentError(error instanceof Error ? error.message : String(error))
    } finally {
      if (attachmentOperation.current === operation) {
        attachmentOperation.current = null
        setUploading(false)
      }
    }
  }

  // Attachment operations hold uploading until every retained file has a path.
  // The submit handler also verifies the paths before sending.
  const canSend = value.trim().length > 0 && !disabled && !uploading
  // While a reply streams the button stops it; once there is text, it queues.
  const stopping = streaming && !canSend
  const panel = priorityPanel ? 'priority' : commandOpen ? 'commands' : queue.length || heldCommand || terminals.length ? 'queue' : null
  const takeBack = (id: string) => {
    void onTakeBackQueued?.(id).then(text => {
      if (!text) return
      setValue(previous => previous ? `${previous}\n${text}` : text)
      requestAnimationFrame(() => textareaRef.current?.focus())
    }).catch(() => {})
  }

  return (
    <div className="pointer-events-none shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4 sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="pointer-events-auto relative mx-auto w-full min-w-0 max-w-[var(--content-width-reading)]">
        <AnimatePresence>
          {panel && (
            <motion.div
              ref={panel === reservedPanel ? priorityPanelRef : undefined}
              key={panel}
              initial={reduceMotion ? false : { opacity: 0, y: 22 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
              transition={reduceMotion ? { duration: 0 } : { duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              role={panel === 'commands' ? 'listbox' : undefined}
              aria-label={panel === 'commands' ? 'Available commands' : undefined}
              onMouseLeave={panel === 'commands' ? () => setCommandIndex(-1) : undefined}
              className={cn(
                'ui-border-chat-input absolute inset-x-2 bottom-[calc(100%-0.5rem)] z-0 max-h-56 rounded-t-xl bg-[var(--color-surface-panel)] shadow-[var(--shadow-surface)] sm:inset-x-3 [scrollbar-color:rgba(255,255,255,0.15)_transparent] [scrollbar-width:thin]',
                priorityPanel ? 'overflow-hidden' : 'overflow-y-auto',
                !priorityPanel && 'pb-3 pt-2',
              )}
            >
              {priorityPanel ?? (panel === 'queue'
                ? (
                  <>
                    {terminals.length > 0 && <RunningTerminals items={terminals} onStop={onStopTerminal} />}
                    {(queue.length > 0 || heldCommand) && <QueueList items={queue} onSteer={id => void onSteerQueued?.(id).catch(() => {})} onTakeBack={takeBack} heldCommand={heldCommand} onCancelHeld={cancelHeld} />}
                  </>
                )
                : commandMatches.map((command, index) => (
                <button
                  key={command.name}
                  type="button"
                  role="option"
                  aria-selected={index === commandIndex}
                  onMouseDown={event => event.preventDefault()}
                  onMouseEnter={() => setCommandIndex(index)}
                  onClick={() => chooseCommand(command)}
                  className={cn(
                    'flex w-full items-baseline gap-3 px-4 py-2 text-left',
                    index === commandIndex ? 'bg-white/[0.07]' : 'hover:bg-white/[0.045]',
                  )}
                >
                  <span className="shrink-0 font-mono text-[13px] font-medium text-white/85">/{command.name}</span>
                  <span className="min-w-0 truncate text-[12px] text-white/40">{command.description}</span>
                </button>
              )))}
            </motion.div>
          )}
        </AnimatePresence>
        <div
          className={cn(
            'ui-border-chat-input relative z-10 flex min-w-0 max-w-full flex-col rounded-xl outline-none transition-shadow duration-[var(--motion-duration-deliberate)]',
          )}
          style={{
            background: 'var(--color-surface-panel)',
            boxShadow: 'var(--shadow-surface)',
          }}
        >
          {/* File chips */}
          <AnimatePresence initial={false}>
          {(showAttachmentStatus || sendError || attachmentError || files.length > 0) && <motion.div key="attachments"
            initial={reduceMotion ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.3, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden">
          <AnimatePresence initial={false}>
          {showAttachmentStatus && <motion.div key="attachment-status" initial={reduceMotion ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.15 }} className="overflow-hidden">
            <div role="status" className="flex items-center gap-2 px-4 pt-3 text-xs text-muted-foreground"><LoaderCircle size={16} className="animate-spin" />Updating attachments…<button type="button" onClick={() => attachmentOperation.current?.abort()} className="ml-auto underline">Cancel</button></div>
          </motion.div>}
          </AnimatePresence>
          {sendError && <FormMessage role="alert" tone="danger" className="px-4 pt-3">{sendError}</FormMessage>}
          {attachmentError && <FormMessage role="alert" tone="danger" className="px-4 pt-3">{attachmentError}</FormMessage>}
          {files.length > 0 && (
            <div ref={attachmentStripRef} className="flex items-start gap-2 overflow-x-auto px-4 pb-2 pt-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {files.map((f, i) => (
                <AttachmentPreview key={`${f.name}-${f.lastModified}-${i}`} file={f} disabled={uploading} onRemove={() => void removeFile(i)} />
              ))}
            </div>
          )}
          </motion.div>}
          </AnimatePresence>

          {/* Textarea */}
          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={onTextChange}
            onKeyDown={onKeyDown}
            enterKeyHint="enter"
            onPaste={onPaste}
            onSelect={event => {
              const textarea = event.currentTarget
              let start = textarea.selectionStart, end = textarea.selectionEnd
              for (const span of imageSpans(value, pastedImages.current.values())) {
                if (start === end && start > span.start && start < span.end) {
                  start = end = start - span.start < span.end - start ? span.start : span.end
                } else {
                  if (start > span.start && start < span.end) start = span.start
                  if (end > span.start && end < span.end) end = span.end
                }
              }
              if (start !== textarea.selectionStart || end !== textarea.selectionEnd) textarea.setSelectionRange(start, end)
            }}
            onClick={event => setCursor(event.currentTarget.selectionStart)}
            onKeyUp={event => setCursor(event.currentTarget.selectionStart)}
            disabled={disabled}
            placeholder={busy ? 'Queue a message…' : placeholder ?? 'Send a message…'}
            className={cn(
              'w-full resize-none bg-transparent text-[14px] text-white/90',
              'placeholder:text-white/40 focus:outline-none',
              'leading-relaxed min-h-[56px] max-h-[240px]',
              'px-4 pb-2',
              'pt-4',
              'disabled:opacity-50',
            )}
            style={{ scrollbarWidth: 'thin', scrollbarColor: 'rgba(255,255,255,0.15) transparent' }}
          />

          {/* Bottom toolbar */}
          <TooltipProvider delayDuration={0} disableHoverableContent>
          <div className="flex min-w-0 items-center gap-1 px-2.5 pb-2.5 pt-1 sm:gap-2 sm:px-3 sm:pb-3">

            <div className="flex w-0 min-w-0 flex-1 items-center gap-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&>*]:shrink-0 [&::-webkit-scrollbar]:hidden">

              {/* Attach */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    onClick={() => void chooseFiles()}
                    disabled={uploading}
                    aria-label="Attach a file"
                    className="flex items-center justify-center w-7 h-7 rounded-lg text-white/60 hover:text-white/90 hover:bg-white/[0.06] transition-colors duration-150"
                  >
                    <Paperclip size={14} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top">Attach a file</TooltipContent>
              </Tooltip>
              <input ref={fileInputRef} type="file" multiple hidden onChange={onFileChange} />

              {onSwitchCwd && <div className="mx-0.5 h-4 w-px bg-white/[0.08]" />}

              {onSwitchCwd && (
                <Popover open={projectOpen} onOpenChange={setProjectOpen}>
                  <Tooltip open={projectOpen ? false : undefined}>
                    <TooltipTrigger asChild>
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          disabled={streaming}
                          aria-label={`Session project directory: ${projectLabel(cwd, workspaceRoot)}`}
                          className={cn(
                            'flex h-7 items-center gap-1.5 rounded-lg px-2 text-[12px] font-medium sm:max-w-36 sm:px-2.5',
                            'text-white/60 transition-colors duration-150 hover:bg-white/[0.06] hover:text-white/90 disabled:opacity-40',
                            projectOpen && 'bg-white/[0.06] text-white/90',
                          )}
                        >
                          <Folder size={15} className="shrink-0 text-white/40" />
                          <span className="hidden truncate sm:inline">{projectLabel(cwd, workspaceRoot)}</span>
                        </button>
                      </PopoverTrigger>
                    </TooltipTrigger>
                    <TooltipContent side="top">Session project directory</TooltipContent>
                  </Tooltip>
                  <PopoverContent side="top" align="start" sideOffset={8} className="w-72 max-w-[calc(100vw-1rem)] min-w-0" onOpenAutoFocus={e => e.preventDefault()} onCloseAutoFocus={e => e.preventDefault()}>
                    <form
                      onSubmit={event => {
                        event.preventDefault()
                        setProjectError('')
                        void onSwitchCwd(projectPath)
                          .then(() => setProjectOpen(false))
                          .catch(error => setProjectError(error instanceof Error ? error.message : String(error)))
                      }}
                      className="space-y-3 px-1 py-0.5"
                    >
                      <div>
                        <p className="text-[12px] font-semibold text-white/90">Session workspace</p>
                        <p className="mt-1 text-[11px] leading-relaxed text-white/45">Choose a folder or enter a path. Bash and file tools start here.</p>
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          value={projectPath}
                          onChange={event => setProjectPath(event.target.value)}
                          placeholder=". or path/to/project"
                          className="ui-border-control h-8 min-w-0 flex-1 rounded-lg bg-[var(--color-surface-overlay-field)] px-2.5 font-mono text-[11px] text-white/75 outline-none placeholder:text-white/25 focus:bg-[var(--color-surface-overlay-field-focus)]"
                        />
                        {getRuntimeHostServices().chooseDirectory && (
                          <button
                            type="button"
                            disabled={projectPicking}
                            onClick={() => {
                              setProjectError('')
                              setProjectPicking(true)
                              void pickProjectDirectory()
                                .then(async path => {
                                  if (!path) return
                                  setProjectPath(path)
                                  await onSwitchCwd(path)
                                  setProjectOpen(false)
                                })
                                .catch(error => setProjectError(error instanceof Error ? error.message : String(error)))
                                .finally(() => setProjectPicking(false))
                            }}
                            aria-label="Browse for project folder"
                            className="flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-medium text-white/50 transition-colors hover:bg-white/[0.06] hover:text-white/80 disabled:opacity-40"
                          >
                            <Folder size={13} />
                            Browse
                          </button>
                        )}
                      </div>
                      {projectError && <p className="text-[11px] leading-4 text-[var(--color-status-danger)]">{projectError}</p>}
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => { setProjectPath(cwd); setProjectError(''); setProjectOpen(false) }}
                          className="flex h-7 flex-1 items-center justify-center rounded-lg pt-0.5 text-[11px] font-medium text-white/50 transition-colors hover:bg-white/[0.06] hover:text-white/80"
                        >
                          Cancel
                        </button>
                        <button type="submit" className="flex h-7 flex-1 items-center justify-center rounded-lg bg-white pt-0.5 text-[11px] font-medium text-black transition-colors hover:bg-white/90">Use folder</button>
                      </div>
                    </form>
                  </PopoverContent>
                </Popover>
              )}

              {onSwitchSecurityMode && (
                <>
                  <div className="w-px h-4 bg-white/[0.08] mx-0.5" />

                  <SecurityModeSelect
                    mode={securityMode}
                    selectedMode={effectiveSecurityOverride ?? 'default'}
                    disabled={streaming}
                    onChange={onSwitchSecurityMode}
                  />
                </>
              )}

              <div className="w-px h-4 bg-white/[0.08] mx-0.5" />

              {/* Agent selector */}
              {lockedAgent ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="flex items-center gap-1.5 h-7 px-2 sm:px-2.5 rounded-lg text-[12px] font-medium text-white/70 bg-white/[0.04] select-none">
                      <Bot size={15} className="shrink-0 text-white/45" />
                      <span className="hidden sm:inline">{formatAgentName(lockedAgent)}</span>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent side="top">Configurer is selected for agent creation</TooltipContent>
                </Tooltip>
              ) : (
                <Popover open={agentOpen} onOpenChange={setAgentOpen}>
                  <Tooltip open={agentOpen ? false : undefined}>
                    <TooltipTrigger asChild>
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          disabled={streaming}
                          aria-label={`Agent: ${selectedAgent ? formatAgentName(selectedAgent) : 'Default'}`}
                          className={cn(
                            'flex items-center gap-1.5 h-7 px-2 sm:px-2.5 rounded-lg text-[12px] font-medium',
                            'text-white/60 hover:text-white/90 hover:bg-white/[0.06]',
                            'transition-colors duration-150 select-none disabled:pointer-events-none disabled:opacity-40',
                            agentOpen && 'bg-white/[0.06] text-white/90',
                          )}
                        >
                          <Bot size={15} className="shrink-0 text-white/40" />
                          <span className="hidden sm:inline">{selectedAgent ? formatAgentName(selectedAgent) : 'Default'}</span>
                          <ChevronDown size={11} className={cn('hidden transition-transform duration-150 sm:block', agentOpen && 'rotate-180')} />
                        </button>
                      </PopoverTrigger>
                    </TooltipTrigger>
                    <TooltipContent side="top">Agent selection</TooltipContent>
                  </Tooltip>

                  <PopoverContent side="top" align="start" className="w-48 p-1.5" onOpenAutoFocus={e => e.preventDefault()} onCloseAutoFocus={e => e.preventDefault()}>
                    {/* Hovering an agent shows what it runs with beside it, like
                        the account menu's usage; clicking selects it. */}
                    <HoverMenu
                      flyoutAlign="bottom"
                      onDone={() => setAgentOpen(false)}
                      items={[
                        {
                          label: 'Default',
                          active: !selectedAgent,
                          onSelect: () => onSwitchAgent(null),
                          panel: <AgentDetailPanel agent={defaultAgent} models={models} />,
                        },
                        ...configuredAgents.map(agent => ({
                          label: formatAgentName(agent.name),
                          active: agent.name === selectedAgent,
                          onSelect: () => onSwitchAgent(agent.name),
                          panel: <AgentDetailPanel agent={agent} models={models} />,
                        })),
                      ]}
                    />
                  </PopoverContent>
                </Popover>
              )}

              <div className="w-px h-4 bg-white/[0.08] mx-0.5" />

              {/* Model and reasoning selector */}
              {onSwitchReasoningEffort && onSwitchModel && (
                <RuntimeModelSelector models={models} model={model} modelOverride={modelOverride} inheritedModel={inheritedModel}
                  reasoningEffort={reasoningEffort} reasoningEffortOverride={reasoningEffortOverride} inheritedReasoningEffort={inheritedReasoningEffort}
                  streaming={streaming} onSwitchModel={onSwitchModel} onSwitchReasoningEffort={onSwitchReasoningEffort} />
              )}
            </div>

            {/* Send / abort */}
            <div className="ml-1 flex shrink-0 items-center sm:ml-2">
              <button
                onClick={stopping ? onAbort : submit}
                disabled={!stopping && !canSend}
                aria-label={stopping ? 'Stop response' : busy ? 'Queue message' : 'Send message'}
                className={cn(
                  'flex items-center justify-center w-8 h-8 rounded-lg transition-all duration-150 shrink-0',
                  stopping
                    ? 'bg-white/88 text-black hover:bg-white/95 shadow-md'
                    : canSend
                      ? 'bg-white/88 text-black hover:bg-white/95 shadow-md'
                      : 'bg-white/[0.08] text-white/35 cursor-not-allowed',
                )}
              >
                {stopping ? <Square size={12} fill="currentColor" /> : <ArrowUp size={15} strokeWidth={2.5} />}
              </button>
            </div>
          </div>
          </TooltipProvider>
        </div>
      </div>
    </div>
  )
}

