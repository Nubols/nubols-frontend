import { useEffect, useLayoutEffect, useId, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { MessageList, type OlderMessages } from '#nubols/components/chat/MessageList'
import { Skeleton } from '#nubols/components/ui/skeleton'
import { PLACEHOLDER_HISTORY } from '#nubols/lib/placeholders'
import { chatMessagesFromHistory } from '#nubols/hooks/useChat'

const PLACEHOLDER_MESSAGES = chatMessagesFromHistory(PLACEHOLDER_HISTORY)
import { ToolPermissionContext } from '#nubols/lib/toolPermissionContext'
import { ClockFade } from '#nubols/components/ui/clock-fade'
import { usePhone } from '#nubols/hooks/usePhone'
import { ChatInput } from '#nubols/components/chat/ChatInput'
import { RunningTerminalsContext } from '#nubols/lib/runningTerminalsContext'
import { PromptRail } from '#nubols/components/chat/PromptRail'
import { ConnectionNotice, type ConnectionState } from '#nubols/components/chat/ConnectionNotice'
import { FOLLOW_BOTTOM_EVENT, ScrollToBottomButton } from '#nubols/components/chat/ScrollToBottomButton'
import { type ChatMessage, type PendingInput } from '#nubols/hooks/useChat'
import { type AgentInfo, type ModelInfo, type QueueItem, type TerminalItem, type ReasoningEffort, type ReasoningEffortChoice, type SecurityMode, type SessionInfo } from '#nubols/lib/api'
import { ShieldAlert, Check, X, ShieldCheck, CircleHelp } from 'lucide-react'
import { PanelCallout, PanelRow, PanelScroll, panelMaxHeight } from '#nubols/components/chat/ComposerPanel'
import { commandDescription, commandText } from '#nubols/lib/toolPresentation'
import { cn } from '#nubols/lib/utils'

interface Props {
  runtime?: import('../chat/ChatInput').ComposerRuntime
  onFork?: (message: ChatMessage) => Promise<void>
  onEdit?: (message: ChatMessage, content: string) => Promise<void>
  chatName: string | null
  messages: ChatMessage[]
  /** What the chat shows, when it is not its latest messages: long chats load in pages, around the reader. */
  rows?: ChatMessage[]
  older?: OlderMessages
  loading: boolean
  /** Shown over the composer while it is not 'online'. */
  connection?: ConnectionState
  /** The chat's agent, model and security are not known yet. */
  settingsPending?: boolean
  streaming: boolean
  pendingInput: PendingInput | null
  /** Shown instead of the approval buttons when approvals are given on another device. */
  approvalNote?: string
  session: SessionInfo | null
  agents: AgentInfo[]
  pendingAgent: string | null
  onSend: (text: string, files?: File[]) => void | Promise<void>
  onAbort: () => void
  /** A turn is running (the user's or one the runtime started): new messages queue. */
  busy?: boolean
  queue?: QueueItem[]
  queueNote?: string
  onSteerQueued?: (id: string) => Promise<void>
  onTakeBackQueued?: (id: string) => Promise<string>
  /** The chat's running terminals, shown above the composer. */
  terminals?: TerminalItem[]
  onStopTerminal?: (name: string) => Promise<void>
  onOpenTerminal?: (item: TerminalItem) => void
  onRespond: (choice: number) => void
  onSwitchAgent: (name: string | null) => void
  lockedAgent?: string
  securityMode?: SecurityMode
  onSwitchSecurityMode?: (mode: SecurityMode) => void
  sandboxProblem?: string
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
  compactEmpty?: boolean
  inputPlaceholder?: string
  initialEntrance?: boolean
  onEntranceComplete?: () => void
  onOpenReviewChange?: (changeId: string) => void
}

const NO_TERMINALS: TerminalItem[] = []

export function ChatPanel({ runtime, chatName, messages, rows = messages, older, loading, connection = 'online', settingsPending = false, streaming, busy = streaming, queue = [], queueNote, onSteerQueued, onTakeBackQueued, terminals, onStopTerminal, onOpenTerminal, pendingInput, approvalNote, session, agents, pendingAgent, onSend, onAbort, onRespond, onSwitchAgent, lockedAgent, securityMode = 'default', onSwitchSecurityMode, sandboxProblem, cwd = '.', workspaceRoot, onSwitchCwd, reasoningEffort = 'medium', reasoningEffortOverride = null, inheritedReasoningEffort = 'medium', onSwitchReasoningEffort, models = [], model = '', modelOverride = null, inheritedModel = '', onSwitchModel, compactEmpty = false, inputPlaceholder, initialEntrance = false, onEntranceComplete, onOpenReviewChange, onFork, onEdit }: Props) {
  // Switching to New Session clears useChat state in an effect. Mask the old
  // chat synchronously so it cannot flash inside the empty-session layout.
  const visibleMessages = chatName ? messages : []
  const visibleRows = chatName ? rows : []
  const visibleLoading = Boolean(chatName) && loading
  const visibleStreaming = Boolean(chatName) && streaming
  const visiblePendingInput = chatName ? pendingInput : null
  const permissionTool = visiblePendingInput
    ? visibleMessages.flatMap(message => message.blocks).reverse().find(block => block.type === 'tool_call' && block.result === undefined)
    : null
  // What the agent says the command is for: from the call that has this very command, as several can wait.
  const approvalPurpose = visiblePendingInput ? visibleMessages.flatMap(message => message.blocks).reduce((purpose, block) => {
    if (block.type !== 'tool_call' || block.result !== undefined) return purpose
    const command = commandText(block.args)
    return command && visiblePendingInput.prompt.trimEnd().endsWith(`: ${command}`) ? commandDescription(block.name, block.args) : purpose
  }, '') : ''
  const priorityPanel = useMemo(() => visiblePendingInput
    ? visiblePendingInput.options.length === 2 || visiblePendingInput.options[1] === 'Yes, and auto-accept for this turn'
      ? <ConfirmBanner pending={visiblePendingInput} purpose={approvalPurpose} note={approvalNote} onRespond={onRespond} />
      : <OptionPicker pending={visiblePendingInput} purpose={approvalPurpose} onRespond={onRespond} />
    : undefined, [visiblePendingInput, approvalPurpose, approvalNote, onRespond])
  const isEmpty = visibleMessages.length === 0 && !visibleLoading
  const showEmptyState = isEmpty && !compactEmpty
  const reduceMotion = useReducedMotion()
  const phone = usePhone()
  const composerRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const [composerHeight, setComposerHeight] = useState(0)
  const [approvalHeight, setApprovalHeight] = useState(0)
  const [commandListHeight, setCommandListHeight] = useState(0)
  /** The panel now above the composer: the command list covers the others. */
  const drawerHeight = commandListHeight || approvalHeight
  // The room kept under the chat for the panel above the composer (queue,
  // terminals, approvals). It closes with the panel, but for a queued message
  // that leaves it: that turns into a chat row of about the same height, and
  // giving the room back as well moved the chat down while that row and the
  // stream moved it up. That room is kept while a turn runs, and what the chat
  // adds goes into it, so nothing moves until it is used up.
  const [heldPanelHeight, setHeldPanelHeight] = useState(0)
  // Queued messages count too: between two of them the turn is briefly not busy.
  const turnRuns = busy || queue.length > 0
  const [queueLeft, setQueueLeft] = useState(false)
  const [queueLength, setQueueLength] = useState(queue.length)
  if (queueLength !== queue.length) {
    setQueueLength(queue.length)
    if (queue.length < queueLength) setQueueLeft(true)
  }
  // An answered approval leaves nothing in its place.
  if (queueLeft && (!turnRuns || visiblePendingInput)) setQueueLeft(false)
  const holdPanel = queueLeft && turnRuns
  const panelReserve = holdPanel ? Math.max(heldPanelHeight, approvalHeight) : approvalHeight
  // Only giving room back is animated: new room is there at once, so a chat at
  // its end can move up with the panel instead of ending up behind it.
  const [reserveShrinks, setReserveShrinks] = useState(false)
  if (heldPanelHeight !== panelReserve) {
    setHeldPanelHeight(panelReserve)
    setReserveShrinks(panelReserve < heldPanelHeight)
  }

  useEffect(() => {
    const composer = composerRef.current
    if (!composer || typeof ResizeObserver === 'undefined') return

    const measure = () => {
      const nextHeight = Math.ceil(composer.getBoundingClientRect().height)
      setComposerHeight(currentHeight => currentHeight === nextHeight ? currentHeight : nextHeight)
    }
    measure()
    // Before the frame is drawn: otherwise the box moves first and covers the text until the next one.
    const observer = new ResizeObserver(() => flushSync(measure))
    observer.observe(composer)
    return () => observer.disconnect()
  }, [])

  const rowsRef = useRef<HTMLDivElement>(null)
  /** The rows' height as last drawn. */
  const rowsHeight = useRef(0)
  useEffect(() => {
    if (!rowsRef.current || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(entries => { rowsHeight.current = (entries[0].target as HTMLElement).offsetHeight })
    observer.observe(rowsRef.current)
    return () => observer.disconnect()
  }, [visibleLoading])
  // What this render adds goes into the kept room before anything is drawn: a
  // frame later the chat would go up and back.
  useLayoutEffect(() => {
    if (!holdPanel || !heldPanelHeight || !rowsRef.current) return
    const added = rowsRef.current.offsetHeight - rowsHeight.current
    rowsHeight.current += added
    if (added > 0) setHeldPanelHeight(held => Math.max(0, held - added))
  }, [rows, holdPanel, heldPanelHeight])
  // New room is there at once, and a chat at its end already scrolled up for it
  // (MessageList). It is shown sliding up from where it was, with the panel.
  const lastReserve = useRef(panelReserve)
  useLayoutEffect(() => {
    const grown = panelReserve - lastReserve.current
    lastReserve.current = panelReserve
    const viewport = viewportRef.current
    if (grown <= 0 || reduceMotion || !viewport || viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop > 2) return
    rowsRef.current?.animate?.([{ transform: `translateY(${Math.min(grown, viewport.scrollTop)}px)` }, { transform: 'none' }],
      { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', composite: 'add' })
  }, [panelReserve, reduceMotion])

  const overlapComposer = !showEmptyState && !compactEmpty
  /** Over the box on a PC. On a phone the box is at the bottom, as in a chat, and this in the middle of the room above it. */
  const emptyTitle = (
    <AnimatePresence initial={initialEntrance}>
      {/* On a PC, messages that wait take its place over the box. */}
      {showEmptyState && (phone ? composerHeight > 0 : !queue.length) && (
        <motion.div
          className={phone
              ? 'new-session-room pointer-events-none absolute inset-x-0 top-[calc(var(--page-top)+var(--page-button))] z-0 flex items-center justify-center px-6'
              : 'absolute inset-x-0 bottom-full z-0 flex justify-center px-6 pb-6'}
            style={phone ? { height: `calc(100% - var(--page-top) - var(--page-button) - ${composerHeight}px)` } : undefined}
          initial={reduceMotion
            ? false
            : initialEntrance
              ? { opacity: 0, y: 20 }
              : { opacity: 0 }}
          animate={initialEntrance ? { opacity: 1, y: 0 } : { opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={reduceMotion
            ? { duration: 0 }
            : {
                duration: initialEntrance ? 0.42 : 0.48,
                delay: initialEntrance ? 0.12 : 0,
                ease: [0.22, 1, 0.36, 1],
              }}
        >
          <EmptyState />
        </motion.div>
      )}
    </AnimatePresence>
  )

  return (
    <div data-workspace-surface={chatName ? 'page' : 'shader'} data-workspace-kind="chat" data-empty={showEmptyState} className={cn(
      'relative z-10 flex h-full min-w-0 flex-1 flex-col transition-colors duration-500',
      showEmptyState ? 'overflow-x-hidden overflow-y-auto' : 'overflow-hidden',
      chatName ? 'bg-[var(--color-surface-page)]' : 'bg-transparent',
      compactEmpty && 'pointer-events-none',
    )}>

      {!overlapComposer && <ConnectionNotice connection={connection} className="absolute inset-x-0 top-[calc(var(--caption-scroll-inset,0px)+env(safe-area-inset-top)+0.75rem)] z-30" />}

      {chatName && <ClockFade strong />}
      {/* ── Messages region — grows to flex-1 when messages arrive, 0 when empty ──
              The scroll track extends behind the composer to the panel edge, while
              equivalent content padding keeps the final message above the input.  */}
      <div
        className="@container relative min-h-0 overflow-hidden"
        style={{
          flexGrow: showEmptyState ? 0 : 1,
          flexShrink: 1,
          marginBottom: overlapComposer ? -composerHeight : 0,
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            opacity: showEmptyState ? 0 : 1,
            pointerEvents: showEmptyState || compactEmpty ? 'none' : 'auto',
            transition: 'opacity 0.4s ease',
          }}
        >
          <div ref={viewportRef} data-scroll-viewport className="caption-scroll-viewport h-full overflow-y-auto overflow-x-hidden">
            <div
              className="relative"
              style={{ minHeight: 'calc(100% - var(--caption-scroll-inset, 0px))', paddingBottom: overlapComposer ? composerHeight : 0 }}
            >
              {visibleLoading && (
                <Skeleton label="Loading conversation" className="absolute inset-x-0 top-0 z-0">
                  <MessageList messages={PLACEHOLDER_MESSAGES} />
                </Skeleton>
              )}
              {!visibleLoading && (
                <div ref={rowsRef} className="relative z-10">
                  <ToolPermissionContext.Provider value={permissionTool?.type === 'tool_call' ? permissionTool : null}>
                    <RunningTerminalsContext.Provider value={terminals ?? NO_TERMINALS}>
                      <MessageList key={chatName ?? ''} messages={visibleRows} older={chatName ? older : undefined} bottomInset={composerHeight + panelReserve} working={busy} chatName={chatName ?? undefined} cwd={cwd} onFork={onFork} onEdit={onEdit} onOpenReviewChange={onOpenReviewChange} />
                    </RunningTerminalsContext.Provider>
                  </ToolPermissionContext.Provider>
                </div>
              )}
              {overlapComposer && (
                <div
                  aria-hidden
                  data-panel-reserve
                  style={{
                    height: panelReserve,
                    transition: !reserveShrinks || holdPanel || reduceMotion ? 'none' : 'height 240ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
              )}
            </div>
          </div>
          {chatName && !visibleLoading && overlapComposer && <PromptRail key={chatName} chatName={chatName} synced={connection === 'online'} latest={visibleMessages} messages={visibleRows} older={older} viewportRef={viewportRef} />}
        </div>
      </div>

      {/* Attachment growth consumes space above the empty composer. */}
      <div
        style={{
          flexGrow: showEmptyState ? 1 : 0,
          flexShrink: 0,
        }}
      />

      {overlapComposer && (
        <div
          aria-hidden="true"
          className="chat-bottom-fade pointer-events-none absolute bottom-0 left-0 right-2 z-10 h-36"
        />
      )}

      {phone && emptyTitle}
      {/* ── Heading + input group ── */}
      <div
        ref={composerRef}
        className="pointer-events-none relative z-20 flex-shrink-0"
        style={{
          top: showEmptyState && !phone ? 'clamp(31px, 3.7vw, 37px)' : 0,
        }}
      >
        <motion.div
          // On a phone it is always at the bottom, and only follows the keyboard.
          layoutId={phone ? undefined : 'workspace-chat-input'}
          className="relative z-10"
          initial={reduceMotion || !initialEntrance ? false : { opacity: 0, y: 18, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          onAnimationComplete={() => {
            if (initialEntrance) onEntranceComplete?.()
          }}
          transition={{
            opacity: reduceMotion ? { duration: 0 } : { duration: 0.38, delay: initialEntrance ? 0.2 : 0 },
            y: reduceMotion ? { duration: 0 } : { duration: 0.38, delay: initialEntrance ? 0.2 : 0, ease: [0.22, 1, 0.36, 1] },
            scale: reduceMotion ? { duration: 0 } : { duration: 0.38, delay: initialEntrance ? 0.2 : 0, ease: [0.22, 1, 0.36, 1] },
            layout: {
              type: 'tween',
              duration: 0.48,
              ease: [0.22, 1, 0.36, 1],
            },
          }}
        >
          {!phone && emptyTitle}

          {!showEmptyState && (
            // Over the composer and its panel, whose lower edge sits behind the composer.
            <div style={{ bottom: drawerHeight > 0 ? `calc(100% + ${drawerHeight}px - var(--composer-drawer-overlap))` : '100%' }}
              className="pointer-events-none absolute inset-x-0 mb-3 flex flex-col items-center gap-2 transition-[bottom] duration-[260ms]">
              {overlapComposer && <ConnectionNotice connection={connection} />}
              <ScrollToBottomButton viewportRef={viewportRef} working={visibleStreaming || busy} more={Boolean(chatName && older?.away)} />
            </div>
          )}
          <ChatInput
            runtime={runtime}
            overShader={!chatName}
            onPriorityPanelHeightChange={setApprovalHeight}
            onCommandListHeightChange={setCommandListHeight}
            onSend={(text, files) => {
              // As the arrow over the box does: from here on the chat follows its end.
              viewportRef.current?.dispatchEvent(new CustomEvent(FOLLOW_BOTTOM_EVENT))
              return onSend(text, files)
            }}
            onAbort={onAbort}
            streaming={visibleStreaming}
            busy={busy}
            queue={queue}
            queueNote={queueNote}
            onSteerQueued={onSteerQueued}
            onTakeBackQueued={onTakeBackQueued}
            terminals={terminals}
            onStopTerminal={onStopTerminal}
            onOpenTerminal={onOpenTerminal}
            placeholder={inputPlaceholder ?? (showEmptyState ? 'Start a new session...' : 'Send a message…')}
            session={session}
            settingsPending={settingsPending}
            agents={agents}
            pendingAgent={pendingAgent}
            onSwitchAgent={onSwitchAgent}
            lockedAgent={lockedAgent}
            securityMode={securityMode}
            onSwitchSecurityMode={onSwitchSecurityMode}
            sandboxProblem={sandboxProblem}
            cwd={cwd}
            workspaceRoot={workspaceRoot}
            onSwitchCwd={onSwitchCwd}
            reasoningEffort={reasoningEffort}
            reasoningEffortOverride={reasoningEffortOverride}
            inheritedReasoningEffort={inheritedReasoningEffort}
            onSwitchReasoningEffort={onSwitchReasoningEffort}
            models={models}
            model={model}
            modelOverride={modelOverride}
            inheritedModel={inheritedModel}
            onSwitchModel={onSwitchModel}
            priorityPanel={priorityPanel}
          />
        </motion.div>
      </div>

      {/* Keep the bottom edge steady while attachments expand upward. */}
      <div
        style={{
          flexGrow: 0,
          flexBasis: showEmptyState && !phone ? 'max(0px, calc(50% - 3.5rem))' : 0,
          flexShrink: 0,
        }}
      />
    </div>
  )
}

// ── Shared countdown hook ─────────────────────────────────────────────────────

function splitPrompt(prompt: string): { heading: string | null; body: string } {
  const match = prompt.match(/^(Allow tool:[^\r\n]*)\r?\n\r?\n([\s\S]*)$/)
  return match
    ? { heading: match[1], body: match[2] }
    : { heading: null, body: prompt }
}

// ── Runtime confirmation (Approve / This turn / Reject) ──────────────────────
// The panel's parts (ComposerPanel): a callout for the question, rows for the
// options, `control` buttons, all sized from the panel's type.

function ApprovalCallout({ prompt, purpose, className }: { prompt: string; purpose?: string; className?: string }) {
  const { heading, body } = splitPrompt(prompt)
  // A question starts beside the title; what follows its first line goes below.
  const [question, ...details] = heading ? [purpose ?? ''] : body.trim().split('\n')
  return (
    <PanelCallout className={className}
      title={<>{heading ?? 'Needs your answer'}{question && <span className="ml-[0.75em] font-normal text-[var(--color-text-secondary)]">{question}</span>}</>}
      // The shield tapers to a point, so centred it reads high; 0.08em (1px
      // at 13px) down lines its top up with the capitals'.
      icon={heading ? <ShieldAlert className="translate-y-[0.08em]" /> : <CircleHelp />}>
      {heading ? body : details.join('\n').trim()}
    </PanelCallout>
  )
}

// `control` (index.css): padding from the type, the rounded ends' optical
// correction, and a concentric leading icon. --round 0.55 keeps the earlier
// 8px corners on the 28px button; 1 would make it a pill.
const approvalButton = 'control flex items-baseline whitespace-nowrap text-[0.92em] transition-colors [--round:0.55]'

export function ConfirmBanner({
  pending,
  purpose,
  note,
  onRespond,
}: {
  pending: PendingInput
  /** What the command is for, beside the title. */
  purpose?: string
  /** Shown instead of the answers when they are given on another device. */
  note?: string
  onRespond: (choice: number) => void
}) {
  const { prompt, options } = pending
  // The answers sit beside the question, at the bottom right, so a short
  // prompt doesn't leave a row of empty space. One with longer lines takes the
  // whole width, with the answers under it (flex-wrap); narrow screens always
  // stack them.
  // --py above and --px elsewhere: the title's capitals, the icon and the
  // buttons are all --px from the panel's edges.
  return (
    // The left padding is inside the scroll area: the icon's negative margin
    // would otherwise reach past its edge and be clipped.
    <div className={cn('flex flex-col gap-x-[var(--px)] gap-y-[var(--py)] pb-[var(--px)] pr-[var(--px)] pt-[var(--py)] sm:flex-row sm:flex-wrap sm:items-end', panelMaxHeight)}>
      {/* Wrapping rows don't shrink to the panel, so the text has its own limit: the panel's, less
          the padding and the answers' row. Without it a long command ran past the top, out of reach. */}
      <PanelScroll className="min-h-0 min-w-0 flex-1 sm:max-h-[calc(min(21em,40vh)-2*var(--py)-var(--px)-2.25em)] sm:flex-auto">
        <ApprovalCallout prompt={prompt} purpose={purpose} className="pl-[var(--px)]" />
      </PanelScroll>
      {note ? <p role="status" className="shrink-0 text-[0.92em] text-[var(--color-text-secondary)] max-sm:pl-[var(--px)]">{note}</p> : <div className="ml-auto flex shrink-0 items-center justify-end gap-[0.25em] max-sm:pl-[var(--px)]">
        <button type="button" onClick={() => onRespond(0)}
          className={cn(approvalButton, 'bg-[var(--color-status-success-surface-emphasis)] text-[var(--color-status-success-strong)] hover:bg-[var(--color-status-success-surface-strong)]')}>
          <span className="lead-icon" aria-hidden><Check /></span>Approve
        </button>
        {options[1] === 'Yes, and auto-accept for this turn' && (
          <button type="button" onClick={() => onRespond(1)}
            className={cn(approvalButton, 'bg-[var(--color-status-info-surface)] text-[var(--color-status-info)] hover:bg-[var(--color-status-info-surface-strong)] hover:text-[var(--color-status-info-strong)]')}>
            <span className="lead-icon" aria-hidden><ShieldCheck /></span>This turn
          </button>
        )}
        <button type="button" onClick={() => onRespond(options.length - 1)}
          className={cn(approvalButton, 'bg-[var(--color-status-danger-surface)] text-[var(--color-status-danger)] hover:bg-[var(--color-status-danger-surface-strong)] hover:text-[var(--color-status-danger-strong)]')}>
          <span className="lead-icon" aria-hidden><X /></span>Reject
        </button>
      </div>}
    </div>
  )
}

// ── N-option picker (3+ options) ──────────────────────────────────────────────

function OptionPicker({
  pending,
  purpose,
  onRespond,
}: {
  pending: PendingInput
  purpose?: string
  onRespond: (choice: number) => void
}) {
  const { prompt, options } = pending
  return (
    <PanelScroll className={panelMaxHeight}>
      <div className="pb-[calc(var(--py)/2)] pt-[var(--py)]">
        <ApprovalCallout prompt={prompt} purpose={purpose} className="px-[var(--px)] pb-[calc(var(--py)/2)]" />
        {options.map((label, i) => (
          <PanelRow key={i} marker={i + 1} onClick={() => onRespond(i)}>
            <span className="min-w-0 flex-1 truncate">{label}</span>
          </PanelRow>
        ))}
      </div>
    </PanelScroll>
  )
}

const EMPTY_STATE_PROMPTS = [
  'What can I help with?',
  'What would you like to work on?',
  'What should we build?',
  'What can I take care of?',
  'Where should we begin?',
]

function EmptyState() {
  const promptId = useId()
  const promptIndex = [...promptId].reduce(
    (hash, character) => ((hash * 31) + character.charCodeAt(0)) >>> 0,
    0,
  ) % EMPTY_STATE_PROMPTS.length

  return (
    <div className="text-center">
      <h1 className="new-session-title max-w-xl text-balance text-[clamp(1.875rem,4vw,2.5rem)] font-medium leading-tight tracking-[-0.035em] text-white/95">
        {EMPTY_STATE_PROMPTS[promptIndex]}
      </h1>
    </div>
  )
}
